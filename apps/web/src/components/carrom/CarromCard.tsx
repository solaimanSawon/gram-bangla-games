import type { GameSummary } from '@gram-bangla/shared';

interface CarromCardProps {
  game: GameSummary;
  onPlayNow: () => void;
  onPlayOnline: () => void;
}

export function CarromCard({ game, onPlayNow, onPlayOnline }: CarromCardProps) {
  return (
    <article
      data-testid="carrom-card"
      className="flex h-full flex-col overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5"
    >
      {/* Illustrated Traditional Wooden Carrom Board Artwork */}
      <div className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-gradient-to-br from-[#3b1c10] via-[#5c2c18] to-[#844225] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
            নতুন খেলা • ৬ষ্ঠ গেম
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
            এআই (৩ লেভেল) + ২ জন
          </span>
        </div>

        {/* Stylized Wooden Carrom Board SVG */}
        <div className="my-4 flex items-center justify-center">
          <svg
            viewBox="0 0 180 180"
            className="h-36 w-36 drop-shadow-lg"
            role="img"
            aria-label="ক্যারাম — কাঠের বোর্ডে সাদা ও কালো গুটি এবং লাল রানি"
          >
            {/* Outer Rosewood Frame */}
            <rect
              x="6"
              y="6"
              width="168"
              height="168"
              rx="16"
              fill="#3d1e11"
              stroke="#c89b54"
              strokeWidth="2.5"
            />
            {/* Playing Surface */}
            <rect x="20" y="20" width="140" height="140" rx="6" fill="#f2dfb8" stroke="#6c3a1f" strokeWidth="1.5" />

            {/* 4 Corner Pockets */}
            <circle cx="30" cy="30" r="8.5" fill="#17110d" stroke="#5c331c" strokeWidth="1.5" />
            <circle cx="150" cy="30" r="8.5" fill="#17110d" stroke="#5c331c" strokeWidth="1.5" />
            <circle cx="30" cy="150" r="8.5" fill="#17110d" stroke="#5c331c" strokeWidth="1.5" />
            <circle cx="150" cy="150" r="8.5" fill="#17110d" stroke="#5c331c" strokeWidth="1.5" />

            {/* Diagonal Foul Arrows */}
            <line x1="40" y1="40" x2="64" y2="64" stroke="#6c3a1f" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="140" y1="40" x2="116" y2="64" stroke="#6c3a1f" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="40" y1="140" x2="64" y2="116" stroke="#6c3a1f" strokeOpacity="0.45" strokeWidth="1.2" />
            <line x1="140" y1="140" x2="116" y2="116" stroke="#6c3a1f" strokeOpacity="0.45" strokeWidth="1.2" />

            {/* Top & Bottom Baselines */}
            <line x1="46" y1="39" x2="134" y2="39" stroke="#3e2315" strokeWidth="1.4" />
            <line x1="46" y1="45" x2="134" y2="45" stroke="#3e2315" strokeWidth="1.4" />
            <circle cx="46" cy="42" r="3.5" fill="#c0392b" />
            <circle cx="134" cy="42" r="3.5" fill="#c0392b" />

            <line x1="46" y1="135" x2="134" y2="135" stroke="#3e2315" strokeWidth="1.4" />
            <line x1="46" y1="141" x2="134" y2="141" stroke="#3e2315" strokeWidth="1.4" />
            <circle cx="46" cy="138" r="3.5" fill="#c0392b" />
            <circle cx="134" cy="138" r="3.5" fill="#c0392b" />

            {/* Center Circle */}
            <circle cx="90" cy="90" r="24" fill="none" stroke="#3e2315" strokeWidth="1.4" />
            <circle cx="90" cy="90" r="21" fill="none" stroke="#b43b30" strokeOpacity="0.55" strokeWidth="0.9" />

            {/* Center Coins Cluster (Red Queen + White & Black coins) */}
            <circle cx="90" cy="90" r="6" fill="#d11a47" stroke="#650d26" strokeWidth="1" />
            <circle cx="102" cy="90" r="5.5" fill="#fffaf0" stroke="#9a7f54" strokeWidth="1" />
            <circle cx="78" cy="90" r="5.5" fill="#23272f" stroke="#090b0e" strokeWidth="1" />
            <circle cx="96" cy="79.5" r="5.5" fill="#23272f" stroke="#090b0e" strokeWidth="1" />
            <circle cx="84" cy="79.5" r="5.5" fill="#fffaf0" stroke="#9a7f54" strokeWidth="1" />
            <circle cx="96" cy="100.5" r="5.5" fill="#fffaf0" stroke="#9a7f54" strokeWidth="1" />
            <circle cx="84" cy="100.5" r="5.5" fill="#23272f" stroke="#090b0e" strokeWidth="1" />

            {/* Striker + Aim Line */}
            <line
              x1="78"
              y1="138"
              x2="88"
              y2="106"
              stroke="#15803d"
              strokeWidth="2"
              strokeDasharray="3.5 3"
              strokeLinecap="round"
            />
            <circle cx="78" cy="138" r="7.5" fill="#ffffff" stroke="#15803d" strokeWidth="2" />
            <circle cx="78" cy="138" r="3" fill="#15803d" />
          </svg>
        </div>

        <div className="flex items-center justify-between text-xs text-cream-100/90">
          <span>৯ সাদা • ৯ কালো • ১ রানি</span>
          <span>বেস্ট-অব-৩ বোর্ড</span>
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
              ({game.nameEn})
            </span>
          </h3>

          <p className="mt-1.5 text-sm font-semibold text-soil-900 sm:text-base">
            {game.subtitleBn}
          </p>

          <p className="mt-2.5 text-sm leading-relaxed text-soil-700">{game.descriptionBn}</p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-2xl border border-cream-200/80 bg-cream-50 p-3.5 sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-100 text-[11px] font-bold text-terracotta-700">
                👑
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">রানি ঢাকা (+৫০):</strong> রানি ফেলার পরের শটে
                নিজের গুটি ফেললেই ৫০ পয়েন্ট।
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paddy-100 text-[11px] font-bold text-paddy-800">
                🎯
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">নিখুঁত ফিজিক্স:</strong> স্ট্রাইকার স্লাইডার ও
                টেনে নিশানা — ডেস্কটপ ও মোবাইলে।
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5 border-t border-cream-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="carrom-play-btn"
              onClick={onPlayNow}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 px-5 py-3 text-sm font-bold text-white shadow-md shadow-paddy-900/20 transition hover:from-paddy-900 hover:to-paddy-800 active:scale-[0.99]"
            >
              <span>▶ এখনই খেলুন</span>
            </button>
            <button
              type="button"
              data-testid="carrom-online-btn"
              onClick={onPlayOnline}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-paddy-600/40 bg-paddy-50 px-4 py-3 text-sm font-bold text-paddy-900 transition hover:bg-paddy-100 active:scale-[0.99]"
            >
              <span>🌐 অনলাইনে খেলুন</span>
            </button>
          </div>

          <p className="text-center text-xs text-soil-500 sm:text-right">
            এআই • ২ জন • অনলাইন ২ জন
          </p>
        </div>
      </div>
    </article>
  );
}
