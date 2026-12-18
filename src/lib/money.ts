/**
 * Money helpers. USD is the source of truth and is always held as integer cents.
 * Floats are never used for stored amounts (Rule 4).
 */
export type Cents = number;

export function assertCents(value: number): asserts value is Cents {
  if (!Number.isSafeInteger(value)) throw new RangeError(`Money must be an integer number of cents, got ${value}`);
}

/** 120000 -> "$1,200 USD"; 5050 -> "$50.50 USD" */
export function formatUsd(cents: Cents): string {
  assertCents(cents);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const whole = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}$${whole}${rem ? '.' + rem.toString().padStart(2, '0') : ''} USD`;
}

/** Parse a decimal dollar string ("50", "50.5", "1,000.25") to cents without floating point. */
export function parseUsdToCents(input: string): Cents {
  const m = /^\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*$/.exec(input);
  if (!m) throw new RangeError(`Invalid USD amount: "${input}"`);
  const dollars = Number((m[1] ?? '0').replace(/,/g, ''));
  const cents = Number((m[2] ?? '').padEnd(2, '0') || '0');
  const total = dollars * 100 + cents;
  assertCents(total);
  return total;
}

/** Commission split in integer cents. Platform takes floor-rounded-up share so the two always sum to the total. */
export function splitCommission(totalCents: Cents, commissionBps: number): { freelancer: Cents; platform: Cents } {
  assertCents(totalCents);
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000) throw new RangeError('commissionBps must be 0..10000');
  const platform = Math.round((totalCents * commissionBps) / 10000);
  return { freelancer: totalCents - platform, platform };
}
