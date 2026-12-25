import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { authConfig, isStaff } from '@/lib/auth.config';
import { normalizeLogin } from '@/lib/login';
import { clientIp } from '@/lib/myBookings';
import { isLoginBlocked, recordLoginFailure, recordLoginSuccess } from '@/lib/loginGuard';
import { logAction } from '@/lib/audit';

/**
 * Auth.js — полная конфигурация с провайдером, который ходит в БД.
 * Работает в Node.js (нужны Prisma и bcrypt). Проверка сессии в middleware
 * использует src/lib/auth.config.ts, где провайдеров нет.
 *
 * Логином служит e-mail ИЛИ номер телефона — оба хранятся в User.email
 * в каноническом виде (см. src/lib/login.ts).
 */

const credentialsSchema = z.object({
  login: z.string().min(3).max(120),
  password: z.string().min(6).max(200),
});

/**
 * Хеш случайной строки: сравниваем с ним, когда пользователя нет или вход
 * закрыт. Время ответа тогда не отличается от случая «пароль неверный», и по
 * задержке нельзя выяснить, существует ли такой логин.
 */
const DUMMY_HASH = '$2a$12$dca.DnUHg8m35hzTe7RgcOAEi7K0ZFY074KDKGz5of6t5axeYToR2';

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: 'credentials',
      credentials: {
        login: { label: 'E-mail или телефон', type: 'text' },
        password: { label: 'Пароль', type: 'password' },
      },
      async authorize(raw, request) {
        const ip = clientIp(request);
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) {
          recordLoginFailure(ip, '-');
          return null;
        }

        const login = normalizeLogin(parsed.data.login);

        // Вход закрыт после серии промахов: пароль даже не проверяем, но
        // время тратим то же, что и на обычную проверку.
        if (isLoginBlocked(ip, login)) {
          await bcrypt.compare(parsed.data.password, DUMMY_HASH);
          return null;
        }

        const user = await prisma.user.findUnique({ where: { email: login } });
        const ok = await bcrypt.compare(
          parsed.data.password,
          user?.passwordHash ?? DUMMY_HASH,
        );

        if (!user || !user.isActive || !ok) {
          const lockedNow = recordLoginFailure(ip, login);
          if (lockedNow) {
            console.warn(`[auth] вход временно закрыт после серии неудачных попыток (ip=${ip})`);
            // Одно событие на закрытие, а не по записи на каждую попытку:
            // иначе перебор забил бы журнал.
            await logAction({
              userId: user?.id ?? null,
              action: 'LOGIN_LOCKOUT',
              entity: 'User',
              entityId: user?.id ?? 'unknown',
              meta: { ip },
            });
          }
          return null;
        }

        recordLoginSuccess(ip, login);

        // Отметка о входе — видно в админке «последний вход».
        await prisma.user
          .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
          .catch(() => undefined);

        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
});

export { isStaff };

/**
 * Требует сотрудника. Возвращает сессию либо null.
 * Использовать в API-роутах; страницы защищены в middleware.
 *
 * Роль и активность берём из БД, а не из токена: токен живёт до 12 часов,
 * и заблокированный или разжалованный сотрудник иначе сохранял бы доступ.
 */
export async function requireStaff() {
  const session = await auth();
  if (!session?.user || !isStaff(session.user.role)) return null;

  const row = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isActive: true, role: true },
  });
  if (!row?.isActive || !isStaff(row.role)) return null;

  return { ...session, user: { ...session.user, role: row.role } };
}

/** Только администратор: управление пользователями и подобные операции. */
export async function requireAdmin() {
  const session = await requireStaff();
  return session && session.user.role === 'ADMIN' ? session : null;
}
