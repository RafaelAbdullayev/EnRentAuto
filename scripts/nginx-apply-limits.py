#!/usr/bin/env python3
"""Вставляет пределы частоты запросов в конфигурацию сайта для nginx.

Вызывается из harden-nginx.sh. Отдельным файлом, а не куском внутри
bash-скрипта: там он оказался бы в кавычках внутри кавычек, где легко
ошибиться с экранированием и не заметить этого.

Работа идёт по строкам, без регулярных выражений: конфигурацию nginx
правил уже certbot, и строки в ней разные. Ищем ровно `location / {`
и ставим пределы первой строкой внутри, а блок для /api/ и ловушку для
ботов — перед ним.

Запуск повторно безопасен: если пределы уже стоят, файл не меняется.
"""

import sys

LIMITS = """        # Пределы частоты. burst — запас на всплеск: одна страница тянет
        # десятки файлов разом, и без запаса предел бил бы по обычному
        # посетителю, а не по нападающему.
        limit_req  zone=era_site burst=60 nodelay;
        limit_conn era_conn 20;
"""

API = r"""    # Запросы к API бережём строже: именно сюда ломятся перебором.
    location /api/ {
        limit_req  zone=era_api burst=20 nodelay;
        limit_conn era_conn 10;

        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Боты круглосуточно перебирают чужие конфиги и панели — в логах этого
    # сервера были /dev/.env, /sftp.json, /static/auth.json. Отвечаем сразу,
    # не беспокоя приложение: и логи чище, и нагрузки меньше.
    location ~* /(\.env|\.git|wp-admin|wp-login|xmlrpc|phpmyadmin|\.aws|sftp\.json|auth\.json) {
        access_log off;
        return 404;
    }

"""


def apply(text: str) -> tuple[str, bool]:
    """Возвращает изменённый текст и признак, что пределы вставлены."""
    if "era_site" in text:
        return text, False

    out: list[str] = []
    inserted = False
    api_done = False

    for line in text.splitlines(keepends=True):
        is_root_location = line.strip() == "location / {"

        if is_root_location and not api_done:
            out.append(API)
            api_done = True

        out.append(line)

        if is_root_location and not inserted:
            out.append(LIMITS)
            inserted = True

    return "".join(out), inserted


def main() -> int:
    if len(sys.argv) != 2:
        print("использование: nginx-apply-limits.py <файл конфигурации>", file=sys.stderr)
        return 2

    path = sys.argv[1]
    with open(path, encoding="utf-8") as handle:
        text = handle.read()

    result, inserted = apply(text)

    if result == text:
        print("  пределы уже стоят — файл не изменён")
        return 0

    if not inserted:
        print("  ВНИМАНИЕ: блок `location / {` не найден, пределы не вставлены", file=sys.stderr)
        return 1

    with open(path, "w", encoding="utf-8") as handle:
        handle.write(result)
    print("  пределы вставлены")
    return 0


if __name__ == "__main__":
    sys.exit(main())
