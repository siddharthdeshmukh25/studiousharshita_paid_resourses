'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { formatPrice } from '@/lib/format';
import {
  DEFAULT_PRICING,
  formatUsd,
  inrToUsd,
  resourceUsdPrice,
  usdTotal,
  type CurrencyCode,
  type PricingConfig,
  type UsdTotal,
} from '@/lib/currency';

export type GatewayKey = 'razorpay' | 'paypal' | 'cashfree' | 'payu';

interface CurrencyValue {
  /** Currency the current visitor should see. */
  currency: CurrencyCode;
  /** Gateway the pay button will open (PayPal for USD, admin's ₹ gateway otherwise). */
  gateway: GatewayKey;
  /** True when the visitor is outside India (USD + taxes/fees apply). */
  isInternational: boolean;
  /** Admin toggle: when false, international buyers see the "paused" notice instead of PayPal. */
  internationalEnabled: boolean;
  config: PricingConfig;
  /** Formats a resource price: ₹ for India, $ elsewhere. */
  format: (priceInr?: number | null, priceUsd?: number | null) => string;
  /** Formats a price after a percentage discount. */
  formatDiscounted: (priceInr: number, priceUsd: number | null | undefined, discount?: number | null) => string;
  /** USD price of a resource (admin's price, else converted from ₹). */
  usdPrice: (priceInr: number, priceUsd?: number | null) => number;
  /** Adds the configured tax and fees to a USD subtotal. */
  total: (subtotalUsd: number) => UsdTotal;
}

const CurrencyContext = createContext<CurrencyValue>({
  currency: 'INR',
  gateway: 'razorpay',
  isInternational: false,
  internationalEnabled: false,
  config: DEFAULT_PRICING,
  format: (priceInr) => formatPrice(priceInr),
  formatDiscounted: (priceInr, _priceUsd, discount) =>
    formatPrice(discount && discount > 0 ? Math.round(priceInr * (1 - discount / 100)) : priceInr),
  usdPrice: (priceInr, priceUsd) => resourceUsdPrice(priceInr, priceUsd, DEFAULT_PRICING),
  total: (subtotalUsd) => usdTotal(subtotalUsd, DEFAULT_PRICING),
});

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [gateway, setGateway] = useState<GatewayKey>('razorpay');
  const [internationalEnabled, setInternationalEnabled] = useState(false);
  const [config, setConfig] = useState<PricingConfig>(DEFAULT_PRICING);

  useEffect(() => {
    let cancelled = false;
    // ?currency=USD / ?currency=INR previews the other market without a VPN.
    const override = new URLSearchParams(window.location.search).get('currency');
    const url = override ? `/api/pricing?currency=${encodeURIComponent(override)}` : '/api/pricing';
    fetch(url)
      .then((response) => response.json())
      .then((data: { currency?: CurrencyCode; pricing?: PricingConfig; gateway?: GatewayKey; internationalEnabled?: boolean }) => {
        if (cancelled) return;
        if (data.currency === 'USD' || data.currency === 'INR') setCurrency(data.currency);
        if (data.pricing) setConfig({ ...DEFAULT_PRICING, ...data.pricing });
        setInternationalEnabled(data.internationalEnabled === true);
        if (data.gateway === 'razorpay' || data.gateway === 'paypal' || data.gateway === 'cashfree' || data.gateway === 'payu') {
          setGateway(data.gateway);
        }
      })
      .catch(() => {
        /* Keep the safe INR defaults. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<CurrencyValue>(() => {
    const isInternational = currency === 'USD';
    return {
      currency,
      gateway: isInternational ? 'paypal' : gateway,
      isInternational,
      internationalEnabled,
      config,
      format: (priceInr, priceUsd) => {
        if (!isInternational) return formatPrice(priceInr);
        return formatUsd(resourceUsdPrice(priceInr, priceUsd, config));
      },
      formatDiscounted: (priceInr, priceUsd, discount) => {
        const amount = discount && discount > 0 ? 1 - discount / 100 : 1;
        if (!isInternational) {
          return formatPrice(Math.round((Number(priceInr) || 0) * amount));
        }
        const usd = resourceUsdPrice(priceInr, priceUsd, config) * amount;
        return formatUsd(Math.round(usd * 100) / 100);
      },
      usdPrice: (priceInr, priceUsd) => resourceUsdPrice(priceInr, priceUsd, config),
      total: (subtotalUsd) => usdTotal(subtotalUsd, config),
    };
  }, [currency, config, gateway, internationalEnabled]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyValue {
  return useContext(CurrencyContext);
}

export { inrToUsd };
