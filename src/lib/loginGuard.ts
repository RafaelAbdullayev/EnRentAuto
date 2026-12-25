/**
 * Защита входа от перебора паролей.
 *
 * Счётчики хранятся в памяти процесса: сайт работает одним процессом, а после
 * перезапуска сервиса счётчики обнуляются — это допустимо, как и для остальных
 * ограничителей проекта (см. tooManyAttempts в myBookings.ts). Второй рубеж —
 * правило Cloudflare на путь /api/auth/ (см. SECURITY_HARDENING.md).
 *
 * Считаем именно НЕУДАЧНЫЕ попытки и сбрасываем счётчик после успешного
 * входа. Если считать все обращения, постороннему достаточно слать запросы с
 * чужим логином, чтобы владелец не смог войти сам.
 *
 * Порог по адресу ниже порога по логину: с одного адреса нельзя набрать
 * достаточно промахов, чтобы заблокировать чужую учётную запись целиком.
 */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 8;
const MAX_FAILS_PER_LOGIN = 15;
/** Верхняя граница размера таблицы: защита памяти от потока случайных логинов. */
const MAX_ENTRIES = 5000;

type Entry = { count: number; until: number };

const byIp = new Map<string, Entry>();
const byLogin = new Map<string, Entry>();

function live(map: Map<string, Entry>, key: string, now: number): Entry | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (entry.until < now) {
    map.delete(key);
    return undefined;
  }
  return entry;
}

function bump(map: Map<string, Entry>, key: string, now: number): number {
  const current = live(map, key, now);
  if (current) {
    current.count += 1;
    return current.count;
  }
  if (map.size >= MAX_ENTRIES) {
    for (const [k, v] of map) if (v.until < now) map.delete(k);
    // Таблица всё ещё полна живыми записями — вытесняем самую старую.
    if (map.size >= MAX_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
  }
  map.set(key, { count: 1, until: now + WINDOW_MS });
  return 1;
}

/** true, если вход для этой пары «адрес + логин» сейчас закрыт. */
export function isLoginBlocked(ip: string, login: string): boolean {
  const now = Date.now();
  const ipHits = live(byIp, ip, now)?.count ?? 0;
  const loginHits = live(byLogin, login, now)?.count ?? 0;
  return ipHits >= MAX_FAILS_PER_IP || loginHits >= MAX_FAILS_PER_LOGIN;
}

/**
 * Записывает неудачную попытку. Возвращает true, если именно эта попытка
 * закрыла вход — чтобы записать в журнал одно событие, а не тысячу.
 */
export function recordLoginFailure(ip: string, login: string): boolean {
  const now = Date.now();
  const ipHits = bump(byIp, ip, now);
  const loginHits = bump(byLogin, login, now);
  return ipHits === MAX_FAILS_PER_IP || loginHits === MAX_FAILS_PER_LOGIN;
}

/** После успешного входа счётчики этой пары очищаются. */
export function recordLoginSuccess(ip: string, login: string): void {
  byIp.delete(ip);
  byLogin.delete(login);
}
