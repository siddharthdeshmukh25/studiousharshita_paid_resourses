'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import CheckoutSkeleton from '@/components/ui/CheckoutSkeleton';
import { formatPrice } from '@/lib/format';
import { formatUsd, round2 } from '@/lib/currency';
import { useCurrency } from '@/contexts/CurrencyContext';
import { SITE_NAME } from '@/lib/site';
import {
  Lock,
  Shield,
  Zap,
  RefreshCw,
  LifeBuoy,
  Loader2,
  IndianRupee,
  Globe,
  Tag,
  BadgeCheck,
  Store,
  Ticket,
  X,
} from 'lucide-react';
import { useToast } from '@/components/ui/Toast';

interface Resource {
  _id: string;
  title: string;
  description: string;
  price: number;
  priceUsd?: number | null;
  discount?: number;
  thumbnailUrl?: string;
  category: string;
}

declare global {
  interface Window {
    Cashfree?: (config: { mode: 'sandbox' | 'production' }) => {
      checkout: (options: { paymentSessionId: string; redirectTarget: '_self' }) => Promise<unknown>;
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Razorpay?: any;
  }
}

interface PublicCoupon {
  code: string;
  title: string;
  description?: string;
  discountType: 'percentage' | 'fixed';
  discountPercentage?: number;
  discountAmount?: number;
  expiresAt: string | null;
}

function CheckoutPageContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session, status } = useSession();

  const [resource, setResource] = useState<Resource | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [couponCode, setCouponCode] = useState('');
  const [couponDiscount, setCouponDiscount] = useState<number | null>(null);
  const [couponMessage, setCouponMessage] = useState<string | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);

  // Zomato-style coupon sheet
  const [showCoupons, setShowCoupons] = useState(false);
  const [publicCoupons, setPublicCoupons] = useState<PublicCoupon[]>([]);
  const [couponsLoading, setCouponsLoading] = useState(false);
  const { toast } = useToast();
  // ₹ inside India, $ (with tax + fees) everywhere else.
  const { isInternational, config, usdPrice, total } = useCurrency();

  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const resourceAmount =
    resource && resource.discount && resource.discount > 0
      ? Number((resource.price * (1 - resource.discount / 100)).toFixed(2))
      : resource?.price ?? 0;
  const finalAmount = couponDiscount
    ? Number((resourceAmount * (1 - couponDiscount / 100)).toFixed(2))
    : resourceAmount;
  const originalAmount = resource?.price ?? 0;

  // USD figures mirror the checkout API exactly (item discount → coupon → tax
  // → service fee), so the total shown here is the total charged by PayPal.
  const baseUsd = resource ? usdPrice(resource.price, resource.priceUsd) : 0;
  const discountedUsd = resource?.discount && resource.discount > 0
    ? round2(baseUsd * (1 - resource.discount / 100))
    : baseUsd;
  const finalUsd = couponDiscount ? round2(discountedUsd * (1 - couponDiscount / 100)) : discountedUsd;
  const usdBreakdown = total(finalUsd);

  useEffect(() => {
    const fetchResource = async () => {
      try {
        const response = await fetch(`/api/resources/${params.id}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to load resource');
        setResource(data.resource);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load resource');
      } finally {
        setLoading(false);
      }
    };
    if (params.id) fetchResource();
  }, [params.id]);

  const validateCoupon = async (code?: string) => {
    const effectiveCode = (code ?? couponCode).trim().toUpperCase();
    if (!effectiveCode || !resource) return;
    setCouponLoading(true);
    setCouponMessage(null);
    try {
      const response = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: effectiveCode, purchaseAmount: resourceAmount }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not apply coupon.');

      const finalPrice = Number((resourceAmount * (1 - data.coupon.discountPercentage / 100)).toFixed(2));
      if (finalPrice < 1) {
        throw new Error('This coupon would make the price below ₹1. Please use a smaller discount.');
      }

      setCouponCode(data.coupon.code);
      setCouponDiscount(data.coupon.discountPercentage);
      setCouponMessage(`${data.coupon.discountPercentage}% off applied — ${data.coupon.title}`);
      setShowCoupons(false);
      toast('success', `Applied ${data.coupon.code} — ${data.coupon.discountPercentage}% off ✓`);
    } catch (err) {
      setCouponDiscount(null);
      const message = err instanceof Error ? err.message : 'Could not apply coupon.';
      setCouponMessage(message);
      toast('error', message);
    } finally {
      setCouponLoading(false);
    }
  };

  // Fetch the public coupon list the first time the sheet is opened.
  const loadPublicCoupons = () => {
    if (couponsLoading || publicCoupons.length > 0) return;
    setCouponsLoading(true);
    fetch('/api/coupons/active')
      .then((res) => res.json() as Promise<{ coupons: PublicCoupon[] }>)
      .then((data) => setPublicCoupons(data.coupons || []))
      .catch(() => setPublicCoupons([]))
      .finally(() => setCouponsLoading(false));
  };

  // Auto-apply a coupon passed from the resource page (?coupon=CODE)
  useEffect(() => {
    const fromQuery = searchParams.get('coupon');
    if (fromQuery && resource && couponDiscount === null && couponMessage === null) {
      const timer = setTimeout(() => {
        setCouponCode(fromQuery);
        validateCoupon(fromQuery);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [searchParams, resource]);

  const handleCheckout = async () => {
    if (!session) {
      await signIn('google', { callbackUrl: `/checkout/${params.id}` });
      return;
    }

    const sessionExpiry = session.expires;
    if (sessionExpiry && new Date(sessionExpiry) < new Date()) {
      await signOut({ callbackUrl: '/' });
      return;
    }

    setCheckoutLoading(true);
    setPaymentError(null);

    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resourceId: params.id, couponCode: couponDiscount ? couponCode : undefined }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (data.error === 'Payment gateway is not configured.' || data.error === 'Payment gateway not supported yet.') {
          throw new Error('Payment service is not available at this time. Please contact admin or try again later.');
        }
        if (response.status === 401) {
          await signOut({ callbackUrl: '/' });
          throw new Error('Your session has expired. Please login again.');
        }
        throw new Error(data.error || 'Failed to create order');
      }

      if (data.gateway === 'paypal') {
        if (!data.approvalUrl) {
          throw new Error('PayPal did not return a payment link. Please try again.');
        }
        // PayPal hosts the checkout — the buyer comes back to /payment/return.
        window.location.href = data.approvalUrl;
        return;
      }

      if (data.gateway === 'razorpay') {
        if (!window.Razorpay) {
          throw new Error('Razorpay checkout is still loading. Please try again in a moment.');
        }
        const options = {
          key: data.keyId,
          amount: data.amount * 100,
          currency: 'INR',
          name: SITE_NAME,
          description: resource?.title,
          order_id: data.paymentSessionId,
          handler: function (paymentResponse: { razorpay_payment_id?: string }) {
            const returnUrl = `/payment/return?order_id=${data.orderId}`;
            window.location.href = data.razorpayOrderId
              ? `${returnUrl}&razorpay_order_id=${data.razorpayOrderId}&payment_id=${paymentResponse.razorpay_payment_id}`
              : returnUrl;
          },
          modal: {
            ondismiss: function () {
              setCheckoutLoading(false);
              setPaymentError('Payment cancelled. You can try again when ready.');
            },
            onclose: function () {
              setCheckoutLoading(false);
            },
          },
          prefill: {
            name: session.user?.name,
            email: session.user?.email,
          },
          theme: {
            color: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || 'var(--accent)',
          },
        };
        const rzp = new window.Razorpay(options);
        rzp.open();
      } else if (data.gateway === 'cashfree') {
        if (!window.Cashfree) {
          throw new Error('Cashfree checkout is still loading. Please try again in a moment.');
        }
        const cashfree = window.Cashfree({ mode: data.environment });
        await cashfree.checkout({ paymentSessionId: data.paymentSessionId, redirectTarget: '_self' });
      } else {
        throw new Error('Payment gateway not supported yet.');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to initiate checkout';
      setPaymentError(errorMessage);
      setCheckoutLoading(false);
    }
  };

  if (loading) {
    return <CheckoutSkeleton />;
  }

  if (error || !resource) {
    return (
      <div className="min-h-screen flex flex-col bg-[var(--background)]">
        <Navbar />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center px-4">
            <h2 className="text-2xl font-bold text-[#1A1A1A] mb-2">Resource not found</h2>
            <button
              onClick={() => router.push('/')}
              className="mt-4 text-[var(--accent)] hover:text-[var(--accent-text)] font-medium"
            >
              Go back to home
            </button>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)]">
      <Navbar />

      <main className="flex-1 py-8 md:py-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <div className="mb-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">Secure Checkout</p>
            <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#1A1A1A]">Review your order</h1>
            <p className="mt-1 text-base text-[#6B6257]">
              Please confirm the details below before completing your purchase.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 lg:gap-8 items-start">
            {/* Left: order details */}
            <div className="lg:col-span-3 space-y-6">
              {/* Resource summary */}
              <section className="bg-[#FFFDF8] rounded-2xl border border-[var(--line)] shadow-sm overflow-hidden">
                <div className="px-6 py-5 border-b border-[var(--line)]">
                  <h2 className="text-lg font-semibold text-[#1A1A1A] flex items-center gap-2">
                    <Store className="h-5 w-5 text-[var(--accent)]" />
                    Item details
                  </h2>
                </div>
                <div className="p-6 flex gap-5">
                  <div className="h-24 w-24 md:h-28 md:w-28 rounded-xl overflow-hidden border border-[var(--line)] bg-[var(--accent-soft)] flex-shrink-0">
                    <img
                      src={resource.thumbnailUrl || '/placeholder.png'}
                      alt={resource.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="inline-block px-2.5 py-1 bg-[var(--accent-soft)] text-[var(--accent-deep)] rounded-full text-sm font-medium">
                      {resource.category}
                    </span>
                    <h3 className="mt-2 text-lg md:text-xl font-semibold text-[#1A1A1A] leading-snug">
                      {resource.title}
                    </h3>
                    <p className="mt-1 text-base text-[#6B6257]">
                      Digital resource · Instant access after payment
                    </p>
                  </div>
                </div>
              </section>

              {/* Coupon */}
              <section className="bg-[#FFFDF8] rounded-2xl border border-[var(--line)] shadow-sm p-6">
                <h2 className="text-lg font-semibold text-[#1A1A1A] flex items-center gap-2 mb-4">
                  <Tag className="h-5 w-5 text-[var(--accent)]" />
                  Have a coupon?
                </h2>
                <div className="flex gap-2 sm:gap-3">
                  <input
                    value={couponCode}
                    onChange={(event) => {
                      setCouponCode(event.target.value.toUpperCase());
                      setCouponDiscount(null);
                      setCouponMessage(null);
                    }}
                    placeholder="Enter coupon code"
                    className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[#FFFDF8] px-3 py-2.5 text-sm font-semibold uppercase text-[#1A1A1A] outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 sm:px-4 sm:py-3 sm:text-base"
                  />
                  <button
                    type="button"
                    onClick={() => validateCoupon()}
                    disabled={couponLoading || !couponCode.trim()}
                    className="shrink-0 rounded-lg bg-[#1A1A1A] px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#33302B] disabled:cursor-not-allowed disabled:opacity-50 sm:px-5 sm:py-3 sm:text-base"
                  >
                    {couponLoading ? 'Checking…' : 'Apply'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => { setShowCoupons(true); loadPublicCoupons(); }}
                  className="mt-3 flex w-full items-center justify-between rounded-xl border border-dashed border-[var(--accent)]/50 bg-[var(--accent-soft)]/40 px-4 py-3 text-left transition-colors hover:bg-[var(--accent-soft)]/70"
                >
                  <span className="flex items-center gap-2.5 text-sm font-semibold text-[var(--accent-deep)] sm:text-base">
                    <Ticket className="h-4 w-4 sm:h-5 sm:w-5" />
                    {couponDiscount ? 'Change coupon' : 'View all available coupons'}
                  </span>
                  <span className="text-[var(--accent)]">→</span>
                </button>
                {couponMessage && (
                  <p className={`mt-3 text-base ${couponDiscount ? 'text-[var(--accent-deep)]' : 'text-red-600'}`}>
                    {couponMessage}
                  </p>
                )}
                {couponDiscount && (
                  <p className="mt-2 text-base font-semibold text-[var(--accent-deep)]">
                    You pay {isInternational ? formatUsd(usdBreakdown.total) : formatPrice(finalAmount)} after {couponDiscount}% off.
                  </p>
                )}
              </section>

              {/* Payment method note */}
              <section className="bg-[#FFFDF8] rounded-2xl border border-[var(--line)] shadow-sm p-6">
                <h2 className="text-lg font-semibold text-[#1A1A1A] flex items-center gap-2 mb-4">
                  <Lock className="h-5 w-5 text-[var(--accent)]" />
                  Payment method
                </h2>
                <div className="flex items-center gap-4 rounded-xl border border-[var(--line)] bg-[var(--background)] px-5 py-4">
                  <div className="grid h-12 w-12 place-items-center rounded-full bg-[var(--accent)] text-white flex-shrink-0">
                    <Shield className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[#1A1A1A]">Secure online payment</p>
                    <p className="text-sm text-[#6B6257]">
                      {isInternational
                        ? 'PayPal — pay securely in USD with your PayPal balance or card.'
                        : 'UPI, cards, net banking & wallets — processed by our payment partner.'}
                    </p>
                  </div>
                </div>

                {paymentError && (
                  <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700">
                    <p className="font-semibold mb-1">Payment Notice</p>
                    <p className="text-red-600">{paymentError}</p>
                  </div>
                )}

                <div className="flex items-center justify-between mt-6">
                  <button
                    onClick={() => router.push('/support')}
                    className="text-sm text-[var(--accent)] hover:text-[var(--accent-deep)] font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <LifeBuoy className="h-4 w-4" />
                    Need help?
                  </button>
                  <button
                    onClick={handleCheckout}
                    disabled={checkoutLoading}
                    className="bg-[var(--accent)] text-white py-3 px-6 rounded-xl text-base font-semibold flex items-center justify-center gap-2 transition-colors hover:bg-[var(--accent-deep)] disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {checkoutLoading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>Processing…</span>
                      </>
                    ) : (
                      <>
                        <Lock className="h-5 w-5" />
                        <span>Pay {isInternational ? formatUsd(usdBreakdown.total) : formatPrice(finalAmount)}</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="mt-4 text-sm text-[#6B6257] text-center leading-relaxed">
                  By completing this purchase you agree to our{' '}
                  <a href="/terms-of-service" className="text-[var(--accent)] hover:underline">Terms of Service</a> and{' '}
                  <a href="/refund-policy" className="text-[var(--accent)] hover:underline">Refund Policy</a>.
                </p>
              </section>
            </div>

            {/* Right: price summary + trust */}
            <div className="lg:col-span-2 space-y-6">
              <section className="bg-[#FFFDF8] rounded-2xl border border-[var(--line)] shadow-sm overflow-hidden">
                <div className="px-6 py-5 border-b border-[var(--line)]">
                  <h2 className="text-lg font-semibold text-[#1A1A1A]">Price summary</h2>
                </div>
                <div className="p-6 space-y-3">
                  <div className="flex items-center justify-between text-base">
                    <span className="text-[#6B6257]">Original price</span>
                    <span className="font-medium text-[#1A1A1A]">
                      {isInternational ? formatUsd(usdPrice(originalAmount, resource.priceUsd)) : formatPrice(originalAmount)}
                    </span>
                  </div>
                  {resource.discount && resource.discount > 0 && (
                    <div className="flex items-center justify-between text-base">
                      <span className="text-[#6B6257]">Item discount</span>
                      <span className="font-semibold text-red-600">−{Math.round(resource.discount)}%</span>
                    </div>
                  )}
                  {couponDiscount && (
                    <div className="flex items-center justify-between text-base">
                      <span className="text-[#6B6257]">Coupon ({couponCode})</span>
                      <span className="font-semibold text-red-600">−{couponDiscount}%</span>
                    </div>
                  )}
                  {isInternational && usdBreakdown.tax > 0 && (
                    <div className="flex items-center justify-between text-base">
                      <span className="text-[#6B6257]">Tax ({config.taxPercent}%)</span>
                      <span className="font-medium text-[#1A1A1A]">{formatUsd(usdBreakdown.tax)}</span>
                    </div>
                  )}
                  {isInternational && usdBreakdown.fee > 0 && (
                    <div className="flex items-center justify-between text-base">
                      <span className="text-[#6B6257]">Service fee</span>
                      <span className="font-medium text-[#1A1A1A]">{formatUsd(usdBreakdown.fee)}</span>
                    </div>
                  )}
                  <div className="border-t border-[var(--line)] pt-3 flex items-center justify-between">
                    <span className="text-base font-semibold text-[#1A1A1A]">Total payable</span>
                    <span className="text-2xl font-bold text-[#1A1A1A]">
                      {isInternational ? formatUsd(usdBreakdown.total) : formatPrice(finalAmount)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Trust badges */}
              <section className="bg-[#FFFDF8] rounded-2xl border border-[var(--line)] shadow-sm p-6">
                <h2 className="text-lg font-semibold text-[#1A1A1A] mb-4 flex items-center gap-2">
                  <BadgeCheck className="h-5 w-5 text-[var(--accent)]" />
                  Why buy with us
                </h2>
                <ul className="space-y-4">
                  <li className="flex items-start gap-3">
                    <Shield className="h-5 w-5 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-base font-medium text-[#1A1A1A]">Secure payments</p>
                      <p className="text-sm text-[#6B6257]">256-bit encrypted transactions via trusted gateways.</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <Zap className="h-5 w-5 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-base font-medium text-[#1A1A1A]">Instant access</p>
                      <p className="text-sm text-[#6B6257]">Your resource unlocks in your dashboard right after payment.</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <RefreshCw className="h-5 w-5 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-base font-medium text-[#1A1A1A]">Refund policy</p>
                      <p className="text-sm text-[#6B6257]">Clear, fair refund terms for digital products.</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <LifeBuoy className="h-5 w-5 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-base font-medium text-[#1A1A1A]">24×7 support</p>
                      <p className="text-sm text-[#6B6257]">Raise a support ticket any time — we reply within 24-48 hours.</p>
                    </div>
                  </li>
                </ul>
              </section>

              {/* Business info */}
              <section className="bg-[#FFFDF8] rounded-2xl border border-[var(--line)] shadow-sm p-6">
                <h2 className="text-lg font-semibold text-[#1A1A1A] mb-4">Business information</h2>
                <dl className="space-y-3 text-base">
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B6257]">Legal entity</dt>
                    <dd className="font-medium text-[#1A1A1A] text-right">Harshita Pravinbhai Soni</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B6257]">Business type</dt>
                    <dd className="font-medium text-[#1A1A1A] text-right">Educational digital resources</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#6B6257]">Support</dt>
                    <dd className="font-medium text-[#1A1A1A] text-right">
                      <a href="mailto:support@studiousharshita.com" className="text-[var(--accent)] hover:underline">
                        support@studiousharshita.com
                      </a>
                    </dd>
                  </div>
                </dl>
              </section>

              <p className="text-sm text-[#6B6257] flex items-center gap-2 justify-center">
                {isInternational ? <Globe className="h-4 w-4" /> : <IndianRupee className="h-4 w-4" />}
                {isInternational
                  ? 'Prices shown in USD ($), charged through PayPal. Tax and fees are listed above.'
                  : 'Prices shown in INR (₹). Taxes included where applicable.'}
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />

      {/* Zomato-style coupons sheet — bottom sheet on mobile, centered popup on desktop */}
      {showCoupons && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setShowCoupons(false)}
        >
          <div
            className="flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-[#FFFDF8] shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
              <h3 className="flex items-center gap-2 font-serif-display text-xl italic text-[#1A1A1A]">
                <Ticket className="h-5 w-5 text-[var(--accent)]" />
                coupons for you
              </h3>
              <button
                type="button"
                onClick={() => setShowCoupons(false)}
                aria-label="Close coupons"
                className="grid h-8 w-8 place-items-center rounded-full text-[#6B6257] transition-colors hover:bg-[var(--accent-soft)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {couponsLoading ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="h-20 animate-pulse rounded-xl bg-[var(--accent-soft-2)]" />
                  ))}
                </div>
              ) : publicCoupons.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#6B6257]">No coupons available right now.</p>
              ) : (
                publicCoupons.map((coupon) => {
                  const isApplied = couponDiscount !== null && couponCode === coupon.code;
                  return (
                    <div
                      key={coupon.code}
                      className={'rounded-xl border p-3.5 transition-colors ' + (isApplied ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50' : 'border-[var(--line)] bg-[#FFFDF8]')}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-base font-bold text-[var(--accent-deep)]">{coupon.discountPercentage}% OFF</p>
                          <p className="truncate text-sm font-medium text-[#1A1A1A]">{coupon.title}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => { setCouponCode(coupon.code); validateCoupon(coupon.code); }}
                          disabled={couponLoading}
                          className="shrink-0 rounded-lg bg-[#1A1A1A] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#33302B] disabled:opacity-50"
                        >
                          Apply
                        </button>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between border-t border-dashed border-[var(--line)] pt-2.5">
                        <span className="rounded-md border border-dashed border-[var(--accent)]/60 bg-[var(--accent-soft)]/40 px-2 py-1 text-xs font-bold uppercase tracking-wide text-[var(--accent-deep)]">
                          {coupon.code}
                        </span>
                        {coupon.expiresAt && (
                          <span className="text-[11px] text-[#6B6257]">
                            Ends {new Date(coupon.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<CheckoutSkeleton />}>
      <CheckoutPageContent />
    </Suspense>
  );
}