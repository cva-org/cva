import { passwordProblem } from '@repo/contracts';
import { z } from 'zod';

/** Same rule and texts as the API, for the forms that set a new password. */
export const passwordSchema = z.string().superRefine((value, ctx) => {
  const message = passwordProblem(value);
  if (message) ctx.addIssue({ code: 'custom', message });
});
