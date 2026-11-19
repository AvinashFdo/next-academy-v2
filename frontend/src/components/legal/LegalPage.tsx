import Link from 'next/link';
import { ChevronRight, Hash } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { formatDateLong } from '@/lib/utils';
import { sectionId, type LegalDoc } from '@/content/legal/types';
import { terms } from '@/content/legal/terms';
import { privacy } from '@/content/legal/privacy';
import { cn } from '@/lib/utils';
import LegalToc from './LegalToc';

// One template for Terms and Privacy. Content is typed data (src/content/legal/*).
export default function LegalPage({ doc }: { doc: LegalDoc }) {
  const items = doc.sections.map((s) => ({ id: sectionId(doc, s), title: s.title }));

  return (
    <main id="top">
      {/* Header band */}
      <section className="bg-gradient-to-b from-white to-tint">
        <div className="content-wrap pb-10 pt-9 md:pb-14 md:pt-14">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm font-semibold text-muted">
            <Link href="/" className="hover:text-ink">Home</Link>
            <ChevronRight className="size-3.5" aria-hidden="true" />
            <span aria-current="page" className="text-ink">{doc.title}</span>
          </nav>
          <h1 className="heading-title mt-4">{doc.title}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="inline-flex h-7 items-center rounded-full bg-white px-3 text-[13px] font-bold text-body shadow-[0_0_0_1px_var(--color-border)]">
              Last updated <time dateTime={doc.updated} className="ml-1">{formatDateLong(doc.updated)}</time>
            </span>
            <div className="inline-flex gap-0.5 rounded-control border border-border bg-off p-[3px]" role="group" aria-label="Legal pages">
              {[terms, privacy].map((d) => (
                <Link
                  key={d.slug}
                  href={`/${d.slug}`}
                  aria-current={d.slug === doc.slug ? 'page' : undefined}
                  className={cn(
                    'inline-flex h-8 items-center rounded-control-sm px-3 text-[13px] font-bold transition-colors',
                    d.slug === doc.slug ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
                  )}
                >
                  {d.title}
                </Link>
              ))}
            </div>
          </div>
          <p className="mt-5 max-w-[680px] text-[17px] leading-relaxed text-body text-pretty">{doc.intro}</p>
        </div>
      </section>

      {/* Contents + article */}
      <div className="content-wrap grid gap-6 py-10 min-[901px]:grid-cols-[260px_minmax(0,720px)] min-[901px]:gap-[72px] min-[901px]:py-16">
        <LegalToc items={items} />

        <article>
          <div className="rounded-2xl bg-tint p-5 md:p-6">
            <h2 className="text-sm font-extrabold uppercase tracking-[0.08em] text-accent-deep">In short</h2>
            <ul className="mt-3 flex flex-col gap-2 text-[15px] leading-relaxed text-ink">
              {doc.inShort.map((line) => (
                <li key={line} className="flex gap-2.5">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                  {line}
                </li>
              ))}
            </ul>
          </div>

          {doc.sections.map((section, i) => {
            const id = items[i].id;
            return (
              <section key={id} aria-labelledby={`${id}-h`} className="mt-12 first-of-type:mt-10">
                <h2 id={id} className="group relative scroll-mt-24 text-[21px] font-extrabold leading-tight tracking-[-0.02em] sm:text-2xl">
                  <span id={`${id}-h`}>
                    <span className="mr-1.5 text-accent">{i + 1}.</span>
                    {section.title}
                  </span>
                  <a
                    href={`#${id}`}
                    aria-label={`Link to section ${i + 1}, ${section.title}`}
                    className="ml-2 inline-flex align-middle text-subtle opacity-70 transition-opacity hover:text-accent focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Hash className="size-4" aria-hidden="true" />
                  </a>
                </h2>
                <div className="mt-4 flex flex-col gap-4 text-base leading-[1.75] text-body text-pretty md:text-[17px]">
                  {section.blocks.map((block, bi) =>
                    'p' in block ? (
                      <p key={bi}>{block.p}</p>
                    ) : (
                      <ul key={bi} className="flex flex-col gap-2">
                        {block.ul.map((li) => (
                          <li key={li} className="flex gap-3">
                            <span aria-hidden="true" className="mt-[11px] size-1.5 shrink-0 rounded-full bg-accent" />
                            <span>{li}</span>
                          </li>
                        ))}
                      </ul>
                    )
                  )}
                </div>
              </section>
            );
          })}

          <div className="mt-14 rounded-card border border-border bg-off p-6">
            <h2 className="text-lg font-bold">Questions about this page?</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-body">Tell us what you would like to know and we will get back to you within 1 working day.</p>
            <Link href="/contact" className={cn(buttonVariants({ variant: 'primary' }), 'mt-4')}>Contact us</Link>
          </div>
          <a href="#top" className="mt-6 inline-block text-sm font-semibold text-accent hover:text-accent-hover">Back to top &uarr;</a>
        </article>
      </div>
    </main>
  );
}
