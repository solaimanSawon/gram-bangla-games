import { APP_META } from '@gram-bangla/shared';
import { useServerHealth } from '../hooks/useServerHealth';

export function Header() {
  const health = useServerHealth();

  return (
    <header className="sticky top-0 z-30 border-b border-cream-200/80 bg-cream-50/90 backdrop-blur-md">
      <div className="gamcha-accent h-1.5 w-full" aria-hidden="true" />
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <a href="#top" className="flex items-center gap-2.5 focus:outline-none">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-paddy-800 to-paddy-600 shadow-sm ring-2 ring-marigold-400/50">
            <svg
              viewBox="0 0 36 36"
              className="h-6 w-6"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="24" cy="11" r="4.5" fill="#FBBF24" />
              <path
                d="M5 24C10 18.5 16 17.5 23 20C27 21.4 30 22.8 32 24V29H5V24Z"
                fill="#A7F3D0"
                fillOpacity="0.35"
              />
              <rect x="11" y="23" width="14" height="3.2" rx="1.6" fill="#DC6843" />
              <rect x="13" y="19" width="10" height="3" rx="1.5" fill="#F59E0B" />
              <rect x="15" y="15.2" width="6" height="2.8" rx="1.4" fill="#FCE9E1" />
            </svg>
          </div>
          <div className="leading-tight">
            <span className="block font-display text-lg font-bold tracking-tight text-paddy-950 sm:text-xl">
              {APP_META.brandBn}
            </span>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-terracotta-700">
              {APP_META.brandEn}
            </span>
          </div>
        </a>

        <nav className="hidden items-center gap-6 text-sm font-semibold text-soil-700 md:flex">
          <a href="#featured-game" className="transition hover:text-paddy-800">
            সাতচাড়া ও কলম টোক্কা
          </a>
          <a href="#coming-soon" className="transition hover:text-paddy-800">
            আসন্ন খেলাসমূহ
          </a>
        </nav>

        <div
          className="inline-flex items-center gap-2 rounded-full border border-cream-200 bg-white px-3 py-1.5 text-xs font-semibold shadow-2xs"
          title="Backend API Health Status"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              health.kind === 'online'
                ? 'bg-paddy-600'
                : health.kind === 'loading'
                  ? 'animate-pulse bg-marigold-500'
                  : 'bg-terracotta-500'
            }`}
          />
          <span className="text-soil-700">
            {health.kind === 'online'
              ? 'সার্ভার সচল'
              : health.kind === 'loading'
                ? 'যাচাই চলছে...'
                : 'অফলাইন মোড'}
          </span>
        </div>
      </div>
    </header>
  );
}
