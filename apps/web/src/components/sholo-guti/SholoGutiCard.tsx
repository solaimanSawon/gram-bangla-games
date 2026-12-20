import type { GameSummary } from '@gram-bangla/shared';

interface SholoGutiCardProps {
  game: GameSummary;
  onPlayNow: () => void;
  onPlayOnline: () => void;
}

export function SholoGutiCard({ game, onPlayNow, onPlayOnline }: SholoGutiCardProps) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5">
      {/* Illustrated Village Courtyard Sholo Guti Board */}
      <div className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-gradient-to-br from-[#6e3b1f] via-[#8c522c] to-[#b07440] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
            নতুন খেলা • ৩য় গেম
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
            এআই (৩ লেভেল) + ২ জন
          </span>
        </div>

        {/* Mini Traditional 37-Point Sholo Guti SVG Illustration */}
        <div className="my-4 flex items-center justify-center">
          <svg
            viewBox="0 0 260 155"
            className="h-36 w-full max-w-[250px] drop-shadow-md"
            role="img"
            aria-label="১৬ গুটি — ৩৭ ঘরের ঐতিহ্যবাহী বোর্ডে লাল ও কালো গুটি"
          >
            <rect
              x="22"
              y="10"
              width="216"
              height="135"
              rx="14"
              fill="#CCA16B"
              stroke="#57391C"
              strokeWidth="3.5"
            />
            {/* Horizontal oriented mini-board chalk lines (left triangle + 5x5 + right triangle) */}
            <g stroke="#FCF8EE" strokeWidth="1.8" strokeOpacity="0.9" fill="none">
              {/* Left triangle */}
              <polygon points="40,34 40,122 86,78" />
              <line x1="63" y1="56" x2="63" y2="100" />
              <line x1="40" y1="78" x2="86" y2="78" />
              {/* Center 5x5 grid */}
              <rect x="86" y="34" width="88" height="88" />
              <line x1="108" y1="34" x2="108" y2="122" />
              <line x1="130" y1="34" x2="130" y2="122" />
              <line x1="152" y1="34" x2="152" y2="122" />
              <line x1="86" y1="56" x2="174" y2="56" />
              <line x1="86" y1="78" x2="174" y2="78" />
              <line x1="86" y1="100" x2="174" y2="100" />
              {/* Alquerque diagonals */}
              <line x1="86" y1="34" x2="174" y2="122" />
              <line x1="174" y1="34" x2="86" y2="122" />
              <line x1="86" y1="78" x2="130" y2="34" />
              <line x1="130" y1="34" x2="174" y2="78" />
              <line x1="174" y1="78" x2="130" y2="122" />
              <line x1="130" y1="122" x2="86" y2="78" />
              {/* Right triangle */}
              <polygon points="220,34 220,122 174,78" />
              <line x1="197" y1="56" x2="197" y2="100" />
              <line x1="174" y1="78" x2="220" y2="78" />
            </g>

            {/* Sample black pieces (left) */}
            {[
              [40, 34],
              [40, 78],
              [40, 122],
              [63, 78],
              [86, 56],
              [86, 78],
              [108, 56],
              [108, 100],
            ].map(([cx, cy], idx) => (
              <circle
                key={`b-${idx}`}
                cx={cx}
                cy={cy}
                r="5.5"
                fill="#1E293B"
                stroke="#FDE68A"
                strokeWidth="1.2"
              />
            ))}

            {/* Sample red pieces (right) */}
            {[
              [220, 34],
              [220, 78],
              [220, 122],
              [197, 78],
              [174, 56],
              [174, 78],
              [152, 56],
              [152, 100],
            ].map(([cx, cy], idx) => (
              <circle
                key={`r-${idx}`}
                cx={cx}
                cy={cy}
                r="5.5"
                fill="#DC2626"
                stroke="#FEF3C7"
                strokeWidth="1.2"
              />
            ))}

            {/* Highlighted capture jump hint */}
            <circle cx="130" cy="78" r="7" fill="#F59E0B" fillOpacity="0.45" stroke="#FEF08A" strokeWidth="1.8" />
          </svg>
        </div>

        <div className="flex items-center justify-between text-xs text-cream-100/90">
          <span>৩৭ ঘরের ঐতিহ্যবাহী বোর্ড</span>
          <span>১৬ বনাম ১৬ গুটি</span>
        </div>
      </div>

      {/* Content Panel */}
      <div className="flex flex-1 flex-col justify-between p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-lg bg-terracotta-100 px-2.5 py-1 text-terracotta-700">
              {game.categoryBn}
            </span>
            <span className="rounded-lg bg-paddy-100 px-2.5 py-1 text-paddy-900">
              {game.playersLabelBn}
            </span>
            <span className="rounded-lg bg-cream-100 px-2.5 py-1 text-soil-700">
              {game.durationLabelBn}
            </span>
          </div>

          <h3 className="mt-4 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
            {game.nameBn}
            <span className="ml-2 text-base font-semibold text-terracotta-600 sm:text-lg">
              (Sholo Guti)
            </span>
          </h3>

          <p className="mt-1.5 text-sm font-semibold text-soil-900 sm:text-base">
            {game.subtitleBn}
          </p>

          <p className="mt-2.5 text-sm leading-relaxed text-soil-700">{game.descriptionBn}</p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-2xl border border-cream-200/80 bg-cream-50 p-3.5 sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paddy-100 text-[11px] font-bold text-paddy-800">
                ১
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">চেইন ক্যাপচার:</strong> এক চালে দিক বদলে
                একাধিক গুটি কাটার সুযোগ।
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-100 text-[11px] font-bold text-terracotta-700">
                ২
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">স্মার্ট এআই:</strong> সহজ, মাঝারি ও কঠিন
                লেভেলে বুদ্ধিদীপ্ত লড়াই।
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 border-t border-cream-200/70 pt-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onPlayNow}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-terracotta-600 to-paddy-800 px-5 py-3 text-sm font-bold text-white shadow-md shadow-soil-900/20 transition hover:from-terracotta-700 hover:to-paddy-900 active:scale-[0.99]"
            >
              <span>▶ এখনই খেলুন</span>
            </button>
            <button
              type="button"
              data-testid="sg-card-online-btn"
              onClick={onPlayOnline}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-2 border-paddy-700 bg-paddy-50 px-4 py-3 text-sm font-extrabold text-paddy-900 transition hover:bg-paddy-100 active:scale-[0.99]"
            >
              <span>🌐 অনলাইনে খেলুন</span>
            </button>
          </div>

          <p className="text-center text-xs text-soil-500">
            এআই বনাম • ২ জন (একই ডিভাইস) • অনলাইন ২ জন
          </p>
        </div>
      </div>
    </article>
  );
}
