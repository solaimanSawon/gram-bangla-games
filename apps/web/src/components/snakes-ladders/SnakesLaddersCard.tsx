import type { GameSummary } from '@gram-bangla/shared';

interface SnakesLaddersCardProps {
  game: GameSummary;
  onPlayNow: () => void;
  onPlayOnline: () => void;
}

export function SnakesLaddersCard({ game, onPlayNow, onPlayOnline }: SnakesLaddersCardProps) {
  return (
    <article
      data-testid="sl-card"
      className="flex h-full flex-col overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5"
    >
      {/* Illustrated Snakes & Ladders Artwork */}
      <div className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-gradient-to-br from-paddy-950 via-paddy-800 to-[#2e6b3f] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
            নতুন খেলা • ৭ম গেম
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
            এআই + ২ জন + অনলাইন
          </span>
        </div>

        <div className="my-4 flex items-center justify-center">
          <svg
            viewBox="0 0 180 180"
            className="h-36 w-36 drop-shadow-lg"
            role="img"
            aria-label="সাপ-লুডু — ১০০ ঘরের সাপ ও মই বোর্ড"
          >
            <rect x="8" y="8" width="164" height="164" rx="14" fill="#fffaf0" stroke="#78350f" strokeWidth="5" />
            {/* 4x4 stylized preview grid */}
            {[0, 1, 2, 3].map((r) =>
              [0, 1, 2, 3].map((c) => (
                <rect
                  key={`${r}-${c}`}
                  x={14 + c * 38}
                  y={14 + r * 38}
                  width="38"
                  height="38"
                  fill={(r + c) % 2 === 0 ? '#fef3d8' : '#e5f5df'}
                  stroke="#d4bc94"
                  strokeWidth="1.2"
                />
              )),
            )}
            {/* Gold 100 square */}
            <rect x="14" y="14" width="38" height="38" fill="#fde047" stroke="#b45309" strokeWidth="1.5" />
            <text x="33" y="38" fontSize="14" fontWeight="900" fill="#78350f" textAnchor="middle">
              ১০০
            </text>

            {/* Bamboo Ladder */}
            <g stroke="#92400e" strokeWidth="3.5" strokeLinecap="round">
              <line x1="56" y1="148" x2="102" y2="56" />
              <line x1="68" y1="154" x2="114" y2="62" />
              <line x1="64" y1="132" x2="76" y2="138" strokeWidth="2.8" />
              <line x1="74" y1="112" x2="86" y2="118" strokeWidth="2.8" />
              <line x1="84" y1="92" x2="96" y2="98" strokeWidth="2.8" />
              <line x1="94" y1="72" x2="106" y2="78" strokeWidth="2.8" />
            </g>

            {/* Red Curved Snake */}
            <path
              d="M 142 36 C 110 62, 165 98, 126 146"
              fill="none"
              stroke="#dc2626"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path
              d="M 142 36 C 110 62, 165 98, 126 146"
              fill="none"
              stroke="#fef08a"
              strokeWidth="2.5"
              strokeDasharray="3 8"
              strokeLinecap="round"
            />
            <circle cx="142" cy="36" r="7" fill="#991b1b" stroke="#fff" strokeWidth="1.5" />
            <circle cx="140" cy="34" r="1.6" fill="#fff" />
            <circle cx="144" cy="34" r="1.6" fill="#fff" />

            {/* Player Pawns */}
            <circle cx="33" cy="148" r="8" fill="#dc2626" stroke="#fff" strokeWidth="2" />
            <circle cx="108" cy="60" r="8" fill="#2563eb" stroke="#fff" strokeWidth="2" />
          </svg>
        </div>

        <div className="flex items-center justify-between text-xs text-cream-100/90">
          <span>৮টি মই • ৮টি সাপ</span>
          <span>২–৪ জন অনলাইন রুম</span>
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
                🪜
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">মই ও ছক্কা:</strong> মই বেয়ে লাফিয়ে উঠুন; ৬
                তুললে অতিরিক্ত চাল (টানা ৩ বার ৬ হলে বাতিল)।
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta-100 text-[11px] font-bold text-terracotta-700">
                🐍
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">৯৯-এর সাপ:</strong> শেষ মুহূর্তের সাপ এড়িয়ে
                ঠিক ১০০ ঘরে পৌঁছান!
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5 border-t border-cream-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="sl-play-btn"
              onClick={onPlayNow}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 px-5 py-3 text-sm font-bold text-white shadow-md shadow-paddy-900/20 transition hover:from-paddy-900 hover:to-paddy-800 active:scale-[0.99]"
            >
              <span>▶ এখনই খেলুন</span>
            </button>
            <button
              type="button"
              data-testid="sl-online-btn"
              onClick={onPlayOnline}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-paddy-600/40 bg-paddy-50 px-4 py-3 text-sm font-bold text-paddy-900 transition hover:bg-paddy-100 active:scale-[0.99]"
            >
              <span>🌐 অনলাইনে খেলুন</span>
            </button>
          </div>

          <p className="text-center text-xs text-soil-500 sm:text-right">
            ১–৩ এআই • ২ জন • ২–৪ জন অনলাইন
          </p>
        </div>
      </div>
    </article>
  );
}
