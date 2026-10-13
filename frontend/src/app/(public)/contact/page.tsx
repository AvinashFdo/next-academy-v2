import type { Metadata } from 'next';
import { Mail, MessageSquare } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Contact Us - NEXT Academy',
};

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight text-[#0D0F1F] mb-2">
            Contact Us
          </h1>
          <p className="text-base text-[#475569]">
            We&apos;re here to help. Get in touch and we&apos;ll respond as soon as possible.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6">
            <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center mb-4">
              <Mail className="h-5 w-5 text-[#2563EB]" />
            </div>
            <h2 className="text-base font-semibold text-[#0D0F1F] mb-1">General enquiries</h2>
            <p className="text-sm text-[#475569] mb-3">
              Questions about courses, accounts, or the platform.
            </p>
            <a
              href="mailto:hello@nextacademy.com"
              className="text-sm font-medium text-[#2563EB] hover:underline"
            >
              hello@nextacademy.com
            </a>
          </div>

          <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-6">
            <div className="h-10 w-10 rounded-xl bg-[#EFF6FF] flex items-center justify-center mb-4">
              <MessageSquare className="h-5 w-5 text-[#2563EB]" />
            </div>
            <h2 className="text-base font-semibold text-[#0D0F1F] mb-1">Technical support</h2>
            <p className="text-sm text-[#475569] mb-3">
              Issues with course content, payments, or your account.
            </p>
            <a
              href="mailto:support@nextacademy.com"
              className="text-sm font-medium text-[#2563EB] hover:underline"
            >
              support@nextacademy.com
            </a>
          </div>
        </div>

        <p className="mt-8 text-sm text-[#94A3B8] text-center">
          We aim to respond to all enquiries within 1-2 business days.
        </p>
      </div>
    </div>
  );
}
