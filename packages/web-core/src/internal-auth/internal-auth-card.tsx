import type { ReactNode } from 'react';

type InternalAuthCardProps = {
  /** Name of the web app, e.g. "Staff workspace". */
  appTitle: string;
  children: ReactNode;
};

/** Centered card shared by the internal sign-in and password pages. */
export function InternalAuthCard({ appTitle, children }: InternalAuthCardProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 py-12 text-foreground">
      <p className="text-sm font-bold tracking-[0.7px] text-muted-foreground uppercase">
        {appTitle}
      </p>
      <div className="w-full max-w-[490px] rounded-2xl border border-border bg-card p-6 shadow-2xl sm:p-8">
        {children}
      </div>
    </main>
  );
}
