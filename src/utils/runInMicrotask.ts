// `queueMicrotask`, which Chrome before 71 lacks
export function runInMicrotask(callback: () => void): void {
  Promise.resolve()
    .then(callback)
    .catch((error: unknown) => {
      // Reported as an uncaught error rather than an unhandled rejection
      setTimeout(() => {
        throw error;
      });
    });
}
