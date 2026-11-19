import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Quiz editor' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
