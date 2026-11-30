export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  const candidate = error as { message?: string };
  return candidate?.message ?? 'Ocurrió un error inesperado';
}
