import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy - NEXT Academy',
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-[#0D0F1F] mb-2">
            Privacy Policy
          </h1>
          <p className="text-sm text-[#94A3B8]">Last updated: July 2026</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-8 space-y-6 text-[#475569]">
          <section>
            <h2 className="text-lg font-semibold text-[#0D0F1F] mb-3">Our Commitment</h2>
            <p className="text-base leading-relaxed">
              NEXT Academy is committed to protecting your personal information and your right to privacy.
              When you use our platform, you trust us with your data - we take that seriously.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#0D0F1F] mb-3">Information We Collect</h2>
            <p className="text-base leading-relaxed">
              We collect information you provide directly - such as your name, email address, and
              course progress - to deliver and improve our learning platform. We do not sell your
              personal data to third parties.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#0D0F1F] mb-3">How We Use Your Data</h2>
            <p className="text-base leading-relaxed">
              Your data is used to manage your account, track course progress, process payments, and
              send relevant communications. We retain your learning history so your progress is never lost.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-[#0D0F1F] mb-3">Full Policy</h2>
            <p className="text-base leading-relaxed">
              Our complete Privacy Policy is being finalized and will be published here shortly.
              If you have any privacy-related questions in the meantime, please{' '}
              <a href="/contact" className="text-[#2563EB] hover:underline font-medium">contact us</a>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
