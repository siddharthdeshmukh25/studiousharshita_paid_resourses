import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import connectDB from '@/lib/db/mongodb';
import UserNotification from '@/models/UserNotification';

/** The signed-in customer's own website notifications. */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId || !mongoose.isValidObjectId(userId)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await connectDB();
    const limit = Math.min(Number(request.nextUrl.searchParams.get('limit')) || 10, 50);
    const [notifications, unreadCount] = await Promise.all([
      UserNotification.find({ userId }).sort({ createdAt: -1 }).limit(limit).lean(),
      UserNotification.countDocuments({ userId, read: false }),
    ]);
    return NextResponse.json({ notifications, unreadCount }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('User notifications error:', error);
    return NextResponse.json({ error: 'Failed to load notifications.' }, { status: 500 });
  }
}

/** Marks one notification (id) or all of them as read. */
export async function PATCH(request: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId || !mongoose.isValidObjectId(userId)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { id?: string; all?: boolean };
    await connectDB();

    if (body.all) {
      await UserNotification.updateMany({ userId, read: false }, { read: true });
    } else if (body.id && mongoose.isValidObjectId(body.id)) {
      await UserNotification.updateOne({ _id: body.id, userId }, { read: true });
    } else {
      return NextResponse.json({ error: 'Notification id is required.' }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('User notification update error:', error);
    return NextResponse.json({ error: 'Failed to update notification.' }, { status: 500 });
  }
}
