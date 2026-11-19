// TODO(data): there's no public "latest published reviews across all
// courses" endpoint yet (reviews are only fetchable per-course via
// `GET /api/courses/:courseId/reviews`) — using representative placeholder
// quotes until one exists.
const REVIEWS = [
  { bg: 'bg-tint-strong', quote: 'The lessons are so practical, and I started applying what I learned the same week.', name: 'Priya S.', course: 'Project Management' },
  { bg: 'bg-butter', quote: 'Clear, well-paced, and the certificate helped me stand out when I applied for a promotion.', name: 'Marcus T.', course: 'Advanced Leadership' },
  { bg: 'bg-lavender', quote: 'I could learn on my commute and pick up right where I left off. Loved the flexibility.', name: 'Elena R.', course: 'UX/UI Design Foundations' },
  { bg: 'bg-mint', quote: 'Instructors actually respond to questions. It felt like a real classroom, not a video dump.', name: 'Jordan K.', course: 'Data Analysis with Python' },
];

export default function Reviews() {
  return (
    <section className="relative" style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #F7F9FC 100%)' }}>
      <div className="max-w-[780px] mx-auto px-7 pt-10 pb-10 text-center relative">
        <p className="text-[13px] font-bold tracking-[.1em] text-accent">REVIEWS</p>
        <h2 className="mt-2.5 heading-section">
          Loved by 2,400+ learners
        </h2>
      </div>
      <div className="relative py-[90px]">
        <div
          className="absolute inset-0 bg-ink"
          style={{ clipPath: 'polygon(0 0, 100% 18%, 100% 100%, 0 100%)' }}
        />
        <div
          className="relative content-wrap grid gap-4"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}
        >
          {REVIEWS.map((r) => (
            <div key={r.name} className={`${r.bg} rounded-card p-[22px] flex flex-col gap-3.5`}>
              <div role="img" aria-label="5 out of 5 stars" className="text-star tracking-[2px] text-sm"><span aria-hidden="true">★★★★★</span></div>
              <p className="text-[15px] leading-relaxed text-[#262C38] flex-1">&quot;{r.quote}&quot;</p>
              <div className="flex gap-2.5 items-center">
                <span className="size-10 rounded-full bg-white grid place-items-center font-bold text-sm">
                  {r.name.charAt(0)}
                </span>
                <div>
                  <div className="font-bold text-sm">{r.name}</div>
                  <div className="text-xs text-muted">{r.course}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
