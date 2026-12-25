#!/usr/bin/env bash
# Выставляет суточные цены по рынку проката Баку (декабрь 2026), ₼.
#   bash scripts/apply-prices.sh           — только показать «было → станет», ничего не менять
#   bash scripts/apply-prices.sh --apply   — сделать копию БД и применить цены
# Автомобили сопоставляются по марке, модели и году; архивные не трогаются.
# Меняется только pricePerDay (скидка, залог и остальное остаются как есть).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${DATABASE_URL:-}" ]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2- | tr -d '"'"'" )"
fi
URL="${DATABASE_URL%%\?*}"
[ -n "$URL" ] || { echo "DATABASE_URL не найден"; exit 1; }

APPLY=0; [ "${1:-}" = "--apply" ] && APPLY=1

if [ "$APPLY" = 1 ]; then
  mkdir -p /root/backups
  BK="/root/backups/pre-prices-$(date +%F_%H%M%S).sql.gz"
  pg_dump "$URL" | gzip > "$BK"
  echo "Резервная копия базы: $BK"
fi

export PGCLIENTENCODING=UTF8 PAGER=cat
psql "$URL" -X -v ON_ERROR_STOP=1 -v apply="$APPLY" -P pager=off -P border=1 <<'SQL'
BEGIN;
CREATE TEMP TABLE np (brand text, model text, year int, price int) ON COMMIT DROP;
INSERT INTO np VALUES
 ('BMW','5 серии',2026,160),
 ('BMW','M5',2026,250),
 ('BMW','X3',2021,130),
 ('BMW','X5 G05',2023,260),
 ('Chevrolet','Malibu',2017,80),
 ('Ford','Fusion SE',2026,100),
 ('Ford','Mustang',2017,140),
 ('Ford','Mustang Convertible',2018,160),
 ('Hyundai','Elantra',2016,65),
 ('Hyundai','Elantra',2026,90),
 ('Hyundai','Elantra AD',2018,70),
 ('Hyundai','Elantra AD',2020,75),
 ('Hyundai','Santa Fe',2018,95),
 ('Hyundai','Sonata LF',2016,80),
 ('Hyundai','Tucson',2026,110),
 ('Hyundai','Tucson (TL)',2018,85),
 ('Hyundai','Tucson Travel',2018,90),
 ('Kia','Cerato III (YD)',2018,75),
 ('Kia','Forte',2024,85),
 ('Kia','Optima JF',2018,90),
 ('Land Rover','Defender 110',2026,350),
 ('Mercedes-Benz','E-Class AMG Line',2026,220),
 ('Mercedes-Benz','G-Class AMG',2015,450),
 ('Mercedes-Benz','G63 AMG',2019,700),
 ('Mercedes-Benz','GLE 53 AMG Coupe',2026,380),
 ('Mercedes-Benz','S-Class',2026,630),
 ('Mitsubishi','Pajero Sport',2019,140),
 ('Porsche','Panamera',2020,300),
 ('Range Rover','L405 Restyling',2021,450),
 ('Range Rover','Velar R-Dynamic',2026,350),
 ('Range Rover','Vogue',2026,700),
 ('Toyota','Land Cruiser 300',2026,450),
 ('Toyota','Land Cruiser Prado',2026,280);

CREATE TEMP TABLE m ON COMMIT DROP AS
SELECT c.id, c.brand, c.model, c.year, c."pricePerDay" AS old, p.price AS new
FROM "Car" c
LEFT JOIN np p
  ON lower(p.brand) = lower(c.brand)
 AND regexp_replace(lower(p.model), '\s+', ' ', 'g') = regexp_replace(lower(trim(c.model)), '\s+', ' ', 'g')
 AND p.year = c.year
WHERE NOT c."isArchived";

\echo '--- Что изменится ---'
SELECT brand AS "Марка", model AS "Модель", year AS "Год", old AS "Было", new AS "Станет"
FROM m WHERE new IS NOT NULL AND new <> old ORDER BY brand, model, year;

\echo '--- Без нового тарифа (цена останется прежней) ---'
SELECT brand AS "Марка", model AS "Модель", year AS "Год", old AS "Цена" FROM m WHERE new IS NULL ORDER BY 1,2;

\if :apply
  UPDATE "Car" c SET "pricePerDay" = m.new, "updatedAt" = now()
  FROM m WHERE m.id = c.id AND m.new IS NOT NULL AND m.new <> c."pricePerDay";
  \echo 'ЦЕНЫ ПРИМЕНЕНЫ'
  COMMIT;
\else
  \echo 'Пробный просмотр: ничего не изменено. Для применения: bash scripts/apply-prices.sh --apply'
  ROLLBACK;
\endif
SQL
