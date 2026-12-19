import type { GameSummary } from '@gram-bangla/shared';

interface ComingSoonSectionProps {
  games: GameSummary[];
}

const accentStyles: Record<
  GameSummary['accent'],
  { badge: string; border: string; iconBg: string; emoji: string }
> = {
  terracotta: {
    badge: 'bg-terracotta-100 text-terracotta-700',
    border: 'hover:border-terracotta-500/40',
    iconBg: 'bg-terracotta-100 text-terracotta-700',
    emoji: '🪨',
  },
  paddy: {
    badge: 'bg-paddy-100 text-paddy-900',
    border: 'hover:border-paddy-500/50',
    iconBg: 'bg-paddy-100 text-paddy-800',
    emoji: '🌾',
  },
  marigold: {
    badge: 'bg-marigold-100 text-soil-900',
    border: 'hover:border-marigold-500/50',
    iconBg: 'bg-marigold-100 text-marigold-600',
    emoji: '🌼',
  },
  river: {
    badge: 'bg-paddy-100 text-paddy-900',
    border: 'hover:border-paddy-600/40',
    iconBg: 'bg-cream-100 text-paddy-800',
    emoji: '🏡',
  },
  bamboo: {
    badge: 'bg-cream-200/80 text-soil-900',
    border: 'hover:border-soil-500/40',
    iconBg: 'bg-cream-100 text-terracotta-700',
    emoji: '🌀',
  },
};

export function ComingSoonSection({ games }: ComingSoonSectionProps) {
  return (
    <section
      id="coming-soon"
      className="border-t border-cream-200/80 bg-gradient-to-b from-cream-100/60 to-cream-50 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="inline-flex items-center rounded-full bg-paddy-100 px-3 py-1 text-xs font-bold text-paddy-900">
              আসন্ন সংস্করণসমূহ
            </span>
            <h2 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
              শীঘ্রই আসছে আরও গ্রামীণ খেলা
            </h2>
          </div>
          <p className="max-w-md text-sm text-soil-700">
            সাতচাড়ার পর ধাপে ধাপে যুক্ত হবে বাংলাদেশের জনপ্রিয় সব লোকজ ও মাঠের খেলা।
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {games.map((game) => {
            const style = accentStyles[game.accent];
            return (
              <article
                key={game.id}
                className={`flex flex-col justify-between rounded-2xl border border-cream-200 bg-white p-5 shadow-2xs transition ${style.border} hover:-translate-y-0.5 hover:shadow-md`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-xl text-xl ${style.iconBg}`}
                      aria-hidden="true"
                    >
                      {style.emoji}
                    </span>
                    <span className="rounded-full border border-marigold-200 bg-marigold-100/80 px-2.5 py-1 text-[11px] font-bold text-soil-900">
                      শীঘ্রই আসছে
                    </span>
                  </div>

                  <h3 className="mt-4 font-display text-xl font-bold text-paddy-950">
                    {game.nameBn}
                  </h3>
                  <p className="text-xs font-semibold uppercase tracking-wide text-soil-500">
                    {game.nameEn}
                  </p>

                  <p className="mt-2.5 text-sm leading-relaxed text-soil-700">
                    {game.descriptionBn}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-cream-100 pt-3.5 text-xs">
                  <span className={`rounded-md px-2 py-0.5 font-semibold ${style.badge}`}>
                    {game.categoryBn}
                  </span>
                  <span className="font-medium text-soil-500">{game.playersLabelBn}</span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
