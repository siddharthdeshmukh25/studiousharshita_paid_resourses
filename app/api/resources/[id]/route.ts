import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/mongodb';
import Resource from '@/models/Resource';
import { hasAdminSession } from '@/lib/auth/admin';
import mongoose from 'mongoose';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();

    const { id } = await params;
    const resource = await Resource.findById(id);

    if (!resource) {
      return NextResponse.json(
        { error: 'Resource not found' },
        { status: 404 }
      );
    }

    // Drafts are returned only when the admin panel asks for them explicitly
    // (scope=admin), never on public pages that share the admin cookie.
    const isAdminViewer = request.nextUrl.searchParams.get('scope') === 'admin' && (await hasAdminSession(request));
    // Drafts and resources in the recycle bin are private to the admin panel.
    if (!isAdminViewer && (resource.status === 'draft' || resource.deletedAt)) {
      return NextResponse.json(
        { error: 'Resource not found' },
        { status: 404 }
      );
    }

    // Never expose the delivery link to the public — access is granted through
    // the authenticated download / open-drive endpoints. Admins keep it so the
    // admin panel can render the link when editing.
    const resourceObj: any = resource.toJSON();
    if (!isAdminViewer) {
      delete resourceObj.linkUrl;
      delete resourceObj.linkType;
    }
    return NextResponse.json({ resource: resourceObj });
  } catch (error) {
    console.error('Error fetching resource:', error);
    return NextResponse.json(
      { error: 'Failed to fetch resource' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Only logged-in admins may update resources.
    const isAdmin = await hasAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized. Admin access required to update resources.' },
        { status: 401 }
      );
    }

    await connectDB();

    const { id } = await params;
    const body = await request.json();

    // Drafts only need a title; published resources keep the full validation.
    const status: 'draft' | 'published' = body.status === 'draft' ? 'draft' : 'published';
    const isDraft = status === 'draft';

    if (isDraft) {
      if (!body.title || !String(body.title).trim()) {
        return NextResponse.json(
          { error: 'A title is needed to save a draft.' },
          { status: 400 }
        );
      }
    } else if (!body.images || !Array.isArray(body.images) || body.images.length === 0) {
      return NextResponse.json({ error: 'Please add at least one image.' }, { status: 400 });
    }

    // Bundles: optional child list. A non-bundle still needs its delivery link.
    const rawBundleIds: unknown[] = Array.isArray(body.bundleResourceIds) ? body.bundleResourceIds : [];
    const bundleIds: string[] = Array.from(
      new Set(
        rawBundleIds.filter(
          (rid): rid is string =>
            typeof rid === 'string' && rid !== id && mongoose.Types.ObjectId.isValid(rid)
        )
      )
    );
    const linkUrl = typeof body.linkUrl === 'string' ? body.linkUrl : '';
    if (!isDraft && !linkUrl && bundleIds.length === 0) {
      return NextResponse.json(
        { error: 'A delivery link is required (or add bundle contents to keep it a combo pack).' },
        { status: 400 }
      );
    }

    // Google Drive connect is under maintenance: do not block resource updates
    // on Drive credentials. Any Drive / Docs link can be saved as before.

    const safeImages = Array.isArray(body.images)
      ? body.images.filter((url: unknown) => typeof url === 'string' && url.trim())
      : [];

    const resource = await Resource.findByIdAndUpdate(
      id,
      {
        title: String(body.title).trim(),
        description: body.description || '',
        price: Number(body.price) || 0,
        priceUsd: Number.isFinite(Number(body.priceUsd)) && Number(body.priceUsd) > 0 ? Number(body.priceUsd) : null,
        discount: body.discount || 0,
        images: safeImages,
        // Keep the first image as the canonical thumbnail so share previews
        // (og:image) keep working if the admin reorders the gallery.
        thumbnailUrl: safeImages[0],
        linkType: body.linkType || 'notion',
        linkUrl: linkUrl || '',
        category: body.category || 'Uncategorized',
        sampleUrl: typeof body.sampleUrl === 'string' && body.sampleUrl.trim() ? body.sampleUrl.trim() : undefined,
        bundleResourceIds: bundleIds,
        status,
      },
      { returnDocument: 'after' }
    );

    if (!resource) {
      return NextResponse.json(
        { error: 'Resource not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ resource: resource.toJSON() });
  } catch (error) {
    console.error('Error updating resource:', error);
    return NextResponse.json(
      { error: 'Failed to update resource' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Only logged-in admins may delete resources.
    const isAdmin = await hasAdminSession(request);
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized. Admin access required to delete resources.' },
        { status: 401 }
      );
    }

    await connectDB();

    const { id } = await params;
    // Soft delete: the resource goes to the recycle bin and can be restored.
    const resource = await Resource.findByIdAndUpdate(
      id,
      { deletedAt: new Date(), status: 'draft' },
      { returnDocument: 'after' }
    );

    if (!resource) {
      return NextResponse.json(
        { error: 'Resource not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ message: 'Resource deleted successfully' });
  } catch (error) {
    console.error('Error deleting resource:', error);
    return NextResponse.json(
      { error: 'Failed to delete resource' },
      { status: 500 }
    );
  }
}
