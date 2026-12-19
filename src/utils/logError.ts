export const logError = (message: string, error: unknown) => {
  console.error(
    JSON.stringify({
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      level: 'error',
      message,
    }),
  );
};
