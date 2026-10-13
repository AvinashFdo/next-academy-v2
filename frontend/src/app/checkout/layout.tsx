import type { Metadata } from 'next';
import CheckoutChrome from '@/components/checkout/CheckoutChrome';

// Checkout lives outside the (public) group on purpose: no public Navbar or
// Footer, just a logo-only header. Never indexed.
export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false, follow: false },
};

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return <CheckoutChrome>{children}</CheckoutChrome>;
}
