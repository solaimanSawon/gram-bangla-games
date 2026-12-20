import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  DRAW_NO_CAPTURE_PLIES,
  countPieces,
  type GameMode,
  type SholoGutiState,
} from '../../games/sholo-guti';

interface SholoGutiHudProps {
  state: SholoGutiState;
  mode: GameMode;
  aiThinking: boolean;
  onEndChain: () => void;
}

export function SholoGutiHud({ state, mode, aiThinking, onEndChain }: SholoGutiHudProps) {
  const bottomRemaining = countPieces(state.board, 'bottom');
  const topRemaining = countPieces(state.board, 'top');
  const topLabel = mode === 'ai' ? 'এআই বট (কালো)' : 'খেলোয়াড় ২ (কালো)';
  const isPlaying = state.status === 'playing';
  const bottomActive = isPlaying && state.turn === 'bottom';
  const topActive = isPlaying && state.turn === 'top';

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {/* Bottom Player (Red) */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
            bottomActive
              ? 'border-red-600 bg-red-50/80 shadow-xs ring-2 ring-red-400/45'
              : 'border-cream-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="h-7 w-7 shrink-0 rounded-full border-2 border-amber-200 bg-gradient-to-br from-red-400 via-red-600 to-red-900 shadow-xs"
              aria-hidden="true"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-red-950">খেলোয়াড় ১ (লাল)</span>
                {bottomActive && (
                  <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    চাল
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-soil-600">
                বাকি: <strong className="text-paddy-950">{toBanglaDigits(bottomRemaining)}</strong> •
                কাটা: <strong className="text-terracotta-700">{toBanglaDigits(state.capturedBy.bottom)}</strong>
              </p>
            </div>
          </div>

          <span className="font-display text-2xl font-extrabold text-red-800">
            {toBanglaDigits(bottomRemaining)}
          </span>
        </div>

        {/* Top Player / AI (Black) */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
            topActive
              ? 'border-soil-900 bg-cream-100 shadow-xs ring-2 ring-soil-700/35'
              : 'border-cream-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="h-7 w-7 shrink-0 rounded-full border-2 border-amber-200 bg-gradient-to-br from-slate-500 via-slate-800 to-slate-950 shadow-xs"
              aria-hidden="true"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-soil-900">{topLabel}</span>
                {topActive && (
                  <span className="rounded-md bg-soil-900 px-1.5 py-0.5 text-[10px] font-bold text-cream-50">
                    {aiThinking ? 'ভাবছে...' : 'চাল'}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-soil-600">
                বাকি: <strong className="text-paddy-950">{toBanglaDigits(topRemaining)}</strong> •
                কাটা: <strong className="text-terracotta-700">{toBanglaDigits(state.capturedBy.top)}</strong>
              </p>
            </div>
          </div>

          <span className="font-display text-2xl font-extrabold text-soil-900">
            {toBanglaDigits(topRemaining)}
          </span>
        </div>
      </div>

      {/* Turn guidance / Capture chain control bar */}
      {state.activeChain ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-marigold-500 bg-marigold-100/90 px-3.5 py-2.5 text-xs font-bold text-soil-900 sm:text-sm">
          <span>
            ⚡ চেইন ক্যাপচার চালু আছে! আরেকটি গুটি কাটুন অথবা চাল শেষ করুন।
          </span>
          <button
            type="button"
            onClick={onEndChain}
            className="cursor-pointer rounded-xl bg-paddy-800 px-4 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-paddy-900 sm:text-sm"
          >
            ✓ চাল শেষ
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paddy-200/80 bg-paddy-50 px-3.5 py-2 text-xs font-semibold text-paddy-950">
          <span>
            {state.status === 'playing'
              ? aiThinking
                ? 'এআই বট সেরা চাল খুঁজছে...'
                : state.turn === 'bottom'
                  ? 'লাল গুটির চাল: একটি লাল গুটি ট্যাপ করে বৈধ ঘর বাছুন।'
                  : `${topLabel}-এর চাল: একটি কালো গুটি ট্যাপ করে বৈধ ঘর বাছুন।`
              : state.status === 'draw'
                ? 'খেলা ড্র হয়েছে!'
                : 'খেলা সম্পন্ন হয়েছে!'}
          </span>

          <span className="text-[11px] font-medium text-soil-600">
            ক্যাপচারহীন চাল: {toBanglaDigits(state.pliesWithoutCapture)}/
            {toBanglaDigits(DRAW_NO_CAPTURE_PLIES)}
          </span>
        </div>
      )}
    </div>
  );
}
