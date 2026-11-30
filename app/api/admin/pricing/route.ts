import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import { SiteSettings } from '@/models/SiteSettings';
import { hasAdminSession } from '@/lib/auth/admin';
import { getPricingConfig } from '@/lib/pricing-server';
import { normalizePricing } from '@/lib/currency';

export async function GET(request: NextRequest) {
  if (!(await hasAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const pricing = await getPricingConfig();
  return NextResponse.json({ pricing }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Saves the USD conversion rate, tax % and fees used for international orders. */
export async function PUT(request: NextRequest) {
  if (!(await hasAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const pricing = normalizePricing(body?.pricing ?? body);

    await connectDB();
    await SiteSettings.findOneAndUpdate(
      { key: 'site' },
      { $set: { pricing } },
      { upsert: true }
    );

    return NextResponse.json({ success: true, pricing });
  } catch (error) {
    console.error('Error saving pricing settings:', error);
    return NextResponse.json({ error: 'Failed to save pricing settings' }, { status: 500 });
  }
}
