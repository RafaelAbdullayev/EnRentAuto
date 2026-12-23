import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { UsersManager } from '@/components/admin/UsersManager';

export const metadata: Metadata = { title: 'Пользователи' };
export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const session = await requireAdmin();
  // Менеджерам раздел недоступен: управлять доступом может только администратор.
  if (!session) redirect('/admin');

  const users = await prisma.user.findMany({
    where: { role: { in: ['ADMIN', 'MANAGER'] } },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, name: true, email: true, role: true, isActive: true, lastLoginAt: true },
  });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Пользователи</h1>
        <p className="mt-1 max-w-2xl text-sm text-zinc-500">
          Сотрудники, которые входят в админ-панель. Администратор управляет всем, включая этот
          раздел; менеджер работает с заказами и автопарком, но не может добавлять людей.
        </p>
      </header>

      <UsersManager
        meId={session.user.id}
        users={users.map((u) => ({
          ...u,
          role: u.role as 'ADMIN' | 'MANAGER',
          lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
        }))}
      />
    </div>
  );
}
