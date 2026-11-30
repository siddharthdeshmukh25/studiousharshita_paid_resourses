import mongoose from 'mongoose';
import connectDB from '@/lib/db/mongodb';
import Order from '@/models/Order';
import Resource from '@/models/Resource';
import User from '@/models/User';

/**
 * Invoice helpers. The invoice is always derived from the stored order, so the
 * numbers a customer sees later are exactly what was charged.
 */

export function invoiceNumber(orderId: string, createdAt?: Date | string): string {
  const date = createdAt ? new Date(createdAt) : new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
  return `INV-${stamp}-${String(orderId).slice(-6).toUpperCase()}`;
}

export interface InvoiceData {
  orderId: string;
  invoiceNumber: string;
  status: string;
  createdAt: string;
  amount: number;
  currency: 'INR' | 'USD';
  gateway: string;
  paymentId?: string;
  couponCode?: string;
  couponDiscountPercentage?: number;
  customer: { name: string; email: string };
  resource: { title: string; category?: string; linkUrl?: string };
}

/** Loads one order as invoice data, scoped to its owner (or an admin). */
export async function getInvoice(
  orderId: string,
  viewer: { userId?: string; isAdmin?: boolean }
): Promise<InvoiceData | null> {
  if (!orderId) return null;
  await connectDB();

  // Accept either the Mongo order id or the gateway order reference (what the
  // payment return URL carries).
  const order = mongoose.isValidObjectId(orderId)
    ? await Order.findById(orderId).lean()
    : await Order.findOne({ cashfreeOrderId: orderId }).lean();
  if (!order) return null;
  if (!viewer.isAdmin && String(order.userId) !== String(viewer.userId || '')) return null;

  const [user, resource] = await Promise.all([
    User.findById(order.userId).select('name email').lean() as Promise<{ name?: string; email?: string } | null>,
    Resource.findById(order.resourceId).select('title category linkUrl').lean() as Promise<
      { title?: string; category?: string; linkUrl?: string } | null
    >,
  ]);

  return {
    orderId: String(order._id),
    invoiceNumber: invoiceNumber(String(order._id), order.createdAt),
    status: order.status,
    createdAt: new Date(order.createdAt).toISOString(),
    amount: Number(order.amount) || 0,
    currency: order.currency === 'USD' ? 'USD' : 'INR',
    gateway: order.gateway || 'razorpay',
    paymentId: order.cashfreePaymentId,
    couponCode: order.couponCode,
    couponDiscountPercentage: order.couponDiscountPercentage,
    customer: { name: user?.name || 'Customer', email: user?.email || '' },
    resource: {
      title: resource?.title || 'Digital resource',
      category: resource?.category,
      linkUrl: resource?.linkUrl,
    },
  };
}
