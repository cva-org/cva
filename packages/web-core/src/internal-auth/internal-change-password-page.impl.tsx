'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, AlertDescription } from '@repo/ui/alert';
import { Button } from '@repo/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@repo/ui/form';
import { PasswordInput } from '@repo/ui/password-input';
import { useQueryClient } from '@tanstack/react-query';
import { InfoIcon, Loader2Icon, OctagonXIcon, RotateCwIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { ApiError } from '../api-client';
import { getErrorMessage, toFieldErrors } from '../errors';
import { Link } from '../navigation';
import { changePasswordSchema, type ChangePasswordValues } from './internal-change-password.schema';
import {
  passwordOptionsQueryKey,
  useChangePassword,
  usePasswordOptions,
} from './internal-change-password.api';

function ErrorBanner({ message }: { message: string }) {
  return (
    <Alert variant="error">
      <OctagonXIcon aria-hidden="true" />
      <AlertDescription className="text-error">{message}</AlertDescription>
    </Alert>
  );
}

function ChangePasswordForm({ onCancel }: { onCancel: () => void }) {
  const queryClient = useQueryClient();
  const changeMutation = useChangePassword();
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    form.setFocus('currentPassword');
  }, [form]);

  const onSubmit = async (values: ChangePasswordValues) => {
    setFormError(null);
    try {
      await changeMutation.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      form.reset();
      toast.success('Password changed');
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'AUTH.CURRENT_PASSWORD_INVALID') {
          form.setError('currentPassword', { message: getErrorMessage(error) });
          return;
        }
        if (error.code === 'AUTH.PASSWORD_UNCHANGED') {
          form.setError('newPassword', { message: getErrorMessage(error) });
          return;
        }
        if (error.code === 'AUTH.PASSWORD_NOT_SET') {
          setFormError(getErrorMessage(error));
          void queryClient.invalidateQueries({ queryKey: passwordOptionsQueryKey });
          return;
        }
      }

      const fieldErrors = toFieldErrors(error);
      let applied = false;
      for (const field of ['currentPassword', 'newPassword'] as const) {
        if (fieldErrors[field]) {
          form.setError(field, { message: fieldErrors[field] });
          applied = true;
        }
      }
      if (!applied) {
        setFormError(getErrorMessage(error));
      }
    }
  };

  return (
    <>
      {formError && <ErrorBanner message={formError} />}

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5">
          <FormField
            control={form.control}
            name="currentPassword"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Current password <span className="text-required">*</span>
                </FormLabel>
                <FormControl>
                  <PasswordInput
                    autoComplete="current-password"
                    placeholder="Enter your current password"
                    disabled={changeMutation.isPending}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid gap-5 lg:grid-cols-2">
            <FormField
              control={form.control}
              name="newPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    New password <span className="text-required">*</span>
                  </FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      disabled={changeMutation.isPending}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Confirm new password <span className="text-required">*</span>
                  </FormLabel>
                  <FormControl>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="Re-enter your new password"
                      disabled={changeMutation.isPending}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-5">
            <Button
              type="button"
              variant="outline"
              disabled={changeMutation.isPending}
              onClick={onCancel}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={changeMutation.isPending}
              aria-busy={changeMutation.isPending || undefined}
            >
              {changeMutation.isPending && (
                <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
              )}
              {changeMutation.isPending ? 'Updating...' : 'Change password'}
            </Button>
          </div>
        </form>
      </Form>
    </>
  );
}

function SetPasswordViaEmailNotice() {
  const noticeHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    noticeHeadingRef.current?.focus();
  }, []);

  return (
    <div className="space-y-4">
      <h2
        ref={noticeHeadingRef}
        tabIndex={-1}
        className="text-sm font-semibold text-foreground outline-none"
      >
        Set a password via email
      </h2>
      <Alert variant="info">
        <InfoIcon className="text-primary" aria-hidden="true" />
        <AlertDescription>
          This account does not have a password yet. Go to Forgot password to request a verification
          code and set your password. No code will be sent until you confirm on that page.
        </AlertDescription>
      </Alert>
      <div>
        <Button asChild variant="outline">
          <Link to="/forgot-password">Forgot password</Link>
        </Button>
      </div>
    </div>
  );
}

/** Change-password page of the admin and staff webs. Success keeps the user signed in here. */
export function InternalChangePasswordPage() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [requested, setRequested] = useState(false);
  const optionsQuery = usePasswordOptions(requested);

  const action = requested ? optionsQuery.data?.data.action : undefined;
  const isChecking = requested && optionsQuery.isPending;

  const handleCloseForm = () => {
    setRequested(false);
    requestAnimationFrame(() => {
      headingRef.current?.focus();
    });
  };

  return (
    <section
      aria-labelledby="security-password-heading"
      className="max-w-3xl space-y-6 rounded-2xl border border-border bg-panel p-6 sm:p-8"
    >
      <div className="space-y-1">
        <h1
          id="security-password-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-bold text-foreground outline-none"
        >
          Password
        </h1>
        <p className="text-sm text-muted-foreground">
          Update your password regularly. Changing your password signs out your other devices.
        </p>
      </div>

      {action === 'change' ? (
        <ChangePasswordForm onCancel={handleCloseForm} />
      ) : action === 'set_via_email' ? (
        <SetPasswordViaEmailNotice />
      ) : requested && optionsQuery.isError ? (
        <div className="space-y-4">
          <ErrorBanner message={getErrorMessage(optionsQuery.error)} />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={optionsQuery.isFetching}
            aria-busy={optionsQuery.isFetching || undefined}
            onClick={() => void optionsQuery.refetch()}
          >
            {optionsQuery.isFetching ? (
              <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCwIcon className="size-4" aria-hidden="true" />
            )}
            Try again
          </Button>
        </div>
      ) : (
        <div className="flex justify-end border-t border-border pt-5">
          <Button
            type="button"
            disabled={isChecking}
            aria-busy={isChecking || undefined}
            onClick={() => setRequested(true)}
          >
            {isChecking && <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />}
            {isChecking ? 'Checking...' : 'Change password'}
          </Button>
        </div>
      )}
    </section>
  );
}
