import { NextResponse, type NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { logAction } from '@/lib/audit';
import { userActionSchema } from '@/lib/userRules';
import { zodErrors } from '@/lib/validation';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/users/[id] — заблокировать / включить, сменить роль,
 * сбросить пароль. Только ADMIN.
 *
 * Защита от самоблокировки: нельзя отключить или разжаловать себя и нельзя
 * оставить систему без единого активного администратора.
 */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: 'Доступно только администратору' }, { status: 403 });
  }
  const { id } = await params;

  const parsed = userActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Некорректный запрос', fields: zodErrors(parsed.error) },
      { status: 422 },
    );
  }
  const input = parsed.data;

  try {
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target || target.role === 'USER') {
      return NextResponse.json({ error: 'Сотрудник не найден' }, { status: 404 });
    }

    const isSelf = target.id === session.user.id;
    const losesAdmin =
      input.action === 'deactivate' || (input.action === 'setRole' && input.role !== 'ADMIN');

    if (losesAdmin && target.role === 'ADMIN') {
      if (isSelf) {
        return NextResponse.json(
          { error: 'Нельзя отключить или разжаловать самого себя' },
          { status: 409 },
        );
      }
      const otherAdmins = await prisma.user.count({
        where: { role: 'ADMIN', isActive: true, id: { not: target.id } },
      });
      if (otherAdmins === 0) {
        return NextResponse.json(
          { error: 'Должен остаться хотя бы один активный администратор' },
          { status: 409 },
        );
      }
    }

    let data: Record<string, unknown> = {};
    let actionName = '';
    switch (input.action) {
      case 'deactivate':
        data = { isActive: false };
        actionName = 'USER_DEACTIVATED';
        break;
      case 'activate':
        data = { isActive: true };
        actionName = 'USER_ACTIVATED';
        break;
      case 'setRole':
        data = { role: input.role };
        actionName = 'USER_ROLE_CHANGED';
        break;
      case 'resetPassword':
        data = { passwordHash: await bcrypt.hash(input.password, 12) };
        actionName = 'USER_PASSWORD_RESET';
        break;
    }

    await prisma.user.update({ where: { id }, data });

    // Сам пароль в журнал не пишем — только факт сброса.
    await logAction({
      userId: session.user.id,
      action: actionName,
      entity: 'User',
      entityId: id,
      meta: {
        login: target.email,
        ...(input.action === 'setRole' ? { role: input.role } : {}),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[admin/users:PATCH] ошибка:', error);
    return NextResponse.json({ error: 'Не удалось выполнить действие' }, { status: 500 });
  }
}
