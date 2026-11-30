import mongoose, { Schema, Model } from 'mongoose';

export interface IEmailSettings {
  enabled: boolean;
  /** SMTP host, e.g. smtp.gmail.com */
  host: string;
  port: number;
  /** true for port 465 (implicit TLS) */
  secure: boolean;
  /** SMTP login / app id (usually the Gmail address) */
  user: string;
  /** SMTP app password */
  pass: string;
  fromName: string;
  fromEmail: string;
  updatedAt: Date;
}

const EmailSettingsSchema = new Schema<IEmailSettings>(
  {
    enabled: { type: Boolean, default: false },
    host: { type: String, default: 'smtp.gmail.com' },
    port: { type: Number, default: 465, min: 1, max: 65535 },
    secure: { type: Boolean, default: true },
    user: { type: String, default: '' },
    pass: { type: String, default: '' },
    fromName: { type: String, default: 'Studious Harshita' },
    fromEmail: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export default (mongoose.models.EmailSettings as Model<IEmailSettings>) ||
  mongoose.model<IEmailSettings>('EmailSettings', EmailSettingsSchema);
