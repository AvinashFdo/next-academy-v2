import type { Metadata } from 'next';
import LegalPage from '@/components/legal/LegalPage';
import { terms } from '@/content/legal/terms';

export const metadata: Metadata = {
  title: `${terms.title}`,
  description: terms.summary,
};

export default function TermsPage() {
  return <LegalPage doc={terms} />;
}
