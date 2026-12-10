import mongoose, { Schema, Model } from 'mongoose';

interface IResource {
  title: string;
  description: string;
  /** Price for Indian visitors, in ₹. */
  price: number;
  /** Price for visitors outside India, in $. Empty falls back to ₹ ÷ rate. */
  priceUsd?: number | null;
  discount?: number;
  images?: string[];
  thumbnailUrl?: string;
  linkType: 'google_drive' | 'notion' | 'docs';
  linkUrl: string;
  category: string;
  /** Optional public preview link (Google Drive / Docs / Notion sample) — shown as a "Free sample" button before purchase. */
  sampleUrl?: string;
  /** Set when this resource is a bundle: the resources bundled inside it. Buying the bundle grants access to every child. */
  bundleResourceIds?: mongoose.Types.ObjectId[];
  /** Drafts are only visible in the admin panel; published resources are public. */
  status?: 'draft' | 'published';
  /** Soft delete: the resource is moved to the recycle bin instead of removed. */
  deletedAt?: Date | null;
  /** Referral commission. Disabled resources give no referral earnings. */
  referralEnabled?: boolean;
  /** Per-resource commission %. Empty means use the site default. */
  referralPercent?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const ResourceSchema = new Schema<IResource>(
  {
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      // Drafts can be saved with only a title.
      required: false,
      default: '',
    },
    price: {
      type: Number,
      required: true,
    },
    priceUsd: {
      type: Number,
      required: false,
      default: null,
      min: 0,
    },
    discount: {
      type: Number,
      required: false,
      default: 0,
    },
    images: {
      type: [String],
      required: false,
      default: [],
      validate: {
        validator: function(v: string[]) {
          return v.length <= 10;
        },
        message: 'Resource can have maximum 10 images',
      },
    },
    thumbnailUrl: {
      type: String,
      required: false,
    },
    linkType: {
      type: String,
      enum: ['google_drive', 'notion', 'docs'],
      required: true,
    },
    linkUrl: {
      type: String,
      required: false,
      default: '',
    },
    category: {
      type: String,
      required: true,
    },
    sampleUrl: {
      type: String,
      required: false,
    },
    bundleResourceIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Resource',
      required: false,
      default: [],
    },
    status: {
      type: String,
      enum: ['draft', 'published'],
      default: 'published',
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    referralEnabled: {
      type: Boolean,
      default: true,
    },
    referralPercent: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Force model recompilation to pick up schema changes
delete (mongoose.models as any).Resource;
delete (mongoose.connection.models as any).Resource;

const Resource: Model<IResource> = mongoose.model<IResource>('Resource', ResourceSchema);

export default Resource;
