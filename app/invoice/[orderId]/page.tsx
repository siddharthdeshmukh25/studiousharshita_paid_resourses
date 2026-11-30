import { cookies } from 'next/headers';
import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { jwtVerify } from 'jose';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { getInvoice } from '@/lib/invoice';
import { formatPrice } from '@/lib/format';
import { formatUsd } from '@/lib/currency';
import PrintInvoiceButton from './PrintInvoiceButton';

export const dynamic = 'force-dynamic';

async function isAdmin(): Promise<boolean> {
  const token = (await cookies()).get('admin_token')?.value;
  const secret = process.env.ADMIN_JWT_SECRET;
  if (!token || !secret) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return true;
  } catch {
    return false;
  }
}

/** Printable invoice for one paid order — the buyer, or an admin, can open it. */
export default async function InvoicePage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const [session, admin] = await Promise.all([getServerSession(authOptions), isAdmin()]);
  const invoice = await getInvoice(orderId, { userId: session?.user?.id, isAdmin: admin });

  if (!invoice) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-2xl font-bold text-[#1A1A1A]">Invoice not available</h1>
        <p className="text-sm text-[#6B6257]">
          This invoice does not exist, or it belongs to a different account. Sign in with the account that paid and
          open it again.
        </p>
        <Link href="/dashboard" className="mt-2 rounded-lg bg-[#2F5D50] px-4 py-2.5 text-sm font-semibold text-white">
          Go to dashboard
        </Link>
      </main>
    );
  }

  const money = (value: number) => (invoice.currency === 'USD' ? formatUsd(value) : formatPrice(value));
  const paid = invoice.status === 'completed';
  const date = new Date(invoice.createdAt);

  return (
    <main className="min-h-screen bg-[#FAF6EF] px-4 py-10 print:bg-white print:py-0">
      <div className="mx-auto max-w-2xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href="/dashboard" className="text-sm font-medium text-[#2F5D50] hover:underline">
            ← Back to dashboard
          </Link>
          <PrintInvoiceButton />
        </div>

        <article className="overflow-hidden rounded-2xl border border-[#EDE6DA] bg-[#FFFDF8] shadow-sm">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EDE6DA] px-6 py-6">
            <div>
              <p className="font-serif-display text-xl tracking-tight text-[#1A1A1A]">
                studious<span className="italic text-[#2F5D50]">harshita</span>
              </p>
              <p className="mt-1 text-xs text-[#6B6257]">Digital study resources · studiousharshita.com</p>
              <p className="text-xs text-[#6B6257]">support@studiousharshita.com</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8A8072]">Invoice</p>
              <p className="font-mono text-sm font-semibold text-[#1A1A1A]">{invoice.invoiceNumber}</p>
              <p className="mt-1 text-xs text-[#6B6257]">
                {date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
              <span
                className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  paid ? 'bg-[#E4F1EA] text-[#2F5D50]' : 'bg-amber-100 text-amber-700'
                }`}
              >
                {paid ? <CheckCircle2 className="h-3 w-3" /> : <CircleAlert className="h-3 w-3" />}
                {paid ? 'Paid' : invoice.status}
              </span>
            </div>
          </header>

          <section className="grid gap-6 px-6 py-5 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A8072]">Billed to</p>
              <p className="mt-1.5 text-sm font-semibold text-[#1A1A1A]">{invoice.customer.name}</p>
              <p className="text-sm text-[#6B6257]">{invoice.customer.email}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A8072]">Payment</p>
              <p className="mt-1.5 text-sm capitalize text-[#1A1A1A]">{invoice.gateway}</p>
              {invoice.paymentId && (
                <p className="break-all font-mono text-[11px] text-[#6B6257]">{invoice.paymentId}</p>
              )}
              <p className="text-[11px] text-[#6B6257]">Order {invoice.orderId.slice(-12)}</p>
            </div>
          </section>

          <section className="px-6">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-y border-[#EDE6DA] text-left text-[11px] uppercase tracking-[0.12em] text-[#8A8072]">
                  <th className="py-2.5 font-semibold">Item</th>
                  <th className="py-2.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#EDE6DA]">
                  <td className="py-3">
                    <p className="font-semibold text-[#1A1A1A]">{invoice.resource.title}</p>
                    <p className="text-xs text-[#6B6257]">
                      Digital download{invoice.resource.category ? ` · ${invoice.resource.category}` : ''} · lifetime
                      access
                    </p>
                  </td>
                  <td className="py-3 text-right font-semibold text-[#1A1A1A]">{money(invoice.amount)}</td>
                </tr>
              </tbody>
            </table>

            <dl className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-sm">
              {invoice.couponCode && (
                <div className="flex justify-between text-[#6B6257]">
                  <dt>Coupon ({invoice.couponCode})</dt>
                  <dd>−{invoice.couponDiscountPercentage || 0}%</dd>
                </div>
              )}
              <div className="flex justify-between text-[#6B6257]">
                <dt>Tax &amp; fees</dt>
                <dd>Included</dd>
              </div>
              <div className="flex justify-between border-t border-[#EDE6DA] pt-2 text-base font-bold text-[#1A1A1A]">
                <dt>Total paid</dt>
                <dd>{money(invoice.amount)}</dd>
              </div>
            </dl>
          </section>

          <footer className="mt-6 border-t border-[#EDE6DA] bg-[#FAF6EF] px-6 py-4 text-[11px] leading-relaxed text-[#8A8072]">
            This is a computer-generated invoice for a digital product. Payment processed by {invoice.gateway}.
            Refunds follow our refund policy at studiousharshita.com/refund-policy. Questions? support@studiousharshita.com
          </footer>
        </article>
      </div>
    </main>
  );
}
