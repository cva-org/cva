import { Button } from '@repo/ui/button';
import { Link } from '@repo/web-core/navigation';
import type { ReactNode } from 'react';

type ErrorPageProps = {
  code: string;
  title: string;
  description: string;
  children?: ReactNode;
};

export function ErrorPage({ code, title, description, children }: ErrorPageProps) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-16 text-center text-foreground">
      <p className="text-6xl font-extrabold text-primary">{code}</p>
      <h1 className="mt-4 text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      <div className="mt-6">
        {children ?? (
          <Button asChild>
            <Link to="/">Back to overview</Link>
          </Button>
        )}
      </div>
    </main>
  );
}
