'use client';

import { Printer } from 'lucide-react';

export default function PrintInvoiceButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center gap-2 rounded-lg bg-[#1A1A1A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#33302B]"
    >
      <Printer className="h-4 w-4" />
      Print / save PDF
    </button>
  );
}
