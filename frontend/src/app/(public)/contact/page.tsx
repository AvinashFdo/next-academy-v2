import type { Metadata } from 'next';
import { AtSign, Clock, HelpCircle } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import ContactForm from './ContactForm';

export const metadata: Metadata = {
  title: 'Contact us',
  description: 'Questions about a course, your account, a payment or a certificate? Send us a message and a real person will get back to you.',
};

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@altitudelearninglab.com';
// There is no FAQ page yet. The card appears once NEXT_PUBLIC_FAQ_URL points at one, so it never links to a dead page.
const FAQ_URL = process.env.NEXT_PUBLIC_FAQ_URL || '';

export default function ContactPage() {
  return (
    <main>
      <section className="bg-gradient-to-b from-white to-tint">
        <div className="content-wrap pb-[110px] pt-10 md:pb-[140px] md:pt-[72px]">
          <p className="eyebrow">Contact</p>
          <h1 className="heading-title mt-3">Get in touch</h1>
          <p className="mt-3.5 max-w-[600px] text-[17px] leading-relaxed text-body text-pretty">
            Questions about a course, your account, a payment or a certificate? Send us a message and a real person will get back to you.
          </p>
        </div>
      </section>

      <section className="content-wrap -mt-[72px] pb-14 md:-mt-[100px] md:pb-24">
        <div className="grid items-start gap-7 min-[860px]:grid-cols-[1.5fr_1fr]">
          <ContactForm supportEmail={SUPPORT_EMAIL} />

          <aside aria-label="Other ways to reach us" className="flex flex-col gap-3.5">
            <div className="rounded-card bg-tint-strong p-[22px]">
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-[12px] bg-white text-accent-deep"><AtSign className="size-[18px]" /></span>
              <h2 className="mt-3.5 text-[17px] font-bold">Email support</h2>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="mt-1.5 inline-block break-all text-base font-bold text-accent-deep hover:text-accent-hover">{SUPPORT_EMAIL}</a>
              <p className="mt-1.5 text-sm leading-relaxed text-body">You can also reply to any email we&rsquo;ve sent you.</p>
            </div>
            <div className="rounded-card bg-butter p-[22px]">
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-[12px] bg-white text-butter-text"><Clock className="size-[18px]" /></span>
              <h2 className="mt-3.5 text-[17px] font-bold">We reply within 1 working day</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-body">Monday to Friday, 9:00 to 17:30 UK time. Messages sent at the weekend are answered on Monday.</p>
            </div>
            {FAQ_URL && (
              <div className="rounded-card bg-lavender p-[22px]">
                <span aria-hidden="true" className="grid size-10 place-items-center rounded-[12px] bg-white text-lavender-text"><HelpCircle className="size-[18px]" /></span>
                <h2 className="mt-3.5 text-[17px] font-bold">Looking for a quick answer?</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-body">Most questions about courses, payments and certificates are answered in our FAQs.</p>
                <a href={FAQ_URL} className={`${buttonVariants({ variant: 'outline' })} mt-3.5`}>Read the FAQs</a>
              </div>
            )}
            <div className="rounded-card border border-border bg-white p-[22px]">
              <h2 className="text-[17px] font-bold">Our details</h2>
              {/* Placeholder: replace with the registered address and company number before launch. */}
              <address className="mt-2 text-sm not-italic leading-[1.65] text-body">
                Altitude Learning Lab Ltd<br />1 Example Street<br />London EC1A 1AA<br />United Kingdom
              </address>
              <div className="mt-2 text-[13px] text-subtle">Company no. 00000000</div>
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
