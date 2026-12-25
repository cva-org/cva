'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { Role } from '@repo/contracts';
import { Alert } from '@repo/ui/alert';
import { Button } from '@repo/ui/button';
import { Checkbox } from '@repo/ui/checkbox';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@repo/ui/form';
import { Input } from '@repo/ui/input';
import { PasswordInput } from '@repo/ui/password-input';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { apiFetch } from '../api-client';
import { getErrorMessage, toFieldErrors } from '../errors';
import { Link, Navigate, useSearchParams } from '../navigation';
import { safeReturnTo } from '../return-to';
import { signIn, signOut, useSession } from '../session';
import { InternalAuthCard } from './internal-auth-card';
import { internalLoginSchema, type InternalLoginValues } from './internal-login.schema';

const NOT_ALLOWED_MESSAGE = 'This account cannot use this site. You have been signed out.';
const SIGN_OUT_FAILED_MESSAGE =
  'This account cannot use this site, and signing it out failed. Try again.';

type InternalLoginPageProps = {
  /** Name of the web app, shown above the form. */
  appTitle: string;
  /** Other roles, such as customers, are signed out again. */
  allowedRoles: readonly Role[];
  /** Where to go after sign-in when the URL has no `returnTo`. */
  homePath: string;
};

export function InternalLoginPage({ appTitle, allowedRoles, homePath }: InternalLoginPageProps) {
  const [searchParams] = useSearchParams();
  const { status, user } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  // Fixed on arrival, because leaving the page also clears its query.
  const [destination] = useState(() => {
    const returnTo = searchParams.get('returnTo');
    return returnTo ? safeReturnTo(returnTo) : homePath;
  });
  const allowed = !!user && allowedRoles.includes(user.role);
  const rejectedUserId = status === 'authenticated' && user && !allowed ? user.id : null;

  const form = useForm<InternalLoginValues>({
    resolver: zodResolver(internalLoginSchema),
    defaultValues: { email: '', password: '', remember: false },
  });

  // Also covers a session restored from the cookie, not only a fresh sign-in.
  useEffect(() => {
    if (!rejectedUserId) return;
    signOut()
      .then(() => setFormError(NOT_ALLOWED_MESSAGE))
      .catch(() => setFormError(SIGN_OUT_FAILED_MESSAGE));
  }, [rejectedUserId]);

  const mutation = useMutation({
    mutationFn: async (values: InternalLoginValues) => {
      const response = await apiFetch<Parameters<typeof signIn>[0]>('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      await signIn(response);
    },
    onError: (error) => {
      const fields = toFieldErrors(error);
      let applied = false;
      for (const name of ['email', 'password'] as const) {
        if (!fields[name]) continue;
        form.setError(name, { message: fields[name] });
        applied = true;
      }
      if (!applied) setFormError(getErrorMessage(error));
    },
  });

  if (status === 'authenticated' && allowed) {
    return <Navigate replace to={destination} />;
  }

  const pending = mutation.isPending;

  return (
    <InternalAuthCard appTitle={appTitle}>
      <div className="grid gap-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight">Sign in</h1>
          <p className="text-sm text-muted-foreground">Use your employee account.</p>
        </div>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit((values) => {
              setFormError(null);
              mutation.mutate(values);
            })}
            className="grid gap-4"
            noValidate
          >
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      autoComplete="email"
                      aria-required="true"
                      disabled={pending}
                      className="h-11"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Password</FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="current-password"
                      aria-required="true"
                      disabled={pending}
                      className="h-11"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex items-center justify-between pt-1 pb-2">
              <FormField
                control={form.control}
                name="remember"
                render={({ field }) => (
                  <FormItem className="flex items-center gap-2">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={pending}
                        aria-label="Remember me"
                      />
                    </FormControl>
                    <FormLabel className="font-medium text-muted-foreground">Remember me</FormLabel>
                  </FormItem>
                )}
              />
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Forgot password?
              </Link>
            </div>
            <Button
              type="submit"
              disabled={pending}
              className="h-11 w-full font-display text-sm tracking-[0.7px] text-primary-foreground uppercase"
            >
              {pending ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </Form>
        {formError && <Alert variant="error">{formError}</Alert>}
      </div>
    </InternalAuthCard>
  );
}
