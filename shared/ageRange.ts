export function isValidDesiredAgeRange(minAge: number, maxAge: number): boolean {
  return minAge <= maxAge;
}

export function formatDesiredAgeRange(minAge: number | null, maxAge: number | null): string {
  if (minAge === null || maxAge === null) return "Age preference not provided";
  if (minAge === maxAge) return `Looking for age ${minAge}`;
  return `Looking for ages ${minAge}–${maxAge}`;
}
