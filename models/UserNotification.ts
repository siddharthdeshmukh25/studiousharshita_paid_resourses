import mongoose, { Schema, Model } from 'mongoose';

export interface IUserNotification {
  userId: mongoose.Types.ObjectId;
  /** Order that produced this notification, used so a retried payment never duplicates it. */
  orderId?: string;
  type: 'purchase' | 'invoice' | 'system';
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserNotificationSchema = new Schema<IUserNotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderId: { type: String },
    type: { type: String, enum: ['purchase', 'invoice', 'system'], default: 'system' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

UserNotificationSchema.index({ userId: 1, read: 1, createdAt: -1 });

export default (mongoose.models.UserNotification as Model<IUserNotification>) ||
  mongoose.model<IUserNotification>('UserNotification', UserNotificationSchema);
