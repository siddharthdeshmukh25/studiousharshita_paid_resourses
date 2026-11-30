import connectDB from '@/lib/db/mongodb';
import Order from '@/models/Order';
import Resource from '@/models/Resource';
import User from '@/models/User';
import UserNotification from '@/models/UserNotification';
import { sendMail, emailConfigured, getEmailSettings } from '@/lib/mailer';
import { invoiceNumber } from '@/lib/invoice';
import { formatPrice } from '@/lib/format';
import { formatUsd } from '@/lib/currency';

/**
 * Runs once a payment is confirmed: drops an in-app notification for the buyer
 * and emails the invoice + resource link. Every step is best-effort — a mail or
 * notification failure must never undo a paid order.
 */

function appUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXTAUTH_URL ||
    'http://localhost:3000'
  ).replace(/\/$/, '');
}

export async function notifyOrderPaid(orderId?: string): Promise<void> {
  if (!orderId) return;
  try {
    await connectDB();
    const order = await Order.findOne({ cashfreeOrderId: orderId }).lean();
    if (!order) {
      console.log('notifyOrderPaid: order not found for', orderId);
      return;
    }

    const [user, resource] = await Promise.all([
      User.findById(order.userId).select('name email').lean() as Promise<
        { name?: string; email?: string } | null
      >,
      Resource.findById(order.resourceId).select('title linkUrl').lean() as Promise<
        { title?: string; linkUrl?: string } | null
      >,
    ]);
    if (!user?.email) return;

    const isUsd = order.currency === 'USD';
    const amount = isUsd ? formatUsd(order.amount) : formatPrice(Number(order.amount) || 0);
    const resourceTitle = resource?.title || 'your resource';
    const invoiceNo = invoiceNumber(String(order._id), order.createdAt);
    const invoiceUrl = `${appUrl()}/invoice/${String(order._id)}`;

    // In-app notification (deduped per order so a retried verify cannot spam).
    await UserNotification.updateOne(
      { userId: order.userId, orderId: String(order._id) },
      {
        $setOnInsert: {
          userId: order.userId,
          orderId: String(order._id),
          type: 'purchase',
          title: 'Payment successful',
          message: `You bought “${resourceTitle}” for ${amount}. Your download and invoice are ready.`,
          link: '/dashboard',
          read: false,
        },
      },
      { upsert: true }
    );

    const settings = await getEmailSettings();
    if (!emailConfigured(settings)) return;

    const html = `
      <div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1A1A1A">
        <h2 style="margin:0 0 6px">Payment successful</h2>
        <p style="margin:0 0 18px;color:#6B6257">Hi ${user.name || 'there'}, thank you for your purchase.</p>
        <table style="width:100%;border-collapse:collapse;border:1px solid #EDE6DA;border-radius:10px;overflow:hidden">
          <tr style="background:#FAF6EF"><td style="padding:10px 14px;font-size:12px;color:#6B6257">Invoice</td><td style="padding:10px 14px;font-size:12px;text-align:right;font-weight:600">${invoiceNo}</td></tr>
          <tr><td style="padding:10px 14px;font-size:13px">Resource</td><td style="padding:10px 14px;font-size:13px;text-align:right;font-weight:600">${resourceTitle}</td></tr>
          <tr><td style="padding:10px 14px;font-size:13px">Amount paid</td><td style="padding:10px 14px;font-size:13px;text-align:right;font-weight:600">${amount}</td></tr>
          <tr><td style="padding:10px 14px;font-size:13px">Payment method</td><td style="padding:10px 14px;font-size:13px;text-align:right;text-transform:capitalize">${order.gateway || 'online'}</td></tr>
        </table>
        <p style="margin:20px 0">
          <a href="${appUrl()}/dashboard" style="display:inline-block;background:#2F5D50;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:600">Open my dashboard</a>
          <a href="${invoiceUrl}" style="display:inline-block;margin-left:8px;border:1px solid #D9D2C6;color:#1A1A1A;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:600">View invoice</a>
        </p>
        <p style="font-size:12px;color:#8A8072">Your resource is unlocked in your dashboard right away. Need help? Reply to this email or raise a ticket at ${appUrl()}/support.</p>
      </div>`;

    await sendMail({
      to: user.email,
      subject: `${invoiceNo} · Your purchase of ${resourceTitle}`,
      html,
      text: `Payment successful. Invoice ${invoiceNo}. Resource: ${resourceTitle}. Amount: ${amount}. Invoice: ${invoiceUrl}`,
    });
  } catch (error) {
    console.error('Post-payment notification failed:', error);
  }
}
