import { ApiError } from '../api/client';
import { Alert, AlertDescription, AlertTitle } from './ui/alert';

export function ErrorAlert({ error }: { error: Error | null }) {
  if (error === null) return null;
  return (
    <Alert variant="destructive">
      <AlertTitle>
        {error instanceof ApiError
          ? `Помилка ${String(error.status)}`
          : 'Помилка'}
      </AlertTitle>
      <AlertDescription>{error.message}</AlertDescription>
    </Alert>
  );
}
