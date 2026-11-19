import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy policy',
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-off">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-ink mb-2">
            Privacy policy
          </h1>
          <p className="text-sm text-faint">Last updated: July 2026</p>
        </div>

        <div className="bg-white rounded-2xl border border-border shadow-sm p-8 space-y-6 text-muted">
          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">Our commitment</h2>
            <p className="text-base leading-relaxed">
              Altitude Learning Lab is committed to protecting your personal information and your right to privacy.
              When you use our platform, you trust us with your data - we take that seriously.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">Information we collect</h2>
            <p className="text-base leading-relaxed">
              We collect information you provide directly - such as your name, email address, and
              course progress - to deliver and improve our learning platform. We do not sell your
              personal data to third parties.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">How we use your data</h2>
            <p className="text-base leading-relaxed">
              Your data is used to manage your account, track course progress, process payments, and
              send relevant communications. We retain your learning history so your progress is never lost.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-ink mb-3">Full policy</h2>
            <p className="text-base leading-relaxed">
              Our complete Privacy Policy is being finalised and will be published here shortly.
              If you have any privacy-related questions in the meantime, please{' '}
              <a href="/contact" className="text-accent hover:underline font-medium">contact us</a>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
