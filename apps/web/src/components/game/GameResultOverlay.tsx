import { formatTimeBn, toBanglaDigits } from '../../game/seven-stones/formatBn';
import type { GameHudSnapshot } from '../../game/seven-stones/types';

interface GameResultOverlayProps {
  hud: GameHudSnapshot;
  onRestart: () => void;
  onClose: () => void;
}

export function GameResultOverlay({ hud, onRestart, onClose }: GameResultOverlayProps) {
  if (hud.phase !== 'WON' && hud.phase !== 'LOST') {
    return null;
  }

  const isWin = hud.phase === 'WON';

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-paddy-950/75 p-4 backdrop-blur-xs"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-md rounded-3xl border border-cream-200 bg-cream-50 p-6 text-center shadow-2xl">
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-3xl shadow-sm ${
            isWin ? 'bg-paddy-100 text-paddy-800' : 'bg-terracotta-100 text-terracotta-700'
          }`}
          aria-hidden="true"
        >
          {isWin ? '🏆' : '🎯'}
        </div>

        <h4
          className={`mt-3 font-display text-2xl font-extrabold sm:text-3xl ${
            isWin ? 'text-paddy-900' : 'text-terracotta-700'
          }`}
        >
          {isWin ? 'অভিনন্দন! আপনি জিতেছেন!' : 'খেলা শেষ — আবার চেষ্টা করুন'}
        </h4>

        <p className="mt-1.5 text-sm text-soil-700">{hud.statusMessageBn}</p>

        <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-2xl border border-cream-200 bg-white p-3.5">
          <div>
            <p className="text-[11px] font-semibold text-soil-500">ব্যবহৃত সময়</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-paddy-950">
              {formatTimeBn(hud.timeUsedSeconds)}
            </p>
          </div>
          <div className="border-x border-cream-200">
            <p className="text-[11px] font-semibold text-soil-500">চাড়া সাজানো</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-paddy-800">
              {toBanglaDigits(hud.stonesRebuilt)}/{toBanglaDigits(hud.totalStones)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-soil-500">বাকি জীবন</p>
            <p className="mt-0.5 font-display text-lg font-extrabold text-terracotta-600">
              {toBanglaDigits(hud.lives)}/{toBanglaDigits(hud.maxLives)}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onRestart}
            className="flex-1 cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800 active:scale-[0.99]"
          >
            ↻ আবার খেলুন
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-2xl border border-cream-200 bg-white px-5 py-3 text-sm font-semibold text-soil-800 transition hover:bg-cream-100"
          >
            হোমপেজে ফিরুন
          </button>
        </div>
      </div>
    </div>
  );
}
