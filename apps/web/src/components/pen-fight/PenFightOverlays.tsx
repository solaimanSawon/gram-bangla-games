import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  PEN_FIGHT_CONFIG as CFG,
  type AiDifficulty,
  type ArenaKey,
  type GameMode,
  type MatchStats,
  type PenStyleKey,
  type PlayerIndex,
} from '../../games/pen-fight/physics';

interface StartMenuOverlayProps {
  mode: GameMode;
  difficulty: AiDifficulty;
  arena: ArenaKey;
  penStyle: PenStyleKey;
  winScore: number;
  eraserEnabled: boolean;
  onModeChange: (mode: GameMode) => void;
  onDifficultyChange: (diff: AiDifficulty) => void;
  onArenaChange: (arena: ArenaKey) => void;
  onStyleChange: (style: PenStyleKey) => void;
  onWinScoreChange: (winScore: number) => void;
  onEraserToggle: () => void;
  onStart: () => void;
  onOpenOnline: () => void;
}

export function PenFightStartOverlay({
  mode,
  difficulty,
  arena,
  penStyle,
  winScore,
  eraserEnabled,
  onModeChange,
  onDifficultyChange,
  onArenaChange,
  onStyleChange,
  onWinScoreChange,
  onEraserToggle,
  onStart,
  onOpenOnline,
}: StartMenuOverlayProps) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-soil-900/80 p-3 backdrop-blur-xs sm:p-4">
      <div className="w-full max-w-lg rounded-3xl border border-marigold-400/35 bg-cream-50 p-4 text-center shadow-2xl sm:p-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-marigold-100 px-3 py-1 text-[11px] font-bold text-soil-900">
          🖊️ স্কুল বেঞ্চের চিরচেনা লড়াই
        </span>

        <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
          কলম টোক্কা
        </h4>
        <p className="mt-1 text-xs leading-relaxed text-soil-700 sm:text-sm">
          কলম টেনে ছেড়ে টোক্কা দিন, প্রতিপক্ষের কলম ডেস্ক থেকে ফেলে পয়েন্ট জিতুন। এজ-ক্যাচ সেভ ও
          স্পিন শটে জমে উঠুক লড়াই!
        </p>

        {/* Mode & Match Length */}
        <div className="mt-4 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[11px] font-bold text-soil-500">খেলার মোড</p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onModeChange('ai')}
                className={`cursor-pointer rounded-xl border py-2 text-xs font-bold transition ${
                  mode === 'ai'
                    ? 'border-paddy-700 bg-paddy-800 text-white shadow-xs'
                    : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                }`}
              >
                এআই-এর সাথে
              </button>
              <button
                type="button"
                onClick={() => onModeChange('pvp')}
                className={`cursor-pointer rounded-xl border py-2 text-xs font-bold transition ${
                  mode === 'pvp'
                    ? 'border-paddy-700 bg-paddy-800 text-white shadow-xs'
                    : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                }`}
              >
                ২ জন খেলোয়াড়
              </button>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-bold text-soil-500">জয়ের লক্ষ্য</p>
            <div className="grid grid-cols-3 gap-1.5">
              {[2, 3, 4].map((target) => (
                <button
                  key={target}
                  type="button"
                  onClick={() => onWinScoreChange(target)}
                  className={`cursor-pointer rounded-xl border py-2 text-xs font-bold transition ${
                    winScore === target
                      ? 'border-marigold-600 bg-marigold-500 text-paddy-950 shadow-xs'
                      : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                  }`}
                >
                  {toBanglaDigits(target)} জয়
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Arena Selector */}
        <div className="mt-3 text-left">
          <p className="mb-1.5 text-[11px] font-bold text-soil-500">ডেস্কের ধরন</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(['open', 'rails', 'quick'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onArenaChange(key)}
                className={`cursor-pointer rounded-xl border py-2 text-xs font-bold transition ${
                  arena === key
                    ? 'border-terracotta-600 bg-terracotta-600 text-white shadow-xs'
                    : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                }`}
              >
                {CFG.ARENAS[key].labelBn}
              </button>
            ))}
          </div>
        </div>

        {/* AI Difficulty & Pen Style */}
        <div className="mt-3 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
          {mode === 'ai' ? (
            <div>
              <p className="mb-1.5 text-[11px] font-bold text-soil-500">এআই-এর দক্ষতা</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['easy', 'medium', 'hard'] as const).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => onDifficultyChange(diff)}
                    className={`cursor-pointer rounded-xl border py-1.5 text-xs font-bold transition ${
                      difficulty === diff
                        ? 'border-paddy-700 bg-paddy-700 text-white'
                        : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                    }`}
                  >
                    {CFG.AI_PRESETS[diff].labelBn}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center rounded-xl border border-cream-200 bg-white px-3 py-2 text-xs text-soil-700">
              একই ডিভাইসে পালা করে ২ জন খেলুন।
            </div>
          )}

          <div>
            <p className="mb-1.5 text-[11px] font-bold text-soil-500">কলমের ওজন ও রাবার</p>
            <div className="flex gap-1.5">
              {(['balanced', 'heavy', 'light'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => onStyleChange(style)}
                  className={`flex-1 cursor-pointer rounded-xl border py-1.5 text-xs font-bold transition ${
                    penStyle === style
                      ? 'border-soil-900 bg-soil-900 text-cream-50'
                      : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                  }`}
                >
                  {CFG.STYLES[style].labelBn}
                </button>
              ))}
              <button
                type="button"
                onClick={onEraserToggle}
                className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                  eraserEnabled
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-cream-200 bg-white text-soil-500'
                }`}
                title="মাঝখানের রাবার বাধা চালু/বন্ধ"
              >
                রাবার
              </button>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={onStart}
            className="flex-1 cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-lg font-extrabold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800 active:scale-[0.99]"
          >
            ▶ খেলা শুরু করুন
          </button>
          <button
            type="button"
            onClick={onOpenOnline}
            className="cursor-pointer rounded-2xl border border-paddy-600/40 bg-paddy-50 px-4 py-3 text-sm font-bold text-paddy-900 transition hover:bg-paddy-100"
          >
            🌐 অনলাইনে খেলুন
          </button>
        </div>
      </div>
    </div>
  );
}

interface VictoryOverlayProps {
  winner: PlayerIndex;
  mode: GameMode;
  scores: [number, number];
  stats: MatchStats;
  onMenu: () => void;
  onPlayAgain: () => void;
  onBackHome: () => void;
}

export function PenFightVictoryOverlay({
  winner,
  mode,
  scores,
  stats,
  onMenu,
  onPlayAgain,
  onBackHome,
}: VictoryOverlayProps) {
  const winnerLabel =
    winner === 0 ? 'খেলোয়াড় ১ জিতেছে!' : mode === 'ai' ? 'এআই বট জিতেছে!' : 'খেলোয়াড় ২ জিতেছে!';

  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center bg-soil-900/80 p-4 backdrop-blur-xs"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-sm rounded-3xl border border-marigold-400/40 bg-cream-50 p-6 text-center shadow-2xl">
        <div className="text-4xl" aria-hidden="true">
          🏆
        </div>
        <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
          {winnerLabel}
        </h4>
        <p className="mt-1 font-display text-2xl font-extrabold text-terracotta-600">
          {toBanglaDigits(scores[0])} — {toBanglaDigits(scores[1])}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-cream-200 bg-white p-3">
          <div>
            <p className="font-display text-lg font-extrabold text-paddy-950">
              {toBanglaDigits(stats.totalTurns)}
            </p>
            <p className="text-[11px] font-semibold text-soil-500">মোট চাল</p>
          </div>
          <div className="border-x border-cream-200">
            <p className="font-display text-lg font-extrabold text-paddy-700">
              {toBanglaDigits(stats.edgeSavesUsed)}
            </p>
            <p className="text-[11px] font-semibold text-soil-500">এজ সেভ</p>
          </div>
          <div>
            <p className="font-display text-lg font-extrabold text-marigold-600">
              {toBanglaDigits(stats.longestRally)}
            </p>
            <p className="text-[11px] font-semibold text-soil-500">সেরা র‍্যালি</p>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 px-4 py-2.5 text-sm font-bold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800"
          >
            ↻ আবার খেলুন
          </button>
          <button
            type="button"
            onClick={onMenu}
            className="cursor-pointer rounded-2xl border border-cream-200 bg-white px-4 py-2.5 text-sm font-semibold text-soil-700 transition hover:bg-cream-100"
          >
            সেটিংস
          </button>
        </div>

        <button
          type="button"
          onClick={onBackHome}
          className="mt-2.5 w-full cursor-pointer text-xs font-semibold text-soil-500 underline-offset-2 hover:text-paddy-900 hover:underline"
        >
          হোমপেজে ফিরে যান
        </button>
      </div>
    </div>
  );
}
