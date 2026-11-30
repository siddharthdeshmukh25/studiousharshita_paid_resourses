import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import EmailSettings from '@/models/EmailSettings';
import { hasAdminSession } from '@/lib/auth/admin';

/** SMTP settings for transactional email (invoice + purchase receipts). */
export async function GET(request: NextRequest) {
  if (!(await hasAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await connectDB();
    const settings = await EmailSettings.findOne().lean();
    return NextResponse.json({
      settings: {
        enabled: Boolean(settings?.enabled),
        host: settings?.host || 'smtp.gmail.com',
        port: settings?.port || 465,
        secure: settings?.secure ?? true,
        user: settings?.user || '',
        fromName: settings?.fromName || 'Studious Harshita',
        fromEmail: settings?.fromEmail || '',
        hasPassword: Boolean(settings?.pass),
      },
    });
  } catch (error) {
    console.error('Fetch email settings error:', error);
    return NextResponse.json({ error: 'Failed to load email settings.' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  if (!(await hasAdminSession(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      enabled?: boolean;
      host?: string;
      port?: number;
      secure?: boolean;
      user?: string;
      pass?: string;
      fromName?: string;
      fromEmail?: string;
    };

    await connectDB();
    const existing = await EmailSettings.findOne();

    const update = {
      enabled: Boolean(body.enabled),
      host: (body.host || 'smtp.gmail.com').trim(),
      port: Math.min(65535, Math.max(1, Number(body.port) || 465)),
      secure: body.secure ?? true,
      user: (body.user || '').trim(),
      fromName: (body.fromName || 'Studious Harshita').trim(),
      fromEmail: (body.fromEmail || '').trim(),
      updatedAt: new Date(),
      ...(body.pass ? { pass: body.pass } : {}),
    };

    if (existing) {
      Object.assign(existing, update);
      await existing.save();
    } else {
      await EmailSettings.create({ ...update, pass: body.pass || '' });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Update email settings error:', error);
    return NextResponse.json({ error: 'Failed to save email settings.' }, { status: 500 });
  }
}
