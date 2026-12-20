import type { GameSummary } from '@gram-bangla/shared';

interface FeaturedGameCardProps {
  game: GameSummary;
  onPlayNow: () => void;
}

export function FeaturedGameCard({ game, onPlayNow }: FeaturedGameCardProps) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5">
      {/* Illustrated Rural Sat Chara Artwork Panel */}
      <div className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-gradient-to-br from-paddy-900 via-paddy-800 to-paddy-700 p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
            Featured • ফ্ল্যাগশিপ
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
            Phaser 3 Ready
          </span>
        </div>

        {/* Stylized Seven Stones Illustration */}
        <div className="my-4 flex items-center justify-center">
          <svg
            viewBox="0 0 260 185"
            className="h-36 w-full max-w-[240px] drop-shadow-md"
            role="img"
            aria-label="সাতচাড়া (Seven Stones) মাটির সাতটি চাড়ার স্তূপ"
          >
            {/* Warm sunlight halo */}
            <circle cx="130" cy="86" r="68" fill="#FBBF24" opacity="0.16" />
            <circle cx="196" cy="40" r="18" fill="#FBBF24" opacity="0.88" />

            {/* Courtyard oval ground */}
            <ellipse cx="130" cy="154" rx="108" ry="20" fill="#DCB482" />
            <ellipse cx="130" cy="152" rx="74" ry="11" fill="#BA8B57" opacity="0.5" />

            {/* Flying rubber ball hint */}
            <circle cx="52" cy="74" r="11" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2.5" />
            <path
              d="M20 82 Q34 78 40 76"
              stroke="#FEF3C7"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="4 4"
            />

            {/* 7 Stacked Terracotta Clay Stones */}
            <g>
              <rect x="82" y="136" width="96" height="14" rx="6" fill="#9F3E20" stroke="#5E210F" strokeWidth="2" />
              <rect x="88" y="123" width="84" height="13" rx="6" fill="#B84A27" stroke="#5E210F" strokeWidth="2" />
              <rect x="94" y="110" width="72" height="13" rx="6" fill="#C2522D" stroke="#5E210F" strokeWidth="2" />
              <rect x="100" y="98" width="60" height="12" rx="5.5" fill="#AC4524" stroke="#5E210F" strokeWidth="2" />
              <rect x="106" y="86" width="48" height="12" rx="5.5" fill="#D25F38" stroke="#5E210F" strokeWidth="2" />
              <rect x="112" y="75" width="36" height="11" rx="5" fill="#9F3E20" stroke="#5E210F" strokeWidth="2" />
              <rect x="118" y="64" width="24" height="11" rx="5" fill="#E0754F" stroke="#5E210F" strokeWidth="2" />
            </g>
          </svg>
        </div>

        <div className="flex items-center justify-between text-xs text-paddy-100/90">
          <span>ঐতিহ্যবাহী নাম: সাতচাড়া / পিট্টু</span>
          <span>৭টি মাটির চাড়া</span>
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
              ({game.nameEn})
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
                <strong className="text-soil-900">নিশানা ও ছোড়া:</strong> সঠিক কোণ ও শক্তি নিয়ে সাতটি চাড়া ভাঙার উত্তেজনা।
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-100 text-[11px] font-bold text-terracotta-700">
                ২
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">দ্রুত পুনর্গঠন:</strong> প্রতিপক্ষের বল এড়িয়ে সাতটি চাড়া আবার সাজিয়ে তোলার চ্যালেঞ্জ।
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5 border-t border-cream-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={onPlayNow}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-terracotta-600 to-marigold-600 px-6 py-3 text-sm font-bold text-white shadow-md shadow-terracotta-700/20 transition hover:from-terracotta-700 hover:to-terracotta-600 active:scale-[0.99] sm:text-base"
          >
            <span>▶ এখনই খেলুন</span>
          </button>

          <p className="text-center text-xs text-soil-500 sm:text-right">
            একক-খেলোয়াড় • ডেস্কটপ ও মোবাইল
          </p>
        </div>
      </div>
    </article>
  );
}
