import mongoose, { Schema, type Model, type InferSchemaType } from 'mongoose';

const SiteSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'site' },
    theme: {
      preset: { type: String, enum: ['blue', 'green', 'custom'], default: 'blue' },
      customColor: { type: String, default: null },
    },
    referral: {
      enabled: { type: Boolean, default: true },
      defaultPercent: { type: Number, min: 0, max: 100, default: 10 },
    },
    // Recycle bin. autoDeleteDays 0 means items stay until deleted by hand.
    recycleBin: {
      autoDeleteDays: { type: Number, min: 0, max: 365, default: 0 },
    },
    // International (USD) pricing. India pays in ₹; every other country pays in
    // $ with this rate, tax and fee applied automatically.
    pricing: {
      usdRate: { type: Number, min: 1, max: 10000, default: 88 },
      taxPercent: { type: Number, min: 0, max: 100, default: 0 },
      feePercent: { type: Number, min: 0, max: 100, default: 0 },
      feeFixedUsd: { type: Number, min: 0, max: 1000, default: 0 },
    },
  },
  { timestamps: true, collection: 'sitesettings' }
);

export type SiteSettingsDoc = InferSchemaType<typeof SiteSettingsSchema>;

export const SiteSettings: Model<SiteSettingsDoc> =
  (mongoose.models.SiteSettings as Model<SiteSettingsDoc>) ||
  mongoose.model<SiteSettingsDoc>('SiteSettings', SiteSettingsSchema);
