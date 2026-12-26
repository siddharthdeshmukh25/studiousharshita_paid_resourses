import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import PaymentSettings from '@/models/PaymentSettings';
import { getClientIP, getCountryFromIP } from '@/lib/geoLocation';
import { getPricingConfig } from '@/lib/pricing-server';
import type { CurrencyCode } from '@/lib/currency';

// The visitor's country (and therefore the currency) changes per request.
export const dynamic = 'force-dynamic';

/**
 * Public pricing endpoint.
 *
 * Returns the currency this visitor should see and the admin's USD settings
 * (rate, tax %, fees). India → INR, everywhere else → USD. `?currency=USD` is a
 * manual override so the admin can preview the international layout locally.
 */
export async function GET(request: NextRequest) {
  let country: string | null = null;
  try {
    const ip = getClientIP(request);
    if (ip) country = await getCountryFromIP(ip);
  } catch {
    /* Unknown location — fall back to INR. */
  }

  const override = (request.nextUrl.searchParams.get('currency') || '').toUpperCase();
  let currency: CurrencyCode = country && country !== 'IN' ? 'USD' : 'INR';
  if (override === 'USD' || override === 'INR') currency = override;

  const pricing = await getPricingConfig();

  // Which gateway the ₹ button will open, so the pay button can show the right
  // brand (Razorpay / Cashfree / PayU). International visitors always use PayPal.
  let gateway = 'razorpay';
  let internationalEnabled = false;
  try {
    await connectDB();
    const settings = await PaymentSettings.findOne().select('gateway paypal.internationalEnabled').lean();
    if (settings?.gateway) gateway = settings.gateway;
    internationalEnabled = settings?.paypal?.internationalEnabled === true;
  } catch {
    /* keep the defaults */
  }

  return NextResponse.json(
    { currency, country, pricing, gateway: currency === 'USD' ? 'paypal' : gateway, internationalEnabled },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
