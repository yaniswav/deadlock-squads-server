interface AttemptWindow {
  attempts: number;
  resetAt: number;
}

const MAX_TRACKED_KEYS = 10_000;

/** Counts attempts per key in fixed windows; a key is blocked when `cost` more attempts would pass `maxAttempts`. */
export const createAttemptLimiter = (maxAttempts: number, windowMs: number) => {
  const windows = new Map<string, AttemptWindow>();

  const pruneExpired = (now: number) => {
    for (const [key, window] of windows) {
      if (window.resetAt <= now) windows.delete(key);
    }
  };

  return {
    isBlocked: (keys: readonly string[], now: number, cost = 1): boolean =>
      keys.some((key) => {
        const window = windows.get(key);
        return (
          window !== undefined &&
          window.resetAt > now &&
          window.attempts + cost > maxAttempts
        );
      }),
    record: (keys: readonly string[], now: number, attempts = 1): void => {
      for (const key of keys) {
        const window = windows.get(key);
        if (window && window.resetAt > now) {
          window.attempts += attempts;
        } else {
          windows.set(key, { attempts, resetAt: now + windowMs });
        }
      }
      if (windows.size > MAX_TRACKED_KEYS) pruneExpired(now);
    },
  };
};
