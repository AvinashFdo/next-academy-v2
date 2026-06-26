import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="border-t border-slate-100 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-1.5 select-none">
          <span className="text-sm font-bold tracking-tight text-brand-navy">NEXT</span>
          <span className="text-sm font-semibold tracking-tight text-brand-blue">Academy</span>
        </div>

        <p className="text-xs text-slate-400 order-last md:order-none">
          &copy; {new Date().getFullYear()} NEXT Academy. All rights reserved.
        </p>

        <div className="flex items-center gap-6">
          <Link href="/privacy" className="text-xs text-slate-400 hover:text-brand-navy transition-colors duration-150">
            Privacy
          </Link>
          <Link href="/terms" className="text-xs text-slate-400 hover:text-brand-navy transition-colors duration-150">
            Terms
          </Link>
          <Link href="/contact" className="text-xs text-slate-400 hover:text-brand-navy transition-colors duration-150">
            Contact
          </Link>
        </div>
      </div>
    </footer>
  );
}
