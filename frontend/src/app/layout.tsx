import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import GoogleProvider from '@/components/auth/GoogleProvider';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'NEXT Academy - Learn Without Limits',
    template: '%s | NEXT Academy',
  },
  description:
    'Discover expert-led courses in technology, business, and creative skills. Learn at your own pace and advance your career with NEXT Academy.',
  keywords: ['online courses', 'e-learning', 'professional development', 'skills training'],
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: 'NEXT Academy',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${plusJakartaSans.variable} font-sans antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <GoogleProvider>
            {children}
          </GoogleProvider>
          <Toaster
            position="top-right"
            richColors
            closeButton
            duration={4000}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
