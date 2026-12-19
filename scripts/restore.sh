#!/bin/bash
#
# Восстановление EnRentAuto из полной резервной копии на чистом сервере.
#
# Запуск:
#   bash restore.sh /root/enrentauto-full-20261116_163819.tar.gz rent.enrentauto.az
#
# Ставит Node.js, PostgreSQL и Nginx, разворачивает код, базу и загруженные
# файлы, поднимает сервис и настраивает веб-сервер на указанный домен.
#
# Сертификат HTTPS выпускается отдельно, ПОСЛЕ того как домен начнёт
# указывать на этот сервер: пока записи DNS ведут на старый адрес, Let's
# Encrypt не сможет подтвердить владение. Команду скрипт напечатает в конце.
#
set -uo pipefail

ARCHIVE="${1:-}"
DOMAIN="${2:-}"

APP_DIR=/opt/enrentauto
UPLOADS_PARENT=/var/lib
NODE_MAJOR=20

say()  { echo "  $1"; }
step() { echo; echo "═══ $1 ═══"; }
fail() { echo; echo "ОШИБКА: $1" >&2; exit 1; }

[ "$(id -u)" = 0 ] || fail "запускать от root"
[ -n "$ARCHIVE" ] || fail "укажите архив: bash restore.sh /путь/enrentauto-full-*.tar.gz домен"
[ -f "$ARCHIVE" ] || fail "файл не найден: $ARCHIVE"
[ -n "$DOMAIN" ] || fail "укажите домен вторым аргументом, например rent.enrentauto.az"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

step "1/8 Распаковываю архив"
tar xzf "$ARCHIVE" -C "$WORK" || fail "архив повреждён"
SRC=$(find "$WORK" -maxdepth 1 -type d -name 'enrentauto-*' | head -1)
[ -n "$SRC" ] || fail "в архиве нет каталога enrentauto-*"
for need in code.tar.gz database.sql.gz server/env.txt; do
  [ -f "$SRC/$need" ] || fail "в архиве нет $need"
done
say "архив в порядке"

step "2/8 Ставлю Node.js, PostgreSQL, Nginx"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq || fail "apt-get update не прошёл"
apt-get install -y -qq curl ca-certificates gnupg rsync >/dev/null

# Штатный пакет Ubuntu ставит Node 18, а проекту нужен 20-й и выше.
if ! command -v node >/dev/null || [ "$(node -v | sed 's/v\([0-9]*\).*/\1/')" -lt "$NODE_MAJOR" ]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null 2>&1
  apt-get install -y -qq nodejs >/dev/null || fail "не удалось поставить Node.js"
fi
# certbot ставим, только если его ещё нет: на сервере, где он уже стоит через
# snap, пакет из apt добавил бы второй механизм продления на те же сертификаты.
PKGS="postgresql nginx"
command -v certbot >/dev/null || PKGS="$PKGS certbot python3-certbot-nginx"
# shellcheck disable=SC2086
apt-get install -y -qq $PKGS >/dev/null \
  || fail "не удалось поставить PostgreSQL или Nginx"
systemctl enable --now postgresql >/dev/null 2>&1
say "Node $(node -v), $(psql --version | head -1)"

step "3/8 Разворачиваю файлы проекта"
[ -d "$APP_DIR" ] && mv "$APP_DIR" "$APP_DIR.old.$(date +%s)" && say "прежний каталог отодвинут в сторону"
tar xzf "$SRC/code.tar.gz" -C /opt || fail "не удалось распаковать код"
[ -d "$APP_DIR" ] || fail "после распаковки нет $APP_DIR"

if [ -f "$SRC/uploads.tar.gz" ]; then
  # Внутри архива верхний каталог называется «uploads», а не
  # «enrentauto/uploads», поэтому распаковываем ВНУТРЬ каталога проекта.
  # Распаковка на уровень выше клала фотографии в /var/lib/uploads.
  mkdir -p "$UPLOADS_PARENT/enrentauto"
  tar xzf "$SRC/uploads.tar.gz" -C "$UPLOADS_PARENT/enrentauto" \
    || fail "не удалось распаковать загрузки"
  chown -R www-data:www-data "$UPLOADS_PARENT/enrentauto"
  FILES=$(find "$UPLOADS_PARENT/enrentauto/uploads" -type f 2>/dev/null | wc -l)
  [ "$FILES" -gt 0 ] || fail "фотографии не распаковались — проверьте uploads.tar.gz"
  say "фотографий и роликов: $FILES ($(du -sh "$UPLOADS_PARENT/enrentauto" | cut -f1))"
else
  say "ВНИМАНИЕ: в архиве нет загруженных файлов"
fi

cp "$SRC/server/env.txt" "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"

# ── История git: без неё на сервере не сделать git pull ─────────────────
# В code.tar.gz каталог .git намеренно не входит (история лежит отдельным
# бандлом, так копия меньше). Но распакованный проект без .git — это тупик:
# обновить его потом можно только новой полной выкладкой. Поэтому историю
# возвращаем на место и восстанавливаем адрес репозитория.
if [ -f "$SRC/repo.bundle" ] && [ ! -d "$APP_DIR/.git" ]; then
  GITTMP="$WORK/repo"
  if git clone -q "$SRC/repo.bundle" "$GITTMP" 2>/dev/null; then
    mv "$GITTMP/.git" "$APP_DIR/.git"
    git -C "$APP_DIR" remote remove origin >/dev/null 2>&1 || true

    REMOTE=$(sed -n '1p' "$SRC/server/git-remote.txt" 2>/dev/null)
    BRANCH=$(sed -n '2p' "$SRC/server/git-remote.txt" 2>/dev/null)
    if [ -n "$REMOTE" ]; then
      git -C "$APP_DIR" remote add origin "$REMOTE"
      [ -n "$BRANCH" ] && git -C "$APP_DIR" branch --set-upstream-to="origin/$BRANCH" 2>/dev/null
      say "история git на месте, обновления: git pull origin ${BRANCH:-<ветка>}"
    else
      say "история git на месте; адрес репозитория добавьте сами: git remote add origin <url>"
    fi
  else
    say "ВНИМАНИЕ: историю git восстановить не удалось — git pull работать не будет"
  fi
fi

step "4/8 Создаю базу данных"
DB_URL=$(grep -m1 '^DATABASE_URL=' "$APP_DIR/.env" | cut -d= -f2- | tr -d "\"'")
[ -n "$DB_URL" ] || fail "в .env нет DATABASE_URL"
CLEAN="${DB_URL%%\?*}"

# postgresql://пользователь:пароль@хост:порт/база
#
# Делим по ПОСЛЕДНЕМУ знаку @, а не по первому: в пароле он вполне может
# встретиться, и деление по первому обрезало бы пароль на первом же символе.
BODY="${CLEAN#*://}"
CREDS="${BODY%@*}"
DB_USER="${CREDS%%:*}"
DB_PASS="${CREDS#*:}"
DB_NAME="${BODY##*/}"
[ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || fail "не разобрал DATABASE_URL"
say "база «$DB_NAME», пользователь «$DB_USER»"

# Пароль передаём переменной psql и подставляем через :'pw' — psql сам
# расставит кавычки. Вклеивать его в текст запроса нельзя: апостроф внутри
# пароля сломал бы команду.
sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" 2>/dev/null | grep -q 1 \
  || sudo -u postgres createuser "$DB_USER" 2>/dev/null
# Запрос подаём на ВВОД, а не через -c: в режиме -c psql переменные не
# раскрывает, и :'pw' уехал бы в базу как есть.
printf 'ALTER ROLE "%s" LOGIN PASSWORD :%s;\n' "$DB_USER" "'pw'" \
  | sudo -u postgres psql -q -v pw="$DB_PASS" >/dev/null 2>&1 \
  || fail "не удалось задать пароль пользователю базы"
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1 \
  || sudo -u postgres createdb "$DB_NAME" -O "$DB_USER" \
  || fail "не удалось создать базу"

gunzip -c "$SRC/database.sql.gz" | sudo -u postgres psql -q "$DB_NAME" >/dev/null 2>&1
CARS=$(sudo -u postgres psql -tA "$DB_NAME" -c 'SELECT count(*) FROM "Car";' 2>/dev/null || echo 0)
[ "$CARS" -gt 0 ] 2>/dev/null && say "восстановлено машин: $CARS" || say "ВНИМАНИЕ: в базе нет машин — проверьте вручную"

step "5/8 Собираю проект"
cd "$APP_DIR" || fail "нет $APP_DIR"
npm ci --no-audit --no-fund >/dev/null 2>&1 || fail "npm ci не прошёл — смотрите вывод: cd $APP_DIR && npm ci"
npx prisma generate >/dev/null 2>&1 || fail "prisma generate не прошёл"
npx prisma migrate deploy >/dev/null 2>&1 || say "ВНИМАНИЕ: migrate deploy не прошёл, проверьте вручную"
NODE_OPTIONS="--max-old-space-size=${BUILD_MEM:-900}" npm run build >/dev/null 2>&1 \
  || fail "сборка не прошла — смотрите вывод: cd $APP_DIR && npm run build"
chown -R www-data:www-data "$APP_DIR"
say "собрано"

step "6/8 Настраиваю службу"
if [ -f "$SRC/server/enrentauto.service" ]; then
  cp "$SRC/server/enrentauto.service" /etc/systemd/system/enrentauto.service
else
  cat > /etc/systemd/system/enrentauto.service <<'UNIT'
[Unit]
Description=EnRentAuto (Next.js)
After=network.target postgresql.service

[Service]
Type=simple
WorkingDirectory=/opt/enrentauto
EnvironmentFile=/opt/enrentauto/.env
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5
User=www-data
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
UNIT
fi
systemctl daemon-reload
systemctl enable --now enrentauto >/dev/null 2>&1
sleep 5
systemctl is-active --quiet enrentauto || fail "служба не поднялась: journalctl -u enrentauto -n 50"
say "служба работает"

step "7/8 Настраиваю Nginx"
# Конфиг пишем заново, а не берём из архива: там прописан сертификат, которого
# на этом сервере ещё нет, и nginx не прошёл бы проверку. HTTPS добавит certbot.
cat > /etc/nginx/sites-available/enrentauto <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    # Видео и фотографии машин: 12 МБ по умолчанию не хватает.
    client_max_body_size 64m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
}
CONF
ln -sf /etc/nginx/sites-available/enrentauto /etc/nginx/sites-enabled/enrentauto
rm -f /etc/nginx/sites-enabled/default
nginx -t >/dev/null 2>&1 || fail "nginx не принял настройки: nginx -t"
systemctl reload nginx
say "сайт отдаётся по http://$DOMAIN"

step "8/8 Проверка"
CODE=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 || echo 000)
say "ответ приложения: $CODE"
[ "$CODE" = 200 ] || say "ВНИМАНИЕ: ожидался 200 — смотрите journalctl -u enrentauto -n 50"

echo
echo "═══ Готово ═══"
echo
echo "Осталось два шага:"
echo
echo "1. Переключить домен $DOMAIN на этот сервер (запись A → $(hostname -I | awk '{print $1}'))."
echo
echo "2. Когда домен начнёт сюда указывать — выпустить сертификат:"
echo "     certbot --nginx -d $DOMAIN"
echo
echo "Проверка после:  curl -sI https://$DOMAIN | head -1"
