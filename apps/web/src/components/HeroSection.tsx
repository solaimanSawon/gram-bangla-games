interface HeroSectionProps {
  onPlaySevenStones: () => void;
}

export function HeroSection({ onPlaySevenStones }: HeroSectionProps) {
  return (
    <section
      id="top"
      className="relative overflow-hidden bg-gradient-to-b from-marigold-100/70 via-cream-50 to-paddy-50/80 pb-12 pt-10 sm:pb-16 sm:pt-14"
    >
      {/* Decorative golden glow */}
      <div
        className="pointer-events-none absolute -top-24 right-[-10%] h-72 w-72 rounded-full bg-marigold-400/25 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 left-[-10%] h-72 w-72 rounded-full bg-paddy-500/20 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-paddy-200 bg-paddy-100/90 px-3.5 py-1 text-xs font-semibold text-paddy-900 shadow-2xs sm:text-sm">
            <span className="inline-block h-2 w-2 rounded-full bg-terracotta-600" />
            বাংলার মাটির ঐতিহ্য • ব্রাউজার গেমিং প্ল্যাটফর্ম
          </div>

          <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight text-paddy-950 sm:text-5xl">
            গ্রামবাংলার হারানো শৈশব,
            <span className="mt-1 block text-terracotta-600">
              সবুজ মাঠের আনন্দ এখন ব্রাউজারে
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-soil-700 sm:text-lg">
            বিকেলের রোদে উঠোন আর খোলা মাঠের চিরচেনা খেলাগুলোকে আধুনিক ওয়েব প্রযুক্তিতে
            ফিরিয়ে আনছে <strong className="font-semibold text-paddy-900">GramBangla Games</strong>।
            প্রথম সংযোজন হিসেবে আসছে সবার প্রিয় <strong className="font-semibold text-terracotta-700">সাত চারা (Seven Stones)</strong>।
          </p>

          <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onPlaySevenStones}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 px-6 py-3.5 text-base font-bold text-white shadow-md shadow-paddy-900/20 transition hover:from-paddy-900 hover:to-paddy-800 active:scale-[0.99]"
            >
              <span>সাত চারা প্রিভিউ দেখুন</span>
              <span aria-hidden="true">→</span>
            </button>

            <a
              href="#coming-soon"
              className="inline-flex items-center justify-center rounded-2xl border border-cream-200 bg-white/90 px-6 py-3.5 text-base font-semibold text-soil-900 shadow-2xs transition hover:border-marigold-400 hover:bg-marigold-100/40"
            >
              আরও খেলা দেখুন
            </a>
          </div>
        </div>

        {/* Rural Bangladesh panoramic SVG landscape strip */}
        <div className="mt-10 overflow-hidden rounded-3xl border border-paddy-200/70 bg-gradient-to-b from-marigold-100/80 to-paddy-100 shadow-sm">
          <svg
            viewBox="0 0 1200 180"
            className="h-28 w-full object-cover sm:h-36"
            preserveAspectRatio="xMidYMax slice"
            aria-label="সবুজ ধানক্ষেত ও গ্রামবাংলার বিকেলের দৃশ্য"
            role="img"
          >
            <defs>
              <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FEF3C7" />
                <stop offset="100%" stopColor="#FDE68A" />
              </linearGradient>
              <linearGradient id="fieldBack" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#369156" />
                <stop offset="100%" stopColor="#1F5C35" />
              </linearGradient>
              <linearGradient id="fieldFront" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4CA96A" />
                <stop offset="100%" stopColor="#287544" />
              </linearGradient>
            </defs>

            <rect width="1200" height="180" fill="url(#skyGrad)" />
            <circle cx="960" cy="54" r="32" fill="#F59E0B" opacity="0.9" />
            <circle cx="960" cy="54" r="48" fill="#FBBF24" opacity="0.28" />

            {/* Soft distant trees */}
            <path
              d="M0 124 Q80 96 170 116 T350 112 T540 118 T760 108 T980 116 T1200 110 V180 H0 Z"
              fill="#287544"
              opacity="0.4"
            />

            {/* Village hut silhouette */}
            <g transform="translate(210, 74)">
              <polygon points="0,30 34,8 68,30" fill="#9F3E20" />
              <rect x="8" y="30" width="52" height="24" fill="#D9A773" />
              <rect x="27" y="38" width="14" height="16" rx="2" fill="#574536" />
            </g>

            {/* Palm tree */}
            <g transform="translate(300, 48)">
              <path d="M12 72 Q15 40 20 12" stroke="#574536" strokeWidth="4" fill="none" />
              <path d="M20 12 Q4 6 0 18" stroke="#1F5C35" strokeWidth="3.5" fill="none" />
              <path d="M20 12 Q34 4 42 15" stroke="#1F5C35" strokeWidth="3.5" fill="none" />
              <path d="M20 12 Q16 0 28 2" stroke="#287544" strokeWidth="3.5" fill="none" />
              <path d="M20 12 Q8 22 4 30" stroke="#287544" strokeWidth="3" fill="none" />
            </g>

            {/* Rolling green paddy fields */}
            <path
              d="M0 126 Q240 94 520 122 T1200 116 V180 H0 Z"
              fill="url(#fieldBack)"
            />
            <path
              d="M0 144 Q320 118 680 146 T1200 134 V180 H0 Z"
              fill="url(#fieldFront)"
            />
            {/* Warm earthen village trail */}
            <path
              d="M520 180 Q595 154 645 138 Q670 130 690 128 Q660 144 640 180 Z"
              fill="#E7C294"
              opacity="0.85"
            />
          </svg>
        </div>
      </div>
    </section>
  );
}
