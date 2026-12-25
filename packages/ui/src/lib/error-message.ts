type ErrorFormatter = (error: unknown) => string;

let formatter: ErrorFormatter = () => 'Something went wrong. Please try again.';

/** The app's API layer registers its error texts here, so this package needs no API code. */
export function setErrorFormatter(next: ErrorFormatter) {
  formatter = next;
}

export function getErrorMessage(error: unknown): string {
  return formatter(error);
}
