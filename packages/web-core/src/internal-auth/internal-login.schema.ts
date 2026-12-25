import { PASSWORD_MAX_BYTES } from '@repo/contracts';
import { z } from 'zod';

const utf8Encoder = new TextEncoder();

export const internalLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email('Enter a valid email address').max(254, 'Email is too long')),
  password: z
    .string()
    .min(1, 'Enter your password')
    .refine(
      (value) => utf8Encoder.encode(value).length <= PASSWORD_MAX_BYTES,
      `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
    ),
  remember: z.boolean(),
});

export type InternalLoginValues = z.infer<typeof internalLoginSchema>;
