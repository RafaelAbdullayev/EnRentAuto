import { NextResponse, type NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { logAction } from '@/lib/audit';
import { normalizeLogin } from '@/lib/login';
import { createUserSchema } from '@/lib/userRules';
import { zodErrors } from '@/lib/validation';

export const runtime = 'nodejs';

/**
 * POST /api/admin/users — создать сотрудника (второго администратора или
 * менеджера). Только для роли ADMIN. Пароль задаёт создающий и сообщает его
 * человеку сам; в журнал и в ответ пароль не попадает.
 */
export async function POST(request: NextRequest) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: 'Доступно только администратору' }, { status: 403 });
  }

  const parsed = createUserSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Проверьте поля', fields: zodErrors(parsed.error) },
      { status: 422 },
    );
  }
  const { name, role, password } = parsed.data;
  const login = normalizeLogin(parsed.data.login);

  if (password.toLowerCase().includes(login.split('@')[0].toLowerCase()) && login.length > 4) {
    return NextResponse.json(
      { error: 'Проверьте поля', fields: { password: 'Пароль не должен содержать логин' } },
      { status: 422 },
    );
  }

  try {
    const exists = await prisma.user.findUnique({ where: { email: login }, select: { id: true } });
    if (exists) {
      return NextResponse.json(
        { error: 'Проверьте поля', fields: { login: 'Пользователь с таким логином уже есть' } },
        { status: 409 },
      );
    }

    const user = await prisma.user.create({
      data: { email: login, name, role, passwordHash: await bcrypt.hash(password, 12) },
      select: { id: true, email: true, name: true, role: true },
    });

    await logAction({
      userId: session.user.id,
      action: 'USER_CREATED',
      entity: 'User',
      entityId: user.id,
      meta: { login: user.email, role: user.role },
    });

    return NextResponse.json({ ok: true, user }, { status: 201 });
  } catch (error) {
    console.error('[admin/users:POST] ошибка:', error);
    return NextResponse.json({ error: 'Не удалось создать пользователя' }, { status: 500 });
  }
}
