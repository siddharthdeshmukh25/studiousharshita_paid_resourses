import connectDB from '@/lib/db/mongodb';
import { SiteSettings } from '@/models/SiteSettings';
import { DEFAULT_PRICING, normalizePricing, type PricingConfig } from '@/lib/currency';

/**
 * Reads the admin's USD pricing settings from the site settings document.
 * Falls back to defaults when the DB is unreachable so a page can still render.
 */
export async function getPricingConfig(): Promise<PricingConfig> {
  try {
    await connectDB();
    const doc = await SiteSettings.findOne({ key: 'site' }).lean();
    return normalizePricing((doc as { pricing?: unknown } | null)?.pricing ?? DEFAULT_PRICING);
  } catch {
    return DEFAULT_PRICING;
  }
}
