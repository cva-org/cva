import { Button } from '@repo/ui/button';
import { Link } from '@repo/web-core/navigation';
import { ErrorPage } from '@/features/public/error-page';

export default function CinemaNotFound() {
  return (
    <ErrorPage
      code="404"
      title="Cinema not found"
      description="This cinema is not available or could not be found."
    >
      <Button asChild variant="secondary">
        <Link to="/cinemas">Back to cinemas</Link>
      </Button>
    </ErrorPage>
  );
}
