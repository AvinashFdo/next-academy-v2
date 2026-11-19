import type { Metadata } from 'next';
import { Mail, MessageSquare } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Contact us',
};

// Public addresses; production sets these (see backend-changes.md → Phase 10).
const GENERAL_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'hello@altitudelearninglab.com';
const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@altitudelearninglab.com';

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-off">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-ink mb-2">
            Contact Us
          </h1>
          <p className="text-base text-muted">
            We&apos;re here to help. Get in touch and we&apos;ll respond as soon as possible.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-border shadow-sm p-6">
            <div className="h-10 w-10 rounded-xl bg-tint flex items-center justify-center mb-4">
              <Mail className="h-5 w-5 text-accent" />
            </div>
            <h2 className="text-base font-semibold text-ink mb-1">General enquiries</h2>
            <p className="text-sm text-muted mb-3">
              Questions about courses, accounts, or the platform.
            </p>
            <a
              href={`mailto:${GENERAL_EMAIL}`}
              className="text-sm font-medium text-accent hover:underline"
            >
              {GENERAL_EMAIL}
            </a>
          </div>

          <div className="bg-white rounded-2xl border border-border shadow-sm p-6">
            <div className="h-10 w-10 rounded-xl bg-tint flex items-center justify-center mb-4">
              <MessageSquare className="h-5 w-5 text-accent" />
            </div>
            <h2 className="text-base font-semibold text-ink mb-1">Technical support</h2>
            <p className="text-sm text-muted mb-3">
              Issues with course content, payments, or your account.
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="text-sm font-medium text-accent hover:underline"
            >
              {SUPPORT_EMAIL}
            </a>
          </div>
        </div>

        <p className="mt-8 text-sm text-faint text-center">
          We aim to respond to all enquiries within 1-2 business days.
        </p>
      </div>
    </main>
  );
}
