#!/usr/bin/env bash
# Только чтение: выводит все автомобили из базы (без архива) с ценой, скидкой,
# залогом и числом фотографий. Ничего не меняет. Пароль не печатается.
set -euo pipefail
cd "$(dirname "$0")/.."

URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"'"'" | sed 's/?.*//')"
[ -n "$URL" ] || { echo "DATABASE_URL не найден в .env"; exit 1; }

PGCLIENTENCODING=UTF8 PAGER=cat psql "$URL" -X -P pager=off -P border=1 <<'SQL'
SELECT c.brand AS "Марка", c.model AS "Модель", c.year AS "Год",
       c."pricePerDay" AS "Цена_AZN", c.discount AS "Скидка_%", c.deposit AS "Залог",
       (SELECT count(*) FROM "CarImage" i WHERE i."carId" = c.id) AS "Фото"
FROM "Car" c
WHERE NOT c."isArchived"
ORDER BY c.brand, c.model;
SQL
