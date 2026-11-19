'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import Logo from '@/components/common/Logo';

const LEARN_LINKS = [
  { label: 'All courses', href: '/catalog' },
  { label: 'Categories', href: '/catalog' },
];

const COMPANY_LINKS = [
  { label: 'About', href: '/about' },
  { label: 'Contact', href: '/contact' },
];

const SUPPORT_LINKS = [
  { label: 'Help centre', href: '/contact' },
  { label: 'Verify a certificate', href: '/certificates/verify' },
  { label: 'Terms of use', href: '/terms' },
  { label: 'Privacy policy', href: '/privacy' },
];

function FooterColumn({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return (
    <div className="flex-1 min-w-[140px] flex flex-col gap-0 sm:gap-2.5">
      <p className="text-sm font-extrabold text-ink mb-1">{title}</p>
      {links.map((link) => (
        <Link
          key={link.label}
          href={link.href}
          className="text-sm text-body hover:text-ink transition-colors duration-150 py-2 sm:py-0"
        >
          {link.label}
        </Link>
      ))}
    </div>
  );
}

export default function Footer() {
  return (
    <footer className="bg-[#EEF3F9]">
      <div className="content-wrap pt-16 pb-7">
        <div className="flex flex-wrap gap-12">
          {/* Brand + newsletter */}
          <div className="flex-[1.4_1_300px]">
            <Logo variant="vertical" className="-ml-2.5" />
            <p className="mt-4 text-sm leading-relaxed text-muted max-w-[340px]">
              Expert-led online courses that help you build real skills, earn certificates and move
              your career forward.
            </p>
            <form
              onSubmit={(e) => e.preventDefault()}
              className="flex items-center mt-5 bg-white rounded-xl p-1.5 pl-3.5 max-w-[360px]"
            >
              <input
                type="email"
                aria-label="Your email"
                placeholder="Your email"
                className="flex-1 min-w-0 h-9 text-sm bg-transparent outline-none text-ink placeholder:text-faint"
              />
              <Button type="submit" variant="primary" size="md" className="shadow-none">
                Subscribe
              </Button>
            </form>
          </div>

          <FooterColumn title="Learn" links={LEARN_LINKS} />
          <FooterColumn title="Company" links={COMPANY_LINKS} />
          <FooterColumn title="Support" links={SUPPORT_LINKS} />
        </div>

        <div className="mt-12 pt-5 border-t border-[#DAE2EE] flex flex-wrap items-center justify-between gap-2.5 text-xs text-subtle">
          <span>&copy; {new Date().getFullYear()} Altitude Learning Lab. All rights reserved.</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-ink transition-colors duration-150 py-2">Privacy</Link>
            <Link href="/terms" className="hover:text-ink transition-colors duration-150 py-2">Terms</Link>
            <Link href="/contact" className="hover:text-ink transition-colors duration-150 py-2">Contact</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
