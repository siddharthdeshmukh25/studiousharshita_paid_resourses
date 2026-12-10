import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import Resource from '@/models/Resource';
import { hasAdminSession } from '@/lib/auth/admin';
import mongoose from 'mongoose';

// The setting lives on the site settings document. Read and write it through the
// raw collection so a stale cached model in dev can never drop the field.
const settingsCollection = () => mongoose.connection.db!.collection('sitesettings');

async function readAutoDeleteDays(): Promise<number> {
  const doc = await settingsCollection().findOne({ key: 'site' });
  const days = Number(doc?.recycleBin?.autoDeleteDays);
  return Number.isFinite(days) && days > 0 ? days : 0;
}

/** Recycle bin: resources that were deleted and can still be restored. */
export async function GET(request: NextRequest) {
  try {
    const isAdmin = await hasAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
    }

    await connectDB();
    const autoDeleteDays = await readAutoDeleteDays();

    // Auto-delete: remove items older than the saved number of days.
    if (autoDeleteDays > 0) {
      const cutoff = new Date(Date.now() - autoDeleteDays * 24 * 60 * 60 * 1000);
      await Resource.deleteMany({ deletedAt: { $ne: null, $lt: cutoff } });
    }

    const resources = await Resource.find({ deletedAt: { $ne: null } })
      .sort({ deletedAt: -1 })
      .lean();

    return NextResponse.json({ resources, autoDeleteDays });
  } catch (error) {
    console.error('Error fetching deleted resources:', error);
    return NextResponse.json({ error: 'Failed to fetch deleted resources' }, { status: 500 });
  }
}

/** Restore a resource from the recycle bin. */
export async function POST(request: NextRequest) {
  try {
    const isAdmin = await hasAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
    }

    const body = await request.json();
    const id = typeof body.id === 'string' ? body.id : '';
    if (!id) {
      return NextResponse.json({ error: 'Resource id is required.' }, { status: 400 });
    }

    await connectDB();
    const resource = await Resource.findByIdAndUpdate(
      id,
      // Restore as a draft first so nothing goes public by accident.
      { deletedAt: null, status: 'draft' },
      { returnDocument: 'after' }
    );

    if (!resource) {
      return NextResponse.json({ error: 'Resource not found' }, { status: 404 });
    }

    return NextResponse.json({ resource: resource.toJSON() });
  } catch (error) {
    console.error('Error restoring resource:', error);
    return NextResponse.json({ error: 'Failed to restore resource' }, { status: 500 });
  }
}

/** Save the auto-delete setting. 0 means never delete automatically. */
export async function PUT(request: NextRequest) {
  try {
    const isAdmin = await hasAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
    }

    const body = await request.json();
    const days = Number(body.autoDeleteDays);
    if (!Number.isFinite(days) || days < 0 || days > 365) {
      return NextResponse.json({ error: 'Auto delete days must be between 0 and 365.' }, { status: 400 });
    }

    await connectDB();
    await settingsCollection().updateOne(
      { key: 'site' },
      { $set: { 'recycleBin.autoDeleteDays': Math.round(days) } },
      { upsert: true }
    );

    return NextResponse.json({ autoDeleteDays: Math.round(days) });
  } catch (error) {
    console.error('Error saving recycle bin setting:', error);
    return NextResponse.json({ error: 'Failed to save setting' }, { status: 500 });
  }
}

/** Permanently delete one resource (id) or every item (all: true). */
export async function DELETE(request: NextRequest) {
  try {
    const isAdmin = await hasAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized. Admin access required.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    await connectDB();

    if (body?.all === true) {
      const result = await Resource.deleteMany({ deletedAt: { $ne: null } });
      return NextResponse.json({ deleted: result.deletedCount ?? 0 });
    }

    const id = typeof body?.id === 'string' ? body.id : '';
    if (!id) {
      return NextResponse.json({ error: 'Resource id is required.' }, { status: 400 });
    }

    const removed = await Resource.findOneAndDelete({ _id: id, deletedAt: { $ne: null } });
    if (!removed) {
      return NextResponse.json({ error: 'Resource not found in recycle bin.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: 1 });
  } catch (error) {
    console.error('Error deleting resource permanently:', error);
    return NextResponse.json({ error: 'Failed to delete resource' }, { status: 500 });
  }
}
