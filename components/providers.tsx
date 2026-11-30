'use client';

import { SessionProvider } from 'next-auth/react';
import React from 'react';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { WishlistProvider } from '@/contexts/WishlistContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import UserActivityTracker from '@/components/tracking/UserActivityTracker';
import SiteThemeApplier from '@/components/SiteThemeApplier';

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider>
        <CurrencyProvider>
        <WishlistProvider>
          <script src="https://sdk.cashfree.com/js/v3/cashfree.js" async />
          <script src="https://checkout.razorpay.com/v1/checkout.js" async />
          <UserActivityTracker />
          <SiteThemeApplier />
          {children}
        </WishlistProvider>
        </CurrencyProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}
