'use client';

import { CreditCard, Globe, ShieldCheck } from 'lucide-react';

export type GatewayName = 'razorpay' | 'paypal' | 'cashfree' | 'payu';

const BRAND: Record<GatewayName, { label: string; className: string; icon: React.ReactNode }> = {
  razorpay: {
    label: 'Razorpay',
    className: 'bg-[#0B72E7] text-white',
    icon: <CreditCard className="h-3.5 w-3.5" />,
  },
  paypal: {
    label: 'PayPal',
    className: 'bg-[#0070BA] text-white',
    icon: <Globe className="h-3.5 w-3.5" />,
  },
  cashfree: {
    label: 'Cashfree',
    className: 'bg-[#00B899] text-white',
    icon: <ShieldCheck className="h-3.5 w-3.5" />,
  },
  payu: {
    label: 'PayU',
    className: 'bg-[#5B4EE9] text-white',
    icon: <CreditCard className="h-3.5 w-3.5" />,
  },
};

/** Brand pill: “Razorpay”, “PayPal”, … shown inside pay buttons. */
export default function GatewayBadge({ gateway }: { gateway: GatewayName }) {
  const brand = BRAND[gateway] || BRAND.razorpay;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide ${brand.className}`}
    >
      {brand.icon}
      {brand.label}
    </span>
  );
}
