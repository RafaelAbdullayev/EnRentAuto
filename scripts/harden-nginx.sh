#!/bin/bash
#
# Защита сайта на уровне сервера: настоящий адрес посетителя за Cloudflare,
# ограничение частоты запросов, обрыв медленных соединений и блокировка
# ботов, которые перебирают чужие пароли и конфиги.
#
# Запуск:  bash /opt/enrentauto/scripts/harden-nginx.sh
#
# Скрипт идемпотентен: повторный запуск ничего не ломает. Перед изменением
# конфигурации делается копия, и при неудачной проверке всё откатывается.
#
set -uo pipefail

SITE="${SITE:-/etc/nginx/sites-available/enrentauto}"
STAMP=$(date +%Y%m%d_%H%M%S)

say()  { echo "  $1"; }
step() { echo; echo "═══ $1 ═══"; }
fail() { echo; echo "ОШИБКА: $1" >&2; exit 1; }

[ "$(id -u)" = 0 ] || fail "запускать от root"
[ -f "$SITE" ] || fail "нет конфигурации сайта: $SITE"

# ─── 1. Настоящий адрес посетителя за Cloudflare ────────────────────────
#
# Самое важное место. Когда трафик идёт через Cloudflare, nginx видит адрес
# не посетителя, а ближайшего узла Cloudflare — их всего несколько сотен на
# весь мир. Без этой настройки любое ограничение «по адресу» считает всех
# посетителей одним человеком: либо лимит срабатывает на честных людях, либо
# не срабатывает вовсе. Поэтому берём адрес из заголовка CF-Connecting-IP,
# но доверяем ему ТОЛЬКО когда запрос пришёл с их сетей — иначе заголовок
# подделал бы кто угодно.
step "1/4 Настоящий адрес посетителя за Cloudflare"
CF_CONF=/etc/nginx/conf.d/01-cloudflare-realip.conf
TMP=$(mktemp)
{
  echo "# Создано harden-nginx.sh $(date '+%Y-%m-%d %H:%M'). Обновлять раз в полгода."
  for url in https://www.cloudflare.com/ips-v4 https://www.cloudflare.com/ips-v6; do
    curl -fsS --max-time 20 "$url" | while read -r net; do
      [ -n "$net" ] && echo "set_real_ip_from $net;"
    done
  done
  echo "real_ip_header CF-Connecting-IP;"
} > "$TMP"

if [ "$(grep -c set_real_ip_from "$TMP")" -ge 10 ]; then
  mv "$TMP" "$CF_CONF"
  say "сетей Cloudflare: $(grep -c set_real_ip_from "$CF_CONF")"
else
  rm -f "$TMP"
  say "ВНИМАНИЕ: списки сетей Cloudflare не скачались — пропускаю этот шаг"
fi

# ─── 2. Общие пределы ───────────────────────────────────────────────────
step "2/4 Пределы запросов и соединений"
cat > /etc/nginx/conf.d/00-hardening.conf <<'CONF'
# Создано harden-nginx.sh. Пределы объявлены здесь, а применяются в блоке
# сайта: объявление само по себе ничего не ограничивает.

# Не сообщать версию nginx: по ней подбирают известные уязвимости.
server_tokens off;

# Зоны счётчиков. 10 МБ хватает примерно на 160 тысяч адресов.
limit_req_zone  $binary_remote_addr zone=era_site:10m rate=30r/s;
limit_req_zone  $binary_remote_addr zone=era_api:10m  rate=5r/s;
limit_conn_zone $binary_remote_addr zone=era_conn:10m;

# Ответ при срабатывании: 429 «слишком много запросов» понятнее, чем 503.
limit_req_status  429;
limit_conn_status 429;

# Медленные соединения — дешёвый способ занять сервер (атака Slowloris):
# сотня открытых запросов, которые шлют по байту в минуту. Обрываем.
client_body_timeout   15s;
client_header_timeout 15s;
send_timeout          30s;
keepalive_timeout     65s;
CONF
say "зоны объявлены, версия nginx скрыта, таймауты выставлены"

# ─── 3. Применяем пределы к сайту ───────────────────────────────────────
step "3/4 Применяю пределы к сайту"
cp "$SITE" "/root/nginx-enrentauto.$STAMP.bak"
say "копия: /root/nginx-enrentauto.$STAMP.bak"

if grep -q "era_site" "$SITE"; then
  say "пределы уже стоят — пропускаю"
else
  # Вставляем внутрь каждого `location / {` блока сайта.
  python3 -I "$(dirname "$0")/nginx-apply-limits.py" "$SITE" || fail "не удалось вставить пределы"
fi

# ─── 4. Проверка и откат при неудаче ────────────────────────────────────
step "4/4 Проверка"
if nginx -t >/dev/null 2>&1; then
  systemctl reload nginx
  say "nginx принял настройки и перезагружен"
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: $(hostname -f)" http://127.0.0.1 || echo 000)
  say "ответ сервера: $CODE"
else
  cp "/root/nginx-enrentauto.$STAMP.bak" "$SITE"
  rm -f /etc/nginx/conf.d/00-hardening.conf
  nginx -t >/dev/null 2>&1 && systemctl reload nginx
  fail "nginx не принял настройки — всё откачено. Вывод: nginx -t"
fi

echo
echo "═══ Готово ═══"
echo "Откатить: cp /root/nginx-enrentauto.$STAMP.bak $SITE &&"
echo "          rm -f /etc/nginx/conf.d/00-hardening.conf && systemctl reload nginx"
