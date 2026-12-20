import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  DRAW_NO_CAPTURE_PLIES,
  TIGER_WIN_CAPTURES,
  TOTAL_GOATS,
  TOTAL_TIGERS,
  type BaghChalState,
  type GameMode,
} from '../../games/bagh-chal';

interface BaghChalHudProps {
  state: BaghChalState;
  mode: GameMode;
  blockedTigerCount: number;
  aiThinking: boolean;
}

export function BaghChalHud({
  state,
  mode,
  blockedTigerCount,
  aiThinking,
}: BaghChalHudProps) {
  const isPlaying = state.status === 'playing';
  const goatActive = isPlaying && state.turn === 'goat';
  const tigerActive = isPlaying && state.turn === 'tiger';

  const goatOwner =
    mode === 'play_goat' ? 'আপনি' : mode === 'play_tiger' ? 'এআই বট' : 'খেলোয়াড় ১';
  const tigerOwner =
    mode === 'play_tiger' ? 'আপনি' : mode === 'play_goat' ? 'এআই বট' : 'খেলোয়াড় ২';

  const phaseLabelBn = state.phase === 'placement' ? 'বসানোর পর্ব' : 'চালের পর্ব';
  const goatsRemainingToPlace = Math.max(0, TOTAL_GOATS - state.goatsPlaced);

  let instructionBn = '';
  if (state.status === 'draw') {
    instructionBn = 'খেলা ড্র হয়েছে!';
  } else if (state.status === 'won') {
    instructionBn =
      state.winner === 'tiger' ? 'বাঘ জিতেছে!' : 'ছাগল জিতেছে!';
  } else if (aiThinking) {
    instructionBn = state.turn === 'tiger' ? 'এআই বাঘ চাল খুঁজছে...' : 'এআই ছাগল চাল খুঁজছে...';
  } else if (state.turn === 'goat') {
    instructionBn =
      state.phase === 'placement'
        ? `ছাগলের চাল (${goatOwner}): যেকোনো খালি ঘরে ট্যাপ করে একটি ছাগল বসান (বাকি ${toBanglaDigits(goatsRemainingToPlace)}টি)।`
        : `ছাগলের চাল (${goatOwner}): একটি ছাগল বেছে পাশের খালি ঘরে সরান।`;
  } else {
    instructionBn = `বাঘের চাল (${tigerOwner}): একটি বাঘ বেছে পাশে সরান অথবা ছাগলের ওপর লাফ দিয়ে শিকার করুন।`;
  }

  return (
    <div className="space-y-2">
      {/* Side cards */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {/* Goats Card */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
            goatActive
              ? 'border-paddy-700 bg-paddy-50 shadow-xs ring-2 ring-paddy-500/40'
              : 'border-cream-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-paddy-800 bg-cream-50 text-sm font-bold text-soil-900 shadow-xs"
              aria-hidden="true"
            >
              🐐
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-paddy-950">ছাগল ({goatOwner})</span>
                {goatActive && (
                  <span className="rounded-md bg-paddy-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {aiThinking ? 'ভাবছে...' : 'চাল'}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-soil-600">
                বসানো:{' '}
                <strong className="text-paddy-900">
                  {toBanglaDigits(state.goatsPlaced)}/{toBanglaDigits(TOTAL_GOATS)}
                </strong>{' '}
                • আটকা বাঘ:{' '}
                <strong className="text-teal-800">
                  {toBanglaDigits(blockedTigerCount)}/{toBanglaDigits(TOTAL_TIGERS)}
                </strong>
              </p>
            </div>
          </div>

          <span className="font-display text-xl font-extrabold text-paddy-900">
            {toBanglaDigits(state.goatsPlaced)}/{toBanglaDigits(TOTAL_GOATS)}
          </span>
        </div>

        {/* Tigers Card */}
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
            tigerActive
              ? 'border-terracotta-600 bg-terracotta-100/70 shadow-xs ring-2 ring-terracotta-500/40'
              : 'border-cream-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-amber-200 bg-gradient-to-br from-orange-400 to-orange-700 text-sm shadow-xs"
              aria-hidden="true"
            >
              🐅
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-terracotta-700">বাঘ ({tigerOwner})</span>
                {tigerActive && (
                  <span className="rounded-md bg-terracotta-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {aiThinking ? 'ভাবছে...' : 'চাল'}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-soil-600">
                শিকার:{' '}
                <strong className="text-terracotta-700">
                  {toBanglaDigits(state.goatsCaptured)}/{toBanglaDigits(TIGER_WIN_CAPTURES)}
                </strong>{' '}
                (৫টিতে জয়)
              </p>
            </div>
          </div>

          <span className="font-display text-xl font-extrabold text-terracotta-700">
            {toBanglaDigits(state.goatsCaptured)}/{toBanglaDigits(TIGER_WIN_CAPTURES)}
          </span>
        </div>
      </div>

      {/* Phase & turn instruction banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cream-200 bg-white px-3.5 py-2 text-xs font-semibold text-soil-900">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="bc-phase-badge"
            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
              state.phase === 'placement'
                ? 'bg-marigold-400 text-paddy-950'
                : 'bg-paddy-800 text-white'
            }`}
          >
            {phaseLabelBn}
          </span>
          <span>{instructionBn}</span>
        </div>

        {state.phase === 'movement' && (
          <span className="text-[11px] font-medium text-soil-500">
            শিকারহীন চাল: {toBanglaDigits(state.pliesWithoutCapture)}/
            {toBanglaDigits(DRAW_NO_CAPTURE_PLIES)}
          </span>
        )}
      </div>
    </div>
  );
}
