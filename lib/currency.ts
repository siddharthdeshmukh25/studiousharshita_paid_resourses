/**
 * Currency and international pricing helpers.
 *
 * Indian visitors pay in ₹ (the amount stored on the resource as `price`);
 * visitors outside India pay in $ (the amount stored as `priceUsd`). The admin
 * sets the ₹→$ rate, the tax % and the payment/service fee in Settings, and
 * those charges are added on top of the USD price automatically.
 *
 * Pure functions only — safe to import from both client components and the
 * server (the DB lookup lives in lib/pricing-server.ts).
 */

export type CurrencyCode = 'INR' | 'USD';

export interface PricingConfig {
  /** How many Indian rupees one US dollar is worth (e.g. 88). */
  usdRate: number;
  /** Tax added on top of the USD price, in percent. */
  taxPercent: number;
  /** Payment / service fee, in percent of the USD price. */
  feePercent: number;
  /** Flat service fee in USD added to every international order. */
  feeFixedUsd: number;
}

export const DEFAULT_PRICING: PricingConfig = {
  usdRate: 88,
  taxPercent: 0,
  feePercent: 0,
  feeFixedUsd: 0,
};

export interface UsdTotal {
  /** Price after item discount and coupon, in USD. */
  subtotal: number;
  tax: number;
  fee: number;
  total: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const usdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Formats a dollar amount as "$12.50". */
export function formatUsd(value: number | string | null | undefined): string {
  const amount = typeof value === 'string' ? Number(value) : value;
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return usdFormatter.format(0);
  }
  return usdFormatter.format(amount);
}

/** Coerces untrusted input (admin form / stored doc) into a valid config. */
export function normalizePricing(raw: unknown): PricingConfig {
  const input = (raw ?? {}) as Record<string, unknown>;
  const num = (key: keyof PricingConfig, fallback: number, min: number, max: number) => {
    const value = Number(input[key]);
    if (!Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, value));
  };
  return {
    usdRate: num('usdRate', DEFAULT_PRICING.usdRate, 1, 10000),
    taxPercent: num('taxPercent', DEFAULT_PRICING.taxPercent, 0, 100),
    feePercent: num('feePercent', DEFAULT_PRICING.feePercent, 0, 100),
    feeFixedUsd: num('feeFixedUsd', DEFAULT_PRICING.feeFixedUsd, 0, 1000),
  };
}

/** Converts a rupee price to dollars using the admin's rate. */
export function inrToUsd(inr: number, config: PricingConfig = DEFAULT_PRICING): number {
  const rate = Number(config.usdRate) > 0 ? Number(config.usdRate) : DEFAULT_PRICING.usdRate;
  const amount = Number(inr);
  if (!Number.isFinite(amount)) return 0;
  return round2(amount / rate);
}

/** Dollar price for a resource: the admin's USD price, or the ₹ price converted. */
export function resourceUsdPrice(
  priceInr: number | null | undefined,
  priceUsd: number | null | undefined,
  config: PricingConfig = DEFAULT_PRICING
): number {
  const usd = Number(priceUsd);
  if (Number.isFinite(usd) && usd > 0) return round2(usd);
  return inrToUsd(Number(priceInr) || 0, config);
}

/** Applies the configured tax and fees on top of a USD subtotal. */
export function usdTotal(subtotalUsd: number, config: PricingConfig = DEFAULT_PRICING): UsdTotal {
  const subtotal = round2(Math.max(0, Number.isFinite(subtotalUsd) ? subtotalUsd : 0));
  const tax = round2((subtotal * config.taxPercent) / 100);
  const fee = round2((subtotal * config.feePercent) / 100 + config.feeFixedUsd);
  return { subtotal, tax, fee, total: round2(subtotal + tax + fee) };
}
