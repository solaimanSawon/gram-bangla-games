import type { GameSummary } from '@gram-bangla/shared';

interface PenFightCardProps {
  game: GameSummary;
  onPlayNow: () => void;
  onPlayOnline: () => void;
}

export function PenFightCard({ game, onPlayNow, onPlayOnline }: PenFightCardProps) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5">
      {/* Illustrated School Desk Pen Fight Artwork */}
      <div className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-gradient-to-br from-soil-900 via-[#593c23] to-[#87582e] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
            নতুন খেলা • ২য় গেম
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
            এআই + ২ জন
          </span>
        </div>

        {/* Stylized Wooden Desk + Two Pens + Eraser */}
        <div className="my-4 flex items-center justify-center">
          <svg
            viewBox="0 0 280 155"
            className="h-36 w-full max-w-[270px] drop-shadow-md"
            role="img"
            aria-label="কলম টোক্কা — কাঠের ডেস্কে নীল ও লাল কলমের লড়াই"
          >
            {/* Wooden desk surface */}
            <rect
              x="16"
              y="18"
              width="248"
              height="120"
              rx="14"
              fill="#CCA26C"
              stroke="#7A5029"
              strokeWidth="4"
            />
            <rect
              x="28"
              y="30"
              width="224"
              height="96"
              rx="8"
              fill="none"
              stroke="#78350F"
              strokeOpacity="0.35"
              strokeWidth="1.5"
              strokeDasharray="6 5"
            />
            <line
              x1="140"
              y1="30"
              x2="140"
              y2="126"
              stroke="#583416"
              strokeOpacity="0.22"
              strokeWidth="1.5"
              strokeDasharray="5 5"
            />

            {/* Center Rubber Eraser */}
            <g transform="translate(124, 67)">
              <rect x="0" y="0" width="32" height="18" rx="4" fill="#F1F5F9" stroke="#475569" strokeWidth="1.5" />
              <rect x="20" y="0" width="12" height="18" rx="3" fill="#2563EB" />
            </g>

            {/* Blue Pen (Player 1) */}
            <g transform="translate(76, 86) rotate(-18)">
              <rect x="-46" y="-7" width="24" height="14" rx="5" fill="#2563EB" />
              <rect x="-24" y="-6" width="44" height="12" fill="#E2E8F0" />
              <rect x="-20" y="-2.5" width="38" height="5" fill="#2563EB" />
              <rect x="18" y="-6.5" width="16" height="13" fill="#1E40AF" />
              <polygon points="34,-6 48,0 34,6" fill="#CBD5E1" />
            </g>

            {/* Red Pen (Player 2 / AI) */}
            <g transform="translate(202, 68) rotate(162)">
              <rect x="-46" y="-7" width="24" height="14" rx="5" fill="#DC2626" />
              <rect x="-24" y="-6" width="44" height="12" fill="#E2E8F0" />
              <rect x="-20" y="-2.5" width="38" height="5" fill="#DC2626" />
              <rect x="18" y="-6.5" width="16" height="13" fill="#991B1B" />
              <polygon points="34,-6 48,0 34,6" fill="#CBD5E1" />
            </g>

            {/* Aim dashed spark */}
            <line
              x1="108"
              y1="74"
              x2="150"
              y2="58"
              stroke="#FBBF24"
              strokeWidth="2.5"
              strokeDasharray="4 4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="flex items-center justify-between text-xs text-cream-100/90">
          <span>৩টি ডেস্ক • ৩টি কলমের ধরন</span>
          <span>এজ-ক্যাচ সেভ সহ</span>
        </div>
      </div>

      {/* Content Panel */}
      <div className="flex flex-1 flex-col justify-between p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-lg bg-marigold-100 px-2.5 py-1 text-soil-900">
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
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paddy-100 text-[11px] font-bold text-paddy-800">
                ১
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">টেনে স্পিন টোক্কা:</strong> কলমের প্রান্ত ধরে
                টানলে দারুণ ঘূর্ণন হয়।
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-100 text-[11px] font-bold text-terracotta-700">
                ২
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">এজ-ক্যাচ সেভ:</strong> প্রতি রাউন্ডে ১ বার
                কিনারে আটকে বাঁচার সুযোগ।
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5 border-t border-cream-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPlayNow}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 px-5 py-3 text-sm font-bold text-white shadow-md shadow-paddy-900/20 transition hover:from-paddy-900 hover:to-paddy-800 active:scale-[0.99]"
            >
              <span>▶ এখনই খেলুন</span>
            </button>
            <button
              type="button"
              onClick={onPlayOnline}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-paddy-600/40 bg-paddy-50 px-4 py-3 text-sm font-bold text-paddy-900 transition hover:bg-paddy-100 active:scale-[0.99]"
            >
              <span>🌐 অনলাইনে খেলুন</span>
            </button>
          </div>

          <p className="text-center text-xs text-soil-500 sm:text-right">
            এআই • ২ জন • অনলাইন লবি
          </p>
        </div>
      </div>
    </article>
  );
}
