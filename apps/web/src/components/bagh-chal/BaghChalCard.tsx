import type { GameSummary } from '@gram-bangla/shared';

interface BaghChalCardProps {
  game: GameSummary;
  onPlayNow: () => void;
  onPlayOnline: () => void;
}

export function BaghChalCard({ game, onPlayNow, onPlayOnline }: BaghChalCardProps) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5">
      {/* Illustrated Village Bagh-Chal 5x5 Board */}
      <div className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-gradient-to-br from-[#1f4d2e] via-[#2c633b] to-[#875229] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
            নতুন খেলা • ৪র্থ গেম
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
            বাঘ / ছাগল • এআই + ২ জন
          </span>
        </div>

        {/* Mini 5x5 Bagh-Chal SVG Artwork */}
        <div className="my-4 flex items-center justify-center">
          <svg
            viewBox="0 0 220 155"
            className="h-36 w-full max-w-[220px] drop-shadow-md"
            role="img"
            aria-label="বাঘ-ছাগল — ৫×৫ বোর্ডের চার কোণায় ৪টি বাঘ ও মাঝখানে ছাগল"
          >
            <rect
              x="44"
              y="12"
              width="132"
              height="132"
              rx="14"
              fill="#CCA16B"
              stroke="#57391C"
              strokeWidth="3.5"
            />
            <g stroke="#FCF8EE" strokeWidth="1.9" strokeOpacity="0.92" fill="none">
              {/* 5x5 grid */}
              <rect x="62" y="30" width="96" height="96" />
              <line x1="86" y1="30" x2="86" y2="126" />
              <line x1="110" y1="30" x2="110" y2="126" />
              <line x1="134" y1="30" x2="134" y2="126" />
              <line x1="62" y1="54" x2="158" y2="54" />
              <line x1="62" y1="78" x2="158" y2="78" />
              <line x1="62" y1="102" x2="158" y2="102" />
              {/* Alquerque diagonals */}
              <line x1="62" y1="30" x2="158" y2="126" />
              <line x1="158" y1="30" x2="62" y2="126" />
              <line x1="110" y1="30" x2="158" y2="78" />
              <line x1="158" y1="78" x2="110" y2="126" />
              <line x1="110" y1="126" x2="62" y2="78" />
              <line x1="62" y1="78" x2="110" y2="30" />
            </g>

            {/* 4 Corner Tigers (distinct rounded squares) */}
            {[
              [62, 30],
              [158, 30],
              [62, 126],
              [158, 126],
            ].map(([cx, cy], idx) => (
              <g key={`t-${idx}`} transform={`translate(${cx}, ${cy})`}>
                <rect
                  x="-9"
                  y="-9"
                  width="18"
                  height="18"
                  rx="4.5"
                  fill="#EA580C"
                  stroke="#FEF3C7"
                  strokeWidth="1.6"
                />
                <circle cx="0" cy="0.5" r="4.5" fill="#FDE68A" />
                <circle cx="-1.6" cy="0" r="0.9" fill="#1F130D" />
                <circle cx="1.6" cy="0" r="0.9" fill="#1F130D" />
              </g>
            ))}

            {/* Sample Goats (distinct ivory circles) */}
            {[
              [110, 78],
              [86, 54],
              [134, 54],
              [86, 102],
              [134, 102],
            ].map(([cx, cy], idx) => (
              <g key={`g-${idx}`} transform={`translate(${cx}, ${cy})`}>
                <circle cx="0" cy="0" r="7.5" fill="#FCF9F2" stroke="#1E5631" strokeWidth="1.8" />
                <circle cx="0" cy="0.5" r="3" fill="#574536" />
              </g>
            ))}
          </svg>
        </div>

        <div className="flex items-center justify-between text-xs text-cream-100/90">
          <span>৫×৫ অ্যালকার্ক বোর্ড</span>
          <span>৪ বাঘ বনাম ২০ ছাগল</span>
        </div>
      </div>

      {/* Content Panel */}
      <div className="flex flex-1 flex-col justify-between p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-lg bg-paddy-100 px-2.5 py-1 text-paddy-900">
              {game.categoryBn}
            </span>
            <span className="rounded-lg bg-marigold-100 px-2.5 py-1 text-soil-900">
              {game.playersLabelBn}
            </span>
            <span className="rounded-lg bg-cream-100 px-2.5 py-1 text-soil-700">
              {game.durationLabelBn}
            </span>
          </div>

          <h3 className="mt-4 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
            {game.nameBn}
            <span className="ml-2 text-base font-semibold text-terracotta-600 sm:text-lg">
              (Bagh-Chal)
            </span>
          </h3>

          <p className="mt-1.5 text-sm font-semibold text-soil-900 sm:text-base">
            {game.subtitleBn}
          </p>

          <p className="mt-2.5 text-sm leading-relaxed text-soil-700">{game.descriptionBn}</p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-2xl border border-cream-200/80 bg-cream-50 p-3.5 sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-100 text-[11px] font-bold text-terracotta-700">
                🐅
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">বাঘের লক্ষ্য:</strong> লাফ দিয়ে ৫টি ছাগল শিকার
                করলেই জয়।
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paddy-100 text-[11px] font-bold text-paddy-800">
                🐐
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">ছাগলের লক্ষ্য:</strong> ২০টি ছাগল দিয়ে সব ৪টি
                বাঘকে ঘিরে আটকে ফেলা।
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 border-t border-cream-200/70 pt-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onPlayNow}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-paddy-800 to-terracotta-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-soil-900/20 transition hover:from-paddy-900 hover:to-terracotta-700 active:scale-[0.99]"
            >
              <span>▶ এখনই খেলুন</span>
            </button>
            <button
              type="button"
              data-testid="bc-card-online-btn"
              onClick={onPlayOnline}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-2 border-paddy-700 bg-paddy-50 px-4 py-3 text-sm font-extrabold text-paddy-900 transition hover:bg-paddy-100 active:scale-[0.99]"
            >
              <span>🌐 অনলাইনে খেলুন</span>
            </button>
          </div>

          <p className="text-center text-xs text-soil-500">
            ছাগল / বাঘ বনাম এআই • ২ জন • অনলাইন ২ জন
          </p>
        </div>
      </div>
    </article>
  );
}
