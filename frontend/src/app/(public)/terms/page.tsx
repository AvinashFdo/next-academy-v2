import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Terms of service',
};

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-off">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-ink mb-2">
            Terms of service
          </h1>
          <p className="text-sm text-faint">Last updated: July 2026</p>
        </div>

        <div className="bg-white rounded-2xl border border-border shadow-sm p-8 space-y-6 text-muted">
          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">Agreement to terms</h2>
            <p className="text-base leading-relaxed">
              By accessing and using Altitude Learning Lab, you agree to be bound by these Terms of Service.
              If you do not agree to these terms, please do not use the platform.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">Use of the platform</h2>
            <p className="text-base leading-relaxed">
              Altitude Learning Lab grants you a personal, non-transferable licence to access and use our courses
              for your own learning. Course content may not be reproduced, distributed, or used commercially
              without prior written consent.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">Accounts</h2>
            <p className="text-base leading-relaxed">
              You are responsible for maintaining the security of your account credentials. Please notify
              us immediately if you suspect any unauthorised access to your account.
            </p>
          </section>

          {/* Linked from the checkout page ("Refund Policy") */}
          <section id="payments-and-refunds" className="scroll-mt-24">
            <h2 className="text-lg font-semibold text-ink mb-3">Payments and refunds</h2>
            <p className="text-base leading-relaxed">
              All course purchases are processed securely. Refund eligibility and conditions will be
              outlined in our full Terms of Service, which is currently being finalised.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">Full terms</h2>
            <p className="text-base leading-relaxed">
              Our complete Terms of Service are being finalised and will be published here shortly.
              Questions? Please{' '}
              <a href="/contact" className="text-accent hover:underline font-medium">contact us</a>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
