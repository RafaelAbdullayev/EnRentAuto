import { z } from 'zod';
import { isValidLogin } from '@/lib/login';

/** Тот же порог, что и при смене собственного пароля. */
export const newPasswordSchema = z
  .string()
  .min(10, 'Минимум 10 символов')
  .max(200, 'Слишком длинный пароль')
  .refine((v) => /[a-zA-Zа-яА-Я]/.test(v) && /\d/.test(v), {
    message: 'Пароль должен содержать буквы и хотя бы одну цифру',
  });

export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Укажите имя').max(80),
  login: z
    .string()
    .trim()
    .min(3, 'Укажите e-mail или телефон')
    .max(120)
    .refine(isValidLogin, { message: 'Нужен корректный e-mail или телефон' }),
  role: z.enum(['ADMIN', 'MANAGER']),
  password: newPasswordSchema,
});

export const userActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('deactivate') }),
  z.object({ action: z.literal('activate') }),
  z.object({ action: z.literal('setRole'), role: z.enum(['ADMIN', 'MANAGER']) }),
  z.object({ action: z.literal('resetPassword'), password: newPasswordSchema }),
]);
