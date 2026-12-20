import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  PEN_FIGHT_CONFIG as CFG,
  type ArenaKey,
  type GameMode,
  type MatchPhase,
  type PlayerIndex,
} from '../../games/pen-fight/physics';

export interface PenFightHudData {
  phase: MatchPhase;
  mode: GameMode;
  arena: ArenaKey;
  turn: PlayerIndex;
  scores: [number, number];
  winScore: number;
  round: number;
  rally: number;
  edgeSaves: [number, number];
}

interface PenFightHudProps {
  hud: PenFightHudData;
}

export function PenFightHud({ hud }: PenFightHudProps) {
  const isPlaying = hud.phase !== 'menu' && hud.phase !== 'match_end';
  const p1Active = isPlaying && hud.turn === 0;
  const p2Active = isPlaying && hud.turn === 1;
  const p2Name = hud.mode === 'ai' ? 'এআই বট' : 'খেলোয়াড় ২';

  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
      {/* Player 1 Card */}
      <div
        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 transition sm:col-span-4 ${
          p1Active
            ? 'border-blue-500 bg-blue-50 shadow-sm ring-2 ring-blue-400/50'
            : 'border-cream-200 bg-white'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span
            className="h-8 w-2.5 shrink-0 rounded-full bg-gradient-to-b from-blue-400 via-blue-600 to-blue-800"
            aria-hidden="true"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-blue-900">খেলোয়াড় ১</span>
              {p1Active && (
                <span className="rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  চাল
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1">
              {Array.from({ length: hud.winScore }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2 w-2 rounded-full border ${
                    i < hud.scores[0]
                      ? 'border-blue-700 bg-blue-500'
                      : 'border-cream-200 bg-cream-100'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
              hud.edgeSaves[0] > 0
                ? 'border-paddy-500/40 bg-paddy-100 text-paddy-900'
                : 'border-cream-200 bg-cream-50 text-soil-500 opacity-50'
            }`}
            title="বাকি এজ-ক্যাচ সেভ"
          >
            🛡️ {toBanglaDigits(hud.edgeSaves[0])}
          </span>
          <span className="font-display text-2xl font-extrabold leading-none text-blue-950">
            {toBanglaDigits(hud.scores[0])}
          </span>
        </div>
      </div>

      {/* Center Match Meta */}
      <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-cream-200 bg-white px-3 py-2 text-center sm:col-span-4">
        <span className="rounded-full bg-marigold-100 px-2.5 py-0.5 text-xs font-bold text-soil-900">
          রাউন্ড {toBanglaDigits(hud.round)}
        </span>
        <span className="rounded-full bg-cream-100 px-2.5 py-0.5 text-xs font-semibold text-soil-700">
          র‍্যালি {toBanglaDigits(hud.rally)}
        </span>
        <span className="rounded-full bg-paddy-100 px-2.5 py-0.5 text-xs font-semibold text-paddy-900">
          {CFG.ARENAS[hud.arena].labelBn}
        </span>
        <span className="w-full text-[11px] font-medium text-soil-500">
          লক্ষ্য: প্রথম {toBanglaDigits(hud.winScore)} জয়
        </span>
      </div>

      {/* Player 2 / AI Card */}
      <div
        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 transition sm:col-span-4 ${
          p2Active
            ? 'border-terracotta-500 bg-terracotta-100/60 shadow-sm ring-2 ring-terracotta-500/45'
            : 'border-cream-200 bg-white'
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="font-display text-2xl font-extrabold leading-none text-terracotta-700">
            {toBanglaDigits(hud.scores[1])}
          </span>
          <span
            className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
              hud.edgeSaves[1] > 0
                ? 'border-paddy-500/40 bg-paddy-100 text-paddy-900'
                : 'border-cream-200 bg-cream-50 text-soil-500 opacity-50'
            }`}
            title="বাকি এজ-ক্যাচ সেভ"
          >
            {toBanglaDigits(hud.edgeSaves[1])} 🛡️
          </span>
        </div>

        <div className="flex items-center gap-2.5 text-right">
          <div>
            <div className="flex items-center justify-end gap-1.5">
              {p2Active && (
                <span className="rounded-md bg-terracotta-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {hud.phase === 'ai_thinking' ? 'ভাবছে...' : 'চাল'}
                </span>
              )}
              <span className="text-xs font-bold text-terracotta-700">{p2Name}</span>
            </div>
            <div className="mt-1 flex items-center justify-end gap-1">
              {Array.from({ length: hud.winScore }).map((_, i) => (
                <span
                  key={i}
                  className={`h-2 w-2 rounded-full border ${
                    i < hud.scores[1]
                      ? 'border-terracotta-700 bg-terracotta-500'
                      : 'border-cream-200 bg-cream-100'
                  }`}
                />
              ))}
            </div>
          </div>
          <span
            className="h-8 w-2.5 shrink-0 rounded-full bg-gradient-to-b from-red-400 via-red-600 to-red-800"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
