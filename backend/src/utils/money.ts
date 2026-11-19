import { Prisma } from '../generated/prisma';

// Money columns on Transaction are Decimal(10,2). Prisma returns them as
// Decimal objects (which JSON-serialise to strings), so anything that does
// arithmetic on them or sends them to the frontend converts at the edge.
export const toNumber = (value: Prisma.Decimal | number | null | undefined): number =>
  value == null ? 0 : typeof value === 'number' ? value : value.toNumber();

// ─── Currency + minor units (pence/cents) ────────────────────────────────────
// The charge currency is a single config value. Stripe wants integers in the
// currency's smallest unit; the number of decimals comes from the currency
// itself (2 for USD/GBP, 0 for JPY, 3 for KWD), not a hard-coded ×100.

export const paymentCurrency = (): string => (process.env.PAYMENT_CURRENCY || 'USD').trim().toUpperCase();

const minorFactor = (currency: string): number => {
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return 10 ** digits;
};

// Course prices are floats, so a bare `price * 100` can be off by a hair
// (e.g. 19.99 * 100 = 1998.9999999999998). Math.round removes that.
export const toMinorUnits = (amount: Prisma.Decimal | number, currency: string): number =>
  Math.round(toNumber(amount) * minorFactor(currency));

/** How many decimal places the currency allows (2 for USD, GBP, AED; 0 for JPY; 3 for KWD). */
export const currencyDecimals = (currency: string): number =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;

/**
 * A price (or compare-at price) must be a finite number, not negative, with no more decimals
 * than the charge currency allows. Returns the problem as a sentence, or null when it is fine.
 * (Compared in minor units with a tiny tolerance for float noise: 49.99 * 100 is 4999.000000000001.)
 */
export const priceProblem = (value: unknown, label: string, currency: string = paymentCurrency()): string | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return `${label} must be a number.`;
  if (value < 0) return `${label} cannot be negative.`;
  const decimals = currencyDecimals(currency);
  const minor = value * 10 ** decimals;
  if (Math.abs(minor - Math.round(minor)) > 1e-6) {
    return decimals === 0
      ? `${label} must be a whole number (${currency} has no decimal places).`
      : `${label} can have at most ${decimals} decimal place${decimals === 1 ? '' : 's'} (${currency}).`;
  }
  return null;
};

// Exact Decimal from an integer count of minor units, for the Transaction columns.
export const fromMinorUnits = (minor: number, currency: string): Prisma.Decimal =>
  new Prisma.Decimal(minor).div(minorFactor(currency));
