/**
 * Lets callers that overlap share one run of an async function. As soon as the
 * run settles, the next call starts a new one, so nothing is cached and a
 * failure does not stick.
 */
export function shareInFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;

  return () => {
    pending ??= run().finally(() => {
      pending = undefined;
    });
    return pending;
  };
}
