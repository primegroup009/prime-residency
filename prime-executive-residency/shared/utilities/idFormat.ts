export type SequentialEntityPrefix = 'PER-CUS' | 'PER-BKG' | 'PER-SEC';

export function formatSequentialCode(
  prefix: SequentialEntityPrefix,
  year: number,
  sequenceNumber: number
): string {
  const padded = String(Math.max(1, Math.floor(sequenceNumber))).padStart(5, '0');
  return `${prefix}-${year}-${padded}`;
}

export function isValidSequentialCode(code: string, prefix?: SequentialEntityPrefix): boolean {
  const expectedPrefix = prefix ?? 'PER-(CUS|BKG|SEC)';
  const regex = new RegExp(`^${expectedPrefix}-\\d{4}-\\d{5}$`);
  return regex.test(code);
}
