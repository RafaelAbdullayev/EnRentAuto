#!/usr/bin/env bash
# Ежедневная лёгкая копия: база + фотографии. Без кода (он в git) и без .env.
#
# Не мешает сайту:
#   • работает с самым низким приоритетом процессора и диска (nice/ionice);
#   • не запускается, если свободного места меньше MIN_FREE_MB;
#   • хранит ограниченное число копий и удаляет старые;
#   • фото кладёт «жёсткими ссылками»: неизменившиеся файлы не занимают
#     места второй раз, снимок фото почти ничего не весит.
#
# Установка:  bash scripts/daily-backup.sh --install   (один раз)
set -uo pipefail

APP_DIR="${APP_DIR:-/opt/enrentauto}"
UPLOADS="${UPLOADS:-/var/lib/enrentauto/uploads}"
DEST="${DEST:-/var/backups/enrentauto}"
KEEP_DB="${KEEP_DB:-7}"          # сколько дней хранить базу
KEEP_PHOTOS="${KEEP_PHOTOS:-3}"  # сколько снимков фото хранить
MIN_FREE_MB="${MIN_FREE_MB:-1500}"
LOG="$DEST/backup.log"

SELF="$(readlink -f "$0")"

if [ "${1:-}" = "--install" ]; then
  [ "$(id -u)" = 0 ] || { echo "Запусти от root"; exit 1; }
  mkdir -p "$DEST" && chmod 700 "$DEST"
  # 04:17 по серверу — ночью, когда посетителей меньше всего.
  echo "17 4 * * * root nice -n 19 ionice -c3 bash $SELF >> $LOG 2>&1" > /etc/cron.d/enrentauto-backup
  chmod 644 /etc/cron.d/enrentauto-backup
  echo "Готово: копия каждую ночь в 04:17. Папка: $DEST. Журнал: $LOG"
  echo "Проверить сейчас: bash $SELF"
  exit 0
fi

log() { echo "[$(date '+%F %T')] $*"; }
fail() { log "ОШИБКА: $*"; exit 1; }

mkdir -p "$DEST/db" "$DEST/photos" && chmod 700 "$DEST"

# Низкий приоритет и при ручном запуске.
renice -n 19 $$ >/dev/null 2>&1; ionice -c3 -p $$ >/dev/null 2>&1

# Своя блокировка: два запуска одновременно не нужны.
exec 9>"$DEST/.lock"; flock -n 9 || fail "предыдущая копия ещё идёт"

FREE_MB=$(df -Pm "$DEST" | awk 'NR==2{print $4}')
[ "${FREE_MB:-0}" -ge "$MIN_FREE_MB" ] || fail "свободно ${FREE_MB} МБ (< $MIN_FREE_MB) — копию пропускаю, чтобы не забить диск"

DB_URL=$(grep -m1 '^DATABASE_URL=' "$APP_DIR/.env" 2>/dev/null | cut -d= -f2- | tr -d "\"'")
[ -n "$DB_URL" ] || fail "в $APP_DIR/.env нет DATABASE_URL"
DB_URL="${DB_URL%%\?*}"

STAMP=$(date +%Y%m%d_%H%M)

# ── база: пишем во временный файл, на место — только если всё получилось ──
TMP="$DEST/db/.tmp_$STAMP.sql.gz"
if pg_dump "$DB_URL" 2>>"$LOG" | gzip -6 > "$TMP" && [ -s "$TMP" ] && gzip -t "$TMP"; then
  mv "$TMP" "$DEST/db/db_$STAMP.sql.gz"; chmod 600 "$DEST/db/db_$STAMP.sql.gz"
  log "база: db_$STAMP.sql.gz ($(du -h "$DEST/db/db_$STAMP.sql.gz" | cut -f1))"
else
  rm -f "$TMP"; fail "pg_dump не отработал — старые копии не тронуты"
fi
ls -1t "$DEST"/db/db_*.sql.gz 2>/dev/null | tail -n +$((KEEP_DB + 1)) | xargs -r rm -f

# ── фото ──
if [ -d "$UPLOADS" ]; then
  PREV=$(ls -1dt "$DEST"/photos/snap_* 2>/dev/null | head -1)
  NEW="$DEST/photos/snap_$STAMP"
  # Файлы загрузок получают уникальные имена и потом не меняются, поэтому
  # снимок = жёсткие ссылки на прошлый + копия только новых файлов (cp -n).
  if { [ -n "$PREV" ] && cp -al "$PREV" "$NEW" || mkdir -p "$NEW"; } \
     && cp -an "$UPLOADS"/. "$NEW"/ 2>>"$LOG"; then
    log "фото: snap_$STAMP ($(find "$NEW" -type f | wc -l) файлов)"
  else
    rm -rf "$NEW"; log "ВНИМАНИЕ: копия фото не удалась"
  fi
  ls -1dt "$DEST"/photos/snap_* 2>/dev/null | tail -n +$((KEEP_PHOTOS + 1)) | xargs -r rm -rf
else
  log "ВНИМАНИЕ: нет каталога фото $UPLOADS"
fi

log "готово. Всего занято копиями: $(du -sh "$DEST" | cut -f1), свободно на диске: $(df -Ph "$DEST" | awk 'NR==2{print $4}')"
