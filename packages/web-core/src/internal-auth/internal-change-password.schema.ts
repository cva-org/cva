import { passwordSchema } from '../password-schema';
import { z } from 'zod';

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine(
    (data) => data.currentPassword.length === 0 || data.newPassword !== data.currentPassword,
    {
      message: 'New password must be different from your current password',
      path: ['newPassword'],
    },
  )
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
