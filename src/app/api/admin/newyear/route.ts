import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { requireStaff } from '@/lib/auth';
import { logAction } from '@/lib/audit';
import { NEW_YEAR_MODES } from '@/lib/newYear';
import { saveNewYearMode } from '@/lib/settings';

export const runtime = 'nodejs';

const schema = z.object({ mode: z.enum(NEW_YEAR_MODES) });

/** PUT /api/admin/newyear — режим новогоднего оформления: off | auto | on. */
export async function PUT(request: NextRequest) {
  const session = await requireStaff();
  if (!session) {
    return NextResponse.json({ error: 'Требуется авторизация администратора' }, { status: 401 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Допустимо: off, auto, on' }, { status: 422 });
  }
  try {
    const mode = await saveNewYearMode(parsed.data.mode);
    await logAction({
      userId: session.user.id,
      action: 'NEW_YEAR_MODE_CHANGED',
      entity: 'Settings',
      entityId: 'singleton',
      meta: { mode },
    });
    return NextResponse.json({ ok: true, mode });
  } catch (error) {
    console.error('[admin/newyear:PUT] ошибка:', error);
    return NextResponse.json({ error: 'Не удалось сохранить' }, { status: 500 });
  }
}
