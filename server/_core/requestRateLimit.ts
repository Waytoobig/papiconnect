export function createSuccessfulRequestLimiter(maxSubmissions: number, windowMs: number) {
  const submissionsByKey = new Map<string, number[]>();

  function getRecentSubmissions(key: string, now: number): number[] {
    const recent = (submissionsByKey.get(key) ?? []).filter(time => now - time < windowMs);
    submissionsByKey.set(key, recent);
    return recent;
  }

  return {
    isLimited(key: string, now: number): boolean {
      return getRecentSubmissions(key, now).length >= maxSubmissions;
    },
    recordSuccess(key: string, now: number): void {
      submissionsByKey.set(key, [...getRecentSubmissions(key, now), now]);
    },
  };
}
