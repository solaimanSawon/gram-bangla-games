import type { GameSummary } from '@gram-bangla/shared';

interface LudoCardProps {
  game: GameSummary;
  onPlayNow: () => void;
  onPlayOnline: () => void;
}

export function LudoCard({ game, onPlayNow, onPlayOnline }: LudoCardProps) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-lg shadow-soil-900/5">
      {/* Illustrated Classic Cross-Shaped Ludo Board */}
      <div className="relative flex min-h-56 flex-col justify-between overflow-hidden bg-gradient-to-br from-[#1e3a8a] via-[#1f5c35] to-[#b45309] p-6 text-white">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-marigold-400 px-3 py-1 text-xs font-bold text-paddy-950">
            নতুন খেলা • ৫ম গেম
          </span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-semibold text-cream-50 backdrop-blur-xs">
            ১–৩ এআই + ২ জন
          </span>
        </div>

        {/* Mini Classic Ludo SVG Artwork */}
        <div className="my-4 flex items-center justify-center">
          <svg
            viewBox="0 0 220 155"
            className="h-36 w-full max-w-[220px] drop-shadow-md"
            role="img"
            aria-label="লুডু — ৪ রঙের ক্লাসিক ক্রস বোর্ড ও ছক্কা"
          >
            <rect
              x="44"
              y="12"
              width="132"
              height="132"
              rx="14"
              fill="#FCF9F2"
              stroke="#574536"
              strokeWidth="3.5"
            />
            {/* 4 Corner Bases */}
            <rect x="48" y="16" width="48" height="48" rx="8" fill="#DC2626" />
            <rect x="124" y="16" width="48" height="48" rx="8" fill="#16A34A" />
            <rect x="124" y="92" width="48" height="48" rx="8" fill="#EAB308" />
            <rect x="48" y="92" width="48" height="48" rx="8" fill="#2563EB" />

            {/* White inner base yards */}
            <rect x="56" y="24" width="32" height="32" rx="6" fill="#FCF9F2" />
            <rect x="132" y="24" width="32" height="32" rx="6" fill="#FCF9F2" />
            <rect x="132" y="100" width="32" height="32" rx="6" fill="#FCF9F2" />
            <rect x="56" y="100" width="32" height="32" rx="6" fill="#FCF9F2" />

            {/* Home columns */}
            <rect x="56" y="73" width="40" height="10" fill="#DC2626" opacity="0.88" />
            <rect x="105" y="24" width="10" height="40" fill="#16A34A" opacity="0.88" />
            <rect x="124" y="73" width="40" height="10" fill="#EAB308" opacity="0.88" />
            <rect x="105" y="92" width="10" height="40" fill="#2563EB" opacity="0.88" />

            {/* Center 4 triangles */}
            <polygon points="96,64 96,92 110,78" fill="#DC2626" />
            <polygon points="96,64 124,64 110,78" fill="#16A34A" />
            <polygon points="124,64 124,92 110,78" fill="#EAB308" />
            <polygon points="96,92 124,92 110,78" fill="#2563EB" />
            <circle cx="110" cy="78" r="6" fill="#FCF9F2" stroke="#92400E" strokeWidth="1.4" />

            {/* Mini tokens in bases */}
            {[
              [65, 33, '#DC2626'],
              [79, 47, '#DC2626'],
              [141, 33, '#16A34A'],
              [155, 47, '#16A34A'],
              [141, 109, '#EAB308'],
              [155, 123, '#EAB308'],
              [65, 109, '#2563EB'],
              [79, 123, '#2563EB'],
            ].map(([cx, cy, fill], i) => (
              <circle
                key={i}
                cx={cx as number}
                cy={cy as number}
                r="4.8"
                fill={fill as string}
                stroke="#FFFFFF"
                strokeWidth="1.2"
              />
            ))}

            {/* Small die badge bottom-right */}
            <g transform="translate(166, 108)">
              <rect x="0" y="0" width="28" height="28" rx="6" fill="#FFFFFF" stroke="#92400E" strokeWidth="2" />
              <circle cx="8" cy="8" r="2.2" fill="#DC2626" />
              <circle cx="20" cy="8" r="2.2" fill="#DC2626" />
              <circle cx="8" cy="14" r="2.2" fill="#DC2626" />
              <circle cx="20" cy="14" r="2.2" fill="#DC2626" />
              <circle cx="8" cy="20" r="2.2" fill="#DC2626" />
              <circle cx="20" cy="20" r="2.2" fill="#DC2626" />
            </g>
          </svg>
        </div>

        <div className="flex items-center justify-between text-xs text-cream-100/90">
          <span>৫২ ঘরের ট্র্যাক • ৮টি নিরাপদ ঘর</span>
          <span>র‍্যাংকিং ও স্মার্ট এআই</span>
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
              (Ludo)
            </span>
          </h3>

          <p className="mt-1.5 text-sm font-semibold text-soil-900 sm:text-base">
            {game.subtitleBn}
          </p>

          <p className="mt-2.5 text-sm leading-relaxed text-soil-700">{game.descriptionBn}</p>

          <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-2xl border border-cream-200/80 bg-cream-50 p-3.5 sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-marigold-100 text-[11px] font-bold text-soil-900">
                🎲
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">ছক্কা ও অতিরিক্ত চাল:</strong> ৬, শিকার বা ঘরে
                পৌঁছালে অতিরিক্ত চাল; ৩ বার ৬ হলে বাতিল।
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-paddy-100 text-[11px] font-bold text-paddy-800">
                ★
              </span>
              <p className="text-xs leading-relaxed text-soil-700">
                <strong className="text-soil-900">নিরাপদ ঘর:</strong> শুরুর ৪টি ও তারকা চিহ্নিত
                ৪টি ঘরে কোনো গুটি কাটা যায় না।
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 border-t border-cream-200/70 pt-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onPlayNow}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-marigold-600 to-paddy-800 px-5 py-3 text-sm font-bold text-white shadow-md shadow-soil-900/20 transition hover:from-terracotta-600 hover:to-paddy-900 active:scale-[0.99]"
            >
              <span>▶ এখনই খেলুন</span>
            </button>
            <button
              type="button"
              data-testid="ludo-card-online-btn"
              onClick={onPlayOnline}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-2 border-paddy-700 bg-paddy-50 px-4 py-3 text-sm font-extrabold text-paddy-900 transition hover:bg-paddy-100 active:scale-[0.99]"
            >
              <span>🌐 অনলাইনে খেলুন</span>
            </button>
          </div>

          <p className="text-center text-xs text-soil-500">
            ১–৩ এআই • ২ জন (একই ডিভাইস) • ২–৪ জন অনলাইন রুম
          </p>
        </div>
      </div>
    </article>
  );
}
