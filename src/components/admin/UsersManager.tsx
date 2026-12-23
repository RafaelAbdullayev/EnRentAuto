'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/format';

interface Row {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'MANAGER';
  isActive: boolean;
  lastLoginAt: string | null;
}

const ROLE_LABEL = { ADMIN: 'Администратор', MANAGER: 'Менеджер' } as const;

/** Случайный пароль: без похожих символов (0/O, 1/l), с буквами и цифрами. */
function generatePassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  const bytes = new Uint32Array(14);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => all[b % all.length]);
  // Гарантируем и букву, и цифру.
  chars[0] = letters[bytes[0] % letters.length];
  chars[1] = digits[bytes[1] % digits.length];
  return chars.join('');
}

function formatLast(iso: string | null): string {
  if (!iso) return 'ещё не входил';
  return new Date(iso).toLocaleString('ru-RU', {
    timeZone: 'Asia/Baku',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function UsersManager({ meId, users }: { meId: string; users: Row[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', login: '', role: 'ADMIN', password: '' });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ login: string; password: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [rowMsg, setRowMsg] = useState<string | null>(null);
  const [reset, setReset] = useState<{ id: string; password: string } | null>(null);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setFields((f) => ({ ...f, [key]: '' }));
  };

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setFields({});
    setCreated(null);
    setPending(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFields(data.fields ?? {});
        setError(data.error ?? 'Не удалось создать пользователя');
        return;
      }
      setCreated({ login: data.user.email, password: form.password });
      setForm({ name: '', login: '', role: 'ADMIN', password: '' });
      router.refresh();
    } catch {
      setError('Сеть недоступна. Повторите попытку.');
    } finally {
      setPending(false);
    }
  }

  async function act(id: string, body: Record<string, unknown>, okMsg: string) {
    setRowMsg(null);
    const res = await fetch(`/api/admin/users/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setRowMsg(data.fields?.password ?? data.error ?? 'Не удалось выполнить действие');
      return false;
    }
    setRowMsg(okMsg);
    router.refresh();
    return true;
  }

  return (
    <div className="space-y-6">
      <section className="surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead className="text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-4 py-3 text-start">Сотрудник</th>
                <th className="px-4 py-3 text-start">Роль</th>
                <th className="px-4 py-3 text-start">Последний вход</th>
                <th className="px-4 py-3 text-start">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700">
              {users.map((u) => (
                <tr key={u.id} className={cn(!u.isActive && 'opacity-60')}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-zinc-100">
                      {u.name} {u.id === meId && <span className="text-xs text-accent">(вы)</span>}
                    </div>
                    <div className="text-xs text-zinc-500" dir="ltr">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 text-zinc-300">
                    {ROLE_LABEL[u.role]}
                    {!u.isActive && <span className="ms-2 text-xs text-signal-cancel">заблокирован</span>}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">{formatLast(u.lastLoginAt)}</td>
                  <td className="px-4 py-3">
                    {u.id === meId ? (
                      <span className="text-xs text-zinc-600">свой пароль — в «Профиле»</span>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn-ghost !px-3 !py-1.5 text-xs"
                          onClick={() => {
                            const label = u.isActive ? 'заблокировать' : 'разблокировать';
                            if (confirm(`Точно ${label} «${u.name}»?`))
                              void act(u.id, { action: u.isActive ? 'deactivate' : 'activate' }, u.isActive ? 'Доступ закрыт сразу.' : 'Доступ возвращён.');
                          }}
                        >
                          {u.isActive ? 'Заблокировать' : 'Разблокировать'}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost !px-3 !py-1.5 text-xs"
                          onClick={() => {
                            const role = u.role === 'ADMIN' ? 'MANAGER' : 'ADMIN';
                            if (confirm(`Сделать «${u.name}»: ${ROLE_LABEL[role]}?`))
                              void act(u.id, { action: 'setRole', role }, 'Роль изменена.');
                          }}
                        >
                          {u.role === 'ADMIN' ? 'В менеджеры' : 'В администраторы'}
                        </button>
                        <button
                          type="button"
                          className="btn-ghost !px-3 !py-1.5 text-xs"
                          onClick={() => setReset({ id: u.id, password: generatePassword() })}
                        >
                          Сбросить пароль
                        </button>
                      </div>
                    )}
                    {reset?.id === u.id && (
                      <div className="mt-3 rounded-xl border border-ink-700 bg-ink-900/60 p-3">
                        <label className="label" htmlFor={`rp-${u.id}`}>Новый пароль (его нужно передать человеку)</label>
                        <input
                          id={`rp-${u.id}`}
                          dir="ltr"
                          className="field font-mono"
                          value={reset.password}
                          onChange={(e) => setReset({ id: u.id, password: e.target.value })}
                        />
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            className="btn-primary !px-4 !py-2 text-xs"
                            onClick={async () => {
                              if (await act(u.id, { action: 'resetPassword', password: reset.password }, `Пароль сброшен. Передайте его: ${reset.password}`)) setReset(null);
                            }}
                          >
                            Сохранить пароль
                          </button>
                          <button type="button" className="btn-ghost !px-4 !py-2 text-xs" onClick={() => setReset(null)}>
                            Отмена
                          </button>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rowMsg && <p className="border-t border-ink-700 px-4 py-3 text-sm text-zinc-300">{rowMsg}</p>}
      </section>

      <section className="surface p-6">
        <h2 className="text-base font-semibold text-white">Добавить сотрудника</h2>
        <p className="mt-1 max-w-2xl text-sm text-zinc-500">
          Придумайте пароль (или сгенерируйте) и передайте человеку. После первого входа ему стоит
          сменить пароль в разделе «Профиль».
        </p>

        {created && (
          <div className="mt-4 rounded-xl border border-signal-active/40 bg-signal-active/10 p-4 text-sm text-signal-active">
            Сотрудник создан. Логин: <b dir="ltr">{created.login}</b> · пароль:{' '}
            <b className="font-mono" dir="ltr">{created.password}</b>. Сохраните или передайте
            сейчас: потом пароль нигде не показывается.
          </div>
        )}

        <form onSubmit={create} className="mt-5 grid max-w-2xl gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="u-name">Имя</label>
            <input id="u-name" className={cn('field', fields.name && 'field-error')} value={form.name} onChange={set('name')} required />
            {fields.name && <p className="error-text">{fields.name}</p>}
          </div>
          <div>
            <label className="label" htmlFor="u-login">E-mail или телефон (логин)</label>
            <input id="u-login" dir="ltr" autoComplete="off" className={cn('field', fields.login && 'field-error')} value={form.login} onChange={set('login')} required />
            {fields.login && <p className="error-text">{fields.login}</p>}
          </div>
          <div>
            <label className="label" htmlFor="u-role">Роль</label>
            <select id="u-role" className="field" value={form.role} onChange={set('role')}>
              <option value="ADMIN">Администратор — полный доступ, включая пользователей</option>
              <option value="MANAGER">Менеджер — заказы и автопарк, без пользователей</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="u-pass">Пароль</label>
            <div className="flex gap-2">
              <input id="u-pass" dir="ltr" autoComplete="new-password" className={cn('field font-mono', fields.password && 'field-error')} value={form.password} onChange={set('password')} required />
              <button type="button" className="btn-ghost shrink-0 !px-3 text-xs" onClick={() => setForm((f) => ({ ...f, password: generatePassword() }))}>
                Сгенерировать
              </button>
            </div>
            {fields.password ? <p className="error-text">{fields.password}</p> : <p className="hint">Минимум 10 символов, буквы и хотя бы одна цифра.</p>}
          </div>

          {error && <p className="error-text sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2">
            <button type="submit" disabled={pending} className="btn-primary">
              {pending ? 'Создаём…' : 'Создать сотрудника'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
