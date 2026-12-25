import { Button } from '@repo/ui/button';
import { Link } from '@repo/web-core/navigation';
import { ErrorPage } from '@/features/public/error-page';

export default function MovieNotFound() {
  return (
    <ErrorPage
      code="404"
      title="Movie not found"
      description="This movie is not available or has been removed."
    >
      <Button asChild variant="secondary">
        <Link to="/movies">Back to movies</Link>
      </Button>
    </ErrorPage>
  );
}
