'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeftIcon, Loader2Icon, OctagonXIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from '@repo/web-core/navigation';
import { z } from 'zod';
import { ApiError } from '@repo/web-core/api-client';
import { getErrorMessage, toFieldErrors } from '@repo/web-core/errors';
import {
  ErrorCode,
  type ResendVerificationBody,
  type VerifyEmailBody,
} from '@/api/generated/model';
import { Container, headerOffset } from '@repo/ui/container';
import { Alert, AlertDescription } from '@repo/ui/alert';
import { Button } from '@repo/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@repo/ui/form';
import { OtpInput } from '@repo/ui/otp-input';
import { safeReturnTo } from '@repo/web-core/return-to';
import { signIn, useSession } from '@repo/web-core/session';
import {
  readCodeSent,
  rememberCodeSent,
  resendCooldownSeconds,
} from '@/features/auth/verify-email';
import { resendVerificationEmail, verifyEmail } from '@/api/generated/endpoints/auth/auth';
import { useCountdown } from '@repo/web-core/use-countdown';
import { cn } from '@repo/ui/lib/cn';

const RESEND_COOLDOWN_SECONDS = 60;

const nowMs = () => Date.now();

const verifyEmailSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

type VerifyEmailValues = z.infer<typeof verifyEmailSchema>;

const OTP_FIELD_ERROR_CODES = new Set<string>([
  ErrorCode.AUTHOTP_INVALID,
  ErrorCode.AUTHOTP_ATTEMPTS_EXCEEDED,
]);

function ErrorBanner({ message }: { message: string }) {
  return (
    <Alert variant="error">
      <OctagonXIcon aria-hidden="true" />
      <AlertDescription className="text-error">{message}</AlertDescription>
    </Alert>
  );
}

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { status } = useSession();

  const email = searchParams.get('email');
  const returnTo = searchParams.get('returnTo');

  const lastSentAt = useRef<number>(undefined);
  const { remaining, isRunning, start } = useCountdown();
  const [formError, setFormError] = useState<string | null>(null);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  const verifyMutation = useMutation({
    mutationFn: (body: VerifyEmailBody) => verifyEmail(body),
  });
  const resendMutation = useMutation({
    mutationFn: (body: ResendVerificationBody) => resendVerificationEmail(body),
  });

  const form = useForm<VerifyEmailValues>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: { code: '' },
  });

  // Resume the cooldown when arriving straight from registration.
  useEffect(() => {
    const sentAt = readCodeSent(email);
    const seconds = resendCooldownSeconds(undefined, sentAt, nowMs());
    if (seconds === undefined) return;
    lastSentAt.current = sentAt;
    start(seconds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!email || email.trim() === '') {
    const suffix = returnTo ? `?returnTo=${encodeURIComponent(safeReturnTo(returnTo))}` : '';
    return <Navigate replace to={`/register${suffix}`} />;
  }

  if (status === 'authenticated') {
    return <Navigate replace to={safeReturnTo(returnTo)} />;
  }

  const isBusy = verifyMutation.isPending || resendMutation.isPending;

  const handleResend = async () => {
    setFormError(null);
    setResendNotice(null);
    try {
      await resendMutation.mutateAsync({ email });
      const sentAt = nowMs();
      lastSentAt.current = sentAt;
      rememberCodeSent(email, sentAt);
      start(RESEND_COOLDOWN_SECONDS);
      form.resetField('code');
      setResendNotice(`We sent a new code to ${email}.`);
    } catch (error) {
      if (
        (error instanceof ApiError && error.code === ErrorCode.AUTHOTP_RESEND_TOO_SOON) ||
        (error instanceof ApiError && error.status === 429)
      ) {
        const seconds = resendCooldownSeconds(error, lastSentAt.current, nowMs());
        if (seconds !== undefined) {
          start(seconds);
          setFormError(
            `You can request a new code in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
          );
          return;
        }
      }
      setFormError(getErrorMessage(error));
    }
  };

  const onSubmit = async (values: VerifyEmailValues) => {
    setFormError(null);
    try {
      const response = await verifyMutation.mutateAsync({ email, code: values.code });
      await signIn(response);
      navigate(safeReturnTo(returnTo), { replace: true });
    } catch (error) {
      if (error instanceof ApiError && OTP_FIELD_ERROR_CODES.has(error.code)) {
        form.setError('code', { message: getErrorMessage(error) });
        return;
      }
      const fieldErrors = toFieldErrors(error);
      if (fieldErrors.code) {
        form.setError('code', { message: fieldErrors.code });
        return;
      }
      setFormError(getErrorMessage(error));
    }
  };

  const loginTo = returnTo
    ? `/login?returnTo=${encodeURIComponent(safeReturnTo(returnTo))}`
    : '/login';

  return (
    <Container
      className={cn(
        headerOffset,
        'flex min-h-[calc(100dvh-120px)] items-center justify-center pb-12',
      )}
    >
      <div className="w-full max-w-[490px] rounded-2xl border border-border bg-card p-6 shadow-2xl sm:p-8">
        <div className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              Verify your email
            </h1>
            <p className="text-sm break-words text-muted-foreground">
              We sent a 6-digit code to{' '}
              <strong className="font-semibold text-foreground">{email}</strong>.
            </p>
          </div>

          {formError && <ErrorBanner message={formError} />}
          {resendNotice && (
            <p role="status" className="text-xs text-muted-foreground">
              {resendNotice}
            </p>
          )}

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5">
              <FormField
                control={form.control}
                name="code"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between gap-2">
                      <FormLabel>
                        Verification code <span className="text-required">*</span>
                      </FormLabel>
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto p-0"
                        disabled={isRunning || isBusy}
                        onClick={handleResend}
                      >
                        {resendMutation.isPending
                          ? 'Sending…'
                          : isRunning
                            ? `Resend code (${remaining}s)`
                            : 'Resend code'}
                      </Button>
                    </div>
                    <FormControl>
                      <OtpInput
                        value={field.value}
                        onChange={field.onChange}
                        disabled={verifyMutation.isPending}
                        autoFocus
                        aria-label="Verification code"
                        className="grid w-full grid-cols-6 gap-1.5 sm:flex sm:gap-2 [&>input]:h-11 [&>input]:w-full sm:[&>input]:size-12"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button
                type="submit"
                className="w-full uppercase tracking-[0.7px]"
                disabled={verifyMutation.isPending}
                aria-busy={verifyMutation.isPending || undefined}
              >
                {verifyMutation.isPending && (
                  <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
                )}
                {verifyMutation.isPending ? 'Verifying…' : 'Verify email'}
              </Button>
            </form>
          </Form>
        </div>

        <div className="mt-6 border-t border-border pt-5 text-center">
          <Link
            to={loginTo}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
            Back to sign in
          </Link>
        </div>
      </div>
    </Container>
  );
}
