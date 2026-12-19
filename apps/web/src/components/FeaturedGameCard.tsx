import type { GameSummary } from '@gram-bangla/shared';

interface FeaturedGameCardProps {
  game: GameSummary;
  onPlayNow: () => void;
}

export function FeaturedGameCard({ game, onPlayNow }: FeaturedGameCardProps) {
  return (
    <section id="featured-game" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-terracotta-100 px-3 py-1 text-xs font-bold text-terracotta-700">
            ★ প্রথম ফিচার্ড গেম
          </span>
          <h2 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
            আজকের মূল আকর্ষণ
          </h2>
        </div>
        <p className="text-sm text-soil-500">
          একক-খেলোয়াড় প্রোটোটাইপ • Phaser 3 ইঞ্জিন
        </p>
      </div>

      <article className="overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Illustrated Rural Sat Chara Artwork Panel */}
          <div className="relative flex min-h-64 flex-col justify-between overflow-hidden bg-gradient-to-br from-paddy-900 via-paddy-800 to-paddy-700 p-6 text-white lg:col-span-5 lg:min-h-[340px] lg:p-8">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
                Featured • ফ্ল্যাগশিপ
              </span>
              <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
                Phaser 3 Ready
              </span>
            </div>

            {/* Stylized Seven Stones Illustration */}
            <div className="my-6 flex items-center justify-center">
              <svg
                viewBox="0 0 260 185"
                className="h-44 w-full max-w-[260px] drop-shadow-md"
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
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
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

              <h3 className="mt-4 font-display text-3xl font-extrabold text-paddy-950 sm:text-4xl">
                {game.nameBn}
                <span className="ml-2 block text-lg font-semibold text-terracotta-600 sm:inline sm:text-xl">
                  ({game.nameEn})
                </span>
              </h3>

              <p className="mt-2 text-base font-semibold text-soil-900">
                {game.subtitleBn}
              </p>

              <p className="mt-3 text-sm leading-relaxed text-soil-700 sm:text-base">
                {game.descriptionBn}
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-cream-200/80 bg-cream-50 p-4 sm:grid-cols-2">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-paddy-100 text-xs font-bold text-paddy-800">
                    ১
                  </span>
                  <p className="text-xs leading-relaxed text-soil-700 sm:text-sm">
                    <strong className="text-soil-900">নিশানা ও ছোড়া:</strong> সঠিক কোণ ও শক্তি নিয়ে সাতটি চাড়া ভাঙার উত্তেজনা।
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-terracotta-100 text-xs font-bold text-terracotta-700">
                    ২
                  </span>
                  <p className="text-xs leading-relaxed text-soil-700 sm:text-sm">
                    <strong className="text-soil-900">দ্রুত পুনর্গঠন:</strong> প্রতিপক্ষের বল এড়িয়ে সাতটি চাড়া আবার সাজিয়ে তোলার চ্যালেঞ্জ।
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 border-t border-cream-200/70 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={onPlayNow}
                className="inline-flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-terracotta-600 to-marigold-600 px-7 py-3.5 text-base font-bold text-white shadow-md shadow-terracotta-700/20 transition hover:from-terracotta-700 hover:to-terracotta-600 active:scale-[0.99]"
              >
                <span>▶ এখনই খেলুন</span>
                <span className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-semibold">
                  Play Now
                </span>
              </button>

              <p className="text-center text-xs text-soil-500 sm:text-right">
                একক-খেলোয়াড় সাতচাড়া খেলুন • ডেস্কটপ ও মোবাইল
              </p>
            </div>
          </div>
        </div>
      </article>
    </section>
  );
}
