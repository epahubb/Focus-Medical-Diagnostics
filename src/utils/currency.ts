/**
 * Facility currency helpers.
 *
 * Every facility-facing amount must render through these helpers so the
 * currency selected by the facility administrator in Facility Settings is
 * used consistently across all portals and printed documents.
 */

export const SUPPORTED_CURRENCIES: Array<{ code: string; label: string; symbol: string }> = [
  { code: 'GHS', label: 'Ghana Cedi', symbol: 'GH₵' },
  { code: 'NGN', label: 'Nigerian Naira', symbol: '₦' },
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'GBP', label: 'British Pound', symbol: '£' },
  { code: 'ZAR', label: 'South African Rand', symbol: 'R' },
  { code: 'KES', label: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'XOF', label: 'West African CFA Franc', symbol: 'CFA' },
  { code: 'CAD', label: 'Canadian Dollar', symbol: 'C$' },
  { code: 'AUD', label: 'Australian Dollar', symbol: 'A$' }
];

const CURRENCY_SYMBOLS: Record<string, string> = Object.fromEntries(
  SUPPORTED_CURRENCIES.map((entry) => [entry.code, entry.symbol])
);

export function normalizeCurrency(currency?: string | null): string {
  const code = (currency || 'GHS').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : 'GHS';
}

export function currencySymbol(currency?: string | null): string {
  const code = normalizeCurrency(currency);
  return CURRENCY_SYMBOLS[code] || code;
}

export function currencyLabel(currency?: string | null): string {
  return normalizeCurrency(currency);
}

export interface CurrencyFormatOptions {
  /** Minimum fraction digits. Defaults to 2. */
  minimumFractionDigits?: number;
  /** Maximum fraction digits. Defaults to 2. */
  maximumFractionDigits?: number;
  /** Use the currency symbol instead of the ISO code. */
  symbol?: boolean;
}

/**
 * Formats an amount as "<CODE> 1,234.00" by default, for example
 * "GHS 1,234.00", "USD 99.50" or "NGN 20,000.00".
 */
export function formatCurrency(
  amount: number | string | null | undefined,
  currency?: string | null,
  options: CurrencyFormatOptions = {}
): string {
  const value = typeof amount === 'number' ? amount : Number(amount);
  const safeValue = Number.isFinite(value) ? value : 0;
  const minimumFractionDigits = options.minimumFractionDigits ?? 2;
  const maximumFractionDigits = options.maximumFractionDigits ?? Math.max(minimumFractionDigits, 2);
  const formatted = safeValue.toLocaleString('en-US', {
    minimumFractionDigits,
    maximumFractionDigits
  });
  const prefix = options.symbol ? currencySymbol(currency) : currencyLabel(currency);
  return `${prefix} ${formatted}`;
}

/** Compact variant for chart labels and KPI tiles, e.g. "GHS 12.4k". */
export function formatCompactCurrency(
  amount: number | null | undefined,
  currency?: string | null
): string {
  const value = Number(amount);
  const safeValue = Number.isFinite(value) ? value : 0;
  if (Math.abs(safeValue) >= 1_000_000) {
    return `${currencyLabel(currency)} ${(safeValue / 1_000_000).toFixed(1)}m`;
  }
  if (Math.abs(safeValue) >= 1_000) {
    return `${currencyLabel(currency)} ${(safeValue / 1_000).toFixed(1)}k`;
  }
  return formatCurrency(safeValue, currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}
