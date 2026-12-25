#!/usr/bin/env bash
#
# Аудит безопасности сервера: ТОЛЬКО ЧТЕНИЕ.
#
# Скрипт ничего не меняет и не печатает секретов: значения из .env не
# выводятся (только имена переменных и права на файл), пароль базы данных
# не показывается. Вывод можно присылать в чат целиком.
#
# Запуск:  bash /opt/enrentauto/scripts/security-check.sh
#
# Проверяет только этот сайт. Чужие проекты на сервере (InvoicePro, portfolio)
# не затрагиваются.
set -u

APP="${APP:-/opt/enrentauto}"
SERVICE="${SERVICE:-enrentauto}"
DOMAIN="${DOMAIN:-enrentauto.az}"

h()  { echo; echo "═══ $1 ═══"; }
ok() { echo "  [ОК]    $1"; }
bad(){ echo "  [РИСК]  $1"; }
inf(){ echo "  [инфо]  $1"; }

[ "$(id -u)" = 0 ] || { echo "Запустите от root: sudo bash $0"; exit 1; }

h "1. Система"
inf "$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-неизвестно}"), ядро $(uname -r)"
UPD=$(apt list --upgradable 2>/dev/null | grep -c upgradable)
[ "${UPD:-0}" -le 5 ] && ok "ожидают обновления пакетов: ${UPD:-0}" || bad "ожидают обновления пакетов: $UPD (apt update && apt upgrade)"
if systemctl is-enabled unattended-upgrades >/dev/null 2>&1; then ok "автообновления безопасности включены"; else bad "unattended-upgrades не включён"; fi
[ -f /var/run/reboot-required ] && bad "нужна перезагрузка после обновлений" || ok "перезагрузка не требуется"

h "2. SSH"
if command -v sshd >/dev/null 2>&1; then
  CFG=$(sshd -T 2>/dev/null)
  v() { echo "$CFG" | awk -v k="$1" '$1==k{print $2; exit}'; }
  case "$(v permitrootlogin)" in
    no) ok "вход root по SSH запрещён" ;;
    prohibit-password|without-password) ok "root только по ключу" ;;
    *) bad "PermitRootLogin = $(v permitrootlogin) (лучше prohibit-password или no)" ;;
  esac
  [ "$(v passwordauthentication)" = "no" ] && ok "вход по паролю отключён" || bad "PasswordAuthentication = $(v passwordauthentication) — пароли по SSH перебирают боты; перейдите на ключи"
  inf "порт SSH: $(v port), MaxAuthTries: $(v maxauthtries)"
else
  inf "sshd не найден"
fi
if systemctl is-active fail2ban >/dev/null 2>&1; then
  ok "fail2ban работает"; fail2ban-client status sshd 2>/dev/null | grep -E "Currently banned|Total banned" | sed 's/^/        /'
else
  bad "fail2ban не запущен — перебор паролей SSH никто не останавливает"
fi
FAILS=$(journalctl -u ssh -u sshd --since "24 hours ago" --no-pager 2>/dev/null | grep -c "Failed password")
inf "неудачных входов по SSH за сутки: $FAILS"

h "3. Фаервол и открытые порты"
if command -v ufw >/dev/null 2>&1; then
  ufw status 2>/dev/null | head -12 | sed 's/^/        /'
  ufw status 2>/dev/null | grep -q "Status: active" && ok "ufw включён" || bad "ufw выключен"
else
  inf "ufw не установлен; смотрите iptables/nftables"
fi
echo "  Слушающие порты (кто смотрит наружу, а кто только на localhost):"
ss -tlnH 2>/dev/null | awk '{print "        " $4}' | sort -u
for port in 3000 5432 6379 3306 27017; do
  if ss -tlnH 2>/dev/null | awk '{print $4}' | grep -qE "^(0\.0\.0\.0|\*|\[::\]):$port$"; then
    # Слушает на всех интерфейсах — смотрим, закрыт ли порт фаерволом снаружи.
    if iptables -S 2>/dev/null | grep -qE -- "! -i lo .*--dport $port .*-j (DROP|REJECT)" \
       || nft list ruleset 2>/dev/null | grep -qE "dport $port .*(drop|reject)"; then
      ok "порт $port слушает на всех интерфейсах, но закрыт фаерволом для внешних подключений"
    else
      bad "порт $port открыт на все интерфейсы и фаервол его не закрывает — привяжите к 127.0.0.1 или закройте"
    fi
  fi
done

h "4. Сайт и сервис"
if systemctl is-active "$SERVICE" >/dev/null 2>&1; then ok "сервис $SERVICE работает"; else bad "сервис $SERVICE не активен"; fi
RUNUSER=$(systemctl show "$SERVICE" -p User --value 2>/dev/null)
[ -z "$RUNUSER" ] || [ "$RUNUSER" = "root" ] && bad "сервис запущен от root — при взломе приложения атакующий получит весь сервер (создайте отдельного пользователя)" || ok "сервис запущен от пользователя: $RUNUSER"
for p in NoNewPrivileges ProtectSystem PrivateTmp ProtectHome; do
  val=$(systemctl show "$SERVICE" -p "$p" --value 2>/dev/null)
  inf "systemd $p=${val:-нет}"
done
[ -d "$APP/.git" ] && inf "версия кода: $(git -C "$APP" log -1 --format='%h %s' 2>/dev/null | cut -c1-80)"

h "5. Секреты и права на файлы (значения НЕ выводятся)"
if [ -f "$APP/.env" ]; then
  PERM=$(stat -c '%a %U:%G' "$APP/.env")
  case "${PERM%% *}" in 600|400) ok ".env: права $PERM" ;; *) bad ".env: права $PERM — должно быть 600 (chmod 600 $APP/.env)" ;; esac
  inf "заданы переменные: $(grep -E '^[A-Z_]+=' "$APP/.env" | cut -d= -f1 | tr '\n' ' ')"
  SECRET_LEN=$(grep -E '^AUTH_SECRET=' "$APP/.env" | cut -d= -f2- | tr -d "\"' " | wc -c)
  [ "$SECRET_LEN" -ge 33 ] && ok "AUTH_SECRET достаточно длинный (${SECRET_LEN} симв.)" || bad "AUTH_SECRET короткий или не задан"
  AU=$(grep -E '^(AUTH_URL|NEXTAUTH_URL)=' "$APP/.env" | head -1 | cut -d= -f2- | tr -d "\"' ")
  case "$AU" in
    https://*) ok "адрес сайта для Auth.js начинается с https — cookie сессии получат флаг Secure" ;;
    "") bad "NEXTAUTH_URL/AUTH_URL не задан — схема cookie определяется по запросу, задайте https://$DOMAIN" ;;
    *)  bad "NEXTAUTH_URL=$AU — не https: cookie сессии будет БЕЗ флага Secure" ;;
  esac
  grep -qE '^ADMIN_PASSWORD=' "$APP/.env" && bad "в .env остался ADMIN_PASSWORD — после смены пароля в админке удалите эту строку" || ok "ADMIN_PASSWORD в .env нет"
else
  bad "$APP/.env не найден"
fi
git -C "$APP" ls-files --error-unmatch .env >/dev/null 2>&1 && bad ".env попал в git!" || ok ".env не отслеживается git"
if [ -d "$APP/data/uploads" ]; then
  inf "каталог загрузок: $(stat -c '%a %U:%G' "$APP/data/uploads"), файлов: $(find "$APP/data/uploads" -type f | wc -l)"
  EXEC=$(find "$APP/data/uploads" -type f -perm /111 2>/dev/null | wc -l)
  [ "$EXEC" -eq 0 ] && ok "исполняемых файлов в загрузках нет" || bad "исполняемых файлов в загрузках: $EXEC"
  ODD=$(find "$APP/data/uploads" -type f ! \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.webp' -o -iname '*.avif' -o -iname '*.gif' -o -iname '*.mp4' -o -iname '*.webm' -o -iname '*.mp3' -o -iname '*.ogg' -o -iname '*.m4a' -o -iname '*.aac' -o -name '.gitkeep' \) 2>/dev/null | wc -l)
  [ "$ODD" -eq 0 ] && ok "посторонних расширений в загрузках нет" || bad "файлов с необычным расширением в загрузках: $ODD"
fi
for d in /root/backups /root/backups/full; do
  [ -d "$d" ] && { P=$(stat -c '%a' "$d"); case "$P" in 700|750) ok "$d: права $P" ;; *) bad "$d: права $P — резервные копии содержат .env и персональные данные, нужно chmod 700" ;; esac; }
done
BK=$(ls -1t /root/backups/*.sql.gz /root/backups/daily/*.sql.gz 2>/dev/null | head -1)
[ -n "$BK" ] && inf "свежая копия БД: $(stat -c '%y' "$BK" | cut -d. -f1)  $(basename "$BK")" || bad "копий БД не найдено"

h "6. PostgreSQL"
PGCONF=$(find /etc/postgresql -name postgresql.conf 2>/dev/null | head -1)
if [ -n "$PGCONF" ]; then
  LA=$(grep -E "^\s*listen_addresses" "$PGCONF" | tail -1)
  inf "${LA:-listen_addresses по умолчанию (localhost)}"
  echo "${LA:-localhost}" | grep -qE "'\*'|0\.0\.0\.0" && bad "PostgreSQL слушает все интерфейсы" || ok "PostgreSQL слушает только локальный адрес"
  PGHBA=$(dirname "$PGCONF")/pg_hba.conf
  grep -vE "^\s*#|^\s*$" "$PGHBA" 2>/dev/null | grep -E "0\.0\.0\.0/0|::/0" | head -3 | sed 's/^/        /' | grep . >/dev/null && bad "pg_hba.conf разрешает подключения из любой сети" || ok "pg_hba.conf не открывает доступ из интернета"
fi

h "7. Nginx и TLS"
if command -v nginx >/dev/null 2>&1; then
  nginx -t >/dev/null 2>&1 && ok "конфигурация nginx корректна" || bad "nginx -t сообщает об ошибке"
  T=$(nginx -T 2>/dev/null)
  echo "$T" | grep -q "server_tokens off" && ok "версия nginx скрыта" || bad "server_tokens off не задан"
  echo "$T" | grep -q "limit_req_zone" && ok "ограничение частоты запросов (limit_req) настроено" || bad "limit_req не настроен"
  echo "$T" | grep -q "set_real_ip_from" && ok "реальный IP за Cloudflare настроен" || bad "set_real_ip_from не настроен — лимиты считают все запросы одним адресом"
  # Общий nginx.conf Ubuntu разрешает TLS 1.0/1.1 по умолчанию, а сайты
  # переопределяют это своими настройками. Поэтому проверяем не текст
  # конфигурации, а реальное рукопожатие с нашим доменом.
  if command -v openssl >/dev/null 2>&1; then
    for ver in tls1 tls1_1; do
      OUT=$(echo | timeout 8 openssl s_client -connect 127.0.0.1:443 -servername "$DOMAIN" -"$ver" -cipher 'ALL:@SECLEVEL=0' 2>&1)
      if echo "$OUT" | grep -qE "Cipher is [A-Za-z0-9_-]+$|New, TLSv1"; then
        bad "$DOMAIN принимает устаревший протокол $ver"
      elif echo "$OUT" | grep -qiE "no protocols available|unsupported protocol|alert protocol version|wrong version|handshake failure"; then
        ok "$DOMAIN отклоняет $ver"
      else
        inf "$ver: проверить не удалось (клиент openssl может не поддерживать этот протокол)"
      fi
    done
  fi
  echo "$T" | grep -q "client_max_body_size" && inf "client_max_body_size: $(echo "$T" | grep client_max_body_size | head -1 | xargs)" || inf "client_max_body_size не задан (по умолчанию 1 МБ — загрузка видео упрётся)"
fi
if command -v openssl >/dev/null 2>&1; then
  END=$(echo | openssl s_client -servername "$DOMAIN" -connect 127.0.0.1:443 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  [ -n "$END" ] && inf "сертификат $DOMAIN действует до: $END" || inf "сертификат прочитать не удалось"
fi
command -v certbot >/dev/null 2>&1 && { systemctl list-timers 2>/dev/null | grep -q certbot && ok "автопродление сертификата (certbot timer) активно" || bad "таймер certbot не найден"; }

h "8. Проверка заголовков своего сайта (с самого сервера)"
HDR=$(curl -sk -m 10 -I -H "Host: $DOMAIN" https://127.0.0.1/ 2>/dev/null)
for hh in strict-transport-security x-content-type-options x-frame-options referrer-policy content-security-policy; do
  echo "$HDR" | grep -qi "^$hh" && ok "заголовок $hh присутствует" || bad "заголовка $hh нет"
done
echo "$HDR" | grep -qi "^x-powered-by" && bad "виден X-Powered-By (нужна версия кода с poweredByHeader: false)" || ok "X-Powered-By не отдаётся"
echo "$HDR" | grep -qi "^server:.*[0-9]" && bad "заголовок Server раскрывает версию" || ok "версия сервера не раскрывается"

h "9. Журналы: признаки атак за 24 часа"
LOG=/var/log/nginx/access.log
if [ -r "$LOG" ]; then
  SINCE=$(date -d '24 hours ago' '+%d/%b/%Y:%H')
  inf "ответов 429 (сработал лимит): $(grep -c '" 429 ' "$LOG")"
  inf "запросов к /api/auth/ (вход): $(grep -c 'POST /api/auth' "$LOG")"
  inf "попыток найти служебные файлы (.env, wp-login, phpmyadmin): $(grep -ciE '\.env|wp-login|phpmyadmin|xmlrpc' "$LOG")"
  echo "  Топ-5 адресов по числу запросов (учтите: за Cloudflare это его узлы, если real_ip не настроен):"
  awk '{print $1}' "$LOG" | sort | uniq -c | sort -rn | head -5 | sed 's/^/        /'
fi
journalctl -u "$SERVICE" --since "24 hours ago" --no-pager 2>/dev/null | grep -c "вход временно закрыт" | xargs -I{} echo "  [инфо]  блокировок входа в админку за сутки: {}"

echo; echo "Проверка завершена. Ничего не изменено."
