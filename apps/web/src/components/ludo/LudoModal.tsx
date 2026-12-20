import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  CLOCKWISE_COLORS,
  HOME_PROGRESS,
  LUDO_AI_LABELS_BN,
  LUDO_COLOR_META,
  TOKENS_PER_PLAYER,
  applyTokenMove,
  chooseLudoAiMove,
  createLudoState,
  getLegalTokenIds,
  rollDice,
  type AiDifficulty,
  type LudoColor,
  type LudoSetupMode,
  type LudoState,
} from '../../games/ludo';
import { LudoBoard, type AnimatingTokenOverride } from './LudoBoard';
import { LudoDice } from './LudoDice';
import { LudoHud } from './LudoHud';

interface LudoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const MODE_OPTIONS: readonly { key: LudoSetupMode; labelBn: string }[] = [
  { key: 'ai_1', labelBn: '১ এআই (২ জন)' },
  { key: 'ai_2', labelBn: '২ এআই (৩ জন)' },
  { key: 'ai_3', labelBn: '৩ এআই (৪ জন)' },
  { key: 'pvp_2', labelBn: '২ জন (এক ডিভাইস)' },
];

const RANK_LABELS_BN = ['১ম', '২য়', '৩য়', '৪র্থ'] as const;

function generateSessionSeed(): number {
  return ((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0) || 1;
}

export function LudoModal({ isOpen, onClose }: LudoModalProps) {
  const [mode, setMode] = useState<LudoSetupMode>('ai_1');
  const [difficulty, setDifficulty] = useState<AiDifficulty>('medium');
  const [humanColor, setHumanColor] = useState<LudoColor>('red');
  const [fastPace, setFastPace] = useState<boolean>(false);
  const [showStartMenu, setShowStartMenu] = useState<boolean>(true);

  const [state, setState] = useState<LudoState>(() =>
    createLudoState({ mode: 'ai_1', humanColor: 'red', difficulty: 'medium', seed: 20260420 }),
  );
  const [displayDie, setDisplayDie] = useState<number>(6);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [animatingToken, setAnimatingToken] = useState<AnimatingTokenOverride | null>(null);
  const [statusBannerBn, setStatusBannerBn] = useState<string>('ছক্কা চেলে খেলা শুরু করুন!');

  const timersRef = useRef<number[]>([]);
  const stateRef = useRef<LudoState>(state);
  stateRef.current = state;

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const startNewGame = useCallback(
    (overrides?: { mode?: LudoSetupMode; difficulty?: AiDifficulty; humanColor?: LudoColor }) => {
      clearAllTimers();
      const nextMode = overrides?.mode ?? mode;
      const nextDiff = overrides?.difficulty ?? difficulty;
      const nextColor = overrides?.humanColor ?? humanColor;

      if (overrides?.mode) setMode(overrides.mode);
      if (overrides?.difficulty) setDifficulty(overrides.difficulty);
      if (overrides?.humanColor) setHumanColor(overrides.humanColor);

      const fresh = createLudoState({
        mode: nextMode,
        humanColor: nextColor,
        difficulty: nextDiff,
        seed: generateSessionSeed(),
      });

      setState(fresh);
      setDisplayDie(6);
      setIsRolling(false);
      setAnimatingToken(null);
      setShowStartMenu(false);
      setStatusBannerBn(`${fresh.players[0].nameBn}-এর পালা — ছক্কা চালুন!`);
    },
    [clearAllTimers, difficulty, humanColor, mode],
  );

  // Modal lifecycle
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    clearAllTimers();
    setShowStartMenu(true);
    setIsRolling(false);
    setAnimatingToken(null);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearAllTimers();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [clearAllTimers, isOpen, onClose]);

  // Execute token move with step-by-step path animation
  const executeAnimatedMove = useCallback(
    (tokenId: number, current: LudoState) => {
      const next = applyTokenMove(current, tokenId);
      const record = next.lastMove;
      if (!record) {
        setState(next);
        return;
      }

      const stepDelay = fastPace ? 28 : 95;
      const steps = record.pathSteps;

      if (steps.length <= 1) {
        setAnimatingToken({
          playerIndex: record.playerIndex,
          tokenId: record.tokenId,
          progress: record.toProgress,
        });
        schedule(() => {
          setAnimatingToken(null);
          setState(next);
          if (next.status === 'finished') {
            setStatusBannerBn(`🏆 ${next.players[next.winnerIndex!].nameBn} বিজয়ী হয়েছে!`);
          } else if (record.captured.length > 0) {
            setStatusBannerBn(
              `💥 ${next.players[record.playerIndex].nameBn} প্রতিপক্ষের গুটি কেটেছে! অতিরিক্ত চাল!`,
            );
          } else if (record.reachedHome) {
            setStatusBannerBn(
              `🏠 ${next.players[record.playerIndex].nameBn}-এর গুটি ঘরে পৌঁছেছে! অতিরিক্ত চাল!`,
            );
          } else if (record.extraTurn) {
            setStatusBannerBn(`🎲 ৬ উঠেছে! ${next.players[record.playerIndex].nameBn} আবার চালবে।`);
          } else {
            setStatusBannerBn(`${next.players[next.turnIndex].nameBn}-এর পালা — ছক্কা চালুন।`);
          }
        }, stepDelay);
        return;
      }

      steps.forEach((stepProgress, idx) => {
        schedule(() => {
          setAnimatingToken({
            playerIndex: record.playerIndex,
            tokenId: record.tokenId,
            progress: stepProgress,
          });
          if (idx === steps.length - 1) {
            schedule(() => {
              setAnimatingToken(null);
              setState(next);
              if (next.status === 'finished') {
                setStatusBannerBn(`🏆 ${next.players[next.winnerIndex!].nameBn} বিজয়ী হয়েছে!`);
              } else if (record.captured.length > 0) {
                setStatusBannerBn(
                  `💥 ${next.players[record.playerIndex].nameBn} প্রতিপক্ষের গুটি কেটেছে! অতিরিক্ত চাল!`,
                );
              } else if (record.reachedHome) {
                setStatusBannerBn(
                  `🏠 ${next.players[record.playerIndex].nameBn}-এর গুটি ঘরে পৌঁছেছে! অতিরিক্ত চাল!`,
                );
              } else if (record.extraTurn) {
                setStatusBannerBn(
                  `🎲 ৬ উঠেছে! ${next.players[record.playerIndex].nameBn} আবার চালবে।`,
                );
              } else {
                setStatusBannerBn(`${next.players[next.turnIndex].nameBn}-এর পালা — ছক্কা চালুন।`);
              }
            }, stepDelay);
          }
        }, idx * stepDelay);
      });
    },
    [fastPace, schedule],
  );

  // Trigger animated dice roll (uses pure seeded rollDice inside rules)
  const triggerRoll = useCallback(() => {
    const cur = stateRef.current;
    if (cur.status !== 'playing' || cur.turnPhase !== 'awaiting_roll' || isRolling || animatingToken) {
      return;
    }

    setIsRolling(true);
    const activeName = cur.players[cur.turnIndex].nameBn;
    const rollDuration = fastPace ? 75 : 260;

    // Brief visual tumble faces (purely decorative; actual result comes from seeded rollDice!)
    if (!fastPace) {
      schedule(() => setDisplayDie(((displayDie + 1) % 6) + 1), 65);
      schedule(() => setDisplayDie(((displayDie + 3) % 6) + 1), 140);
    }

    schedule(() => {
      const latest = stateRef.current;
      if (latest.status !== 'playing' || latest.turnPhase !== 'awaiting_roll') {
        setIsRolling(false);
        return;
      }

      const rolledState = rollDice(latest);
      const rolledVal = rolledState.lastRoll?.value ?? 1;
      setDisplayDie(rolledVal);
      setIsRolling(false);
      setState(rolledState);

      const outcome = rolledState.lastRoll?.outcome;
      if (outcome === 'three_sixes') {
        setStatusBannerBn(
          `⚠️ ${activeName} পরপর তিনবার ৬ তুলেছে — চাল বাতিল! এখন ${rolledState.players[rolledState.turnIndex].nameBn}-এর পালা।`,
        );
      } else if (outcome === 'no_moves') {
        setStatusBannerBn(
          `${activeName} তুলেছে ${toBanglaDigits(rolledVal)} — কোনো বৈধ চাল নেই। এখন ${rolledState.players[rolledState.turnIndex].nameBn}-এর পালা।`,
        );
      } else {
        setStatusBannerBn(
          `${activeName} তুলেছে ${toBanglaDigits(rolledVal)} — চালার জন্য হাইলাইট করা গুটি ট্যাপ করুন।`,
        );
      }
    }, rollDuration);
  }, [animatingToken, displayDie, fastPace, isRolling, schedule]);

  // Automatic AI turns (both rolling & choosing moves cleanly)
  useEffect(() => {
    if (!isOpen || showStartMenu || state.status !== 'playing') return;
    if (isRolling || animatingToken !== null) return;

    const activePlayer = state.players[state.turnIndex];
    if (!activePlayer?.isAi) return;

    const aiDelay = fastPace ? 65 : 360;

    if (state.turnPhase === 'awaiting_roll') {
      const id = schedule(() => {
        triggerRoll();
      }, aiDelay);
      return () => window.clearTimeout(id);
    }

    if (state.turnPhase === 'awaiting_move') {
      const id = schedule(() => {
        const latest = stateRef.current;
        if (latest.status !== 'playing' || latest.turnPhase !== 'awaiting_move') return;
        const { tokenId, nextRngState } = chooseLudoAiMove(latest, difficulty);
        if (tokenId === null) return;
        executeAnimatedMove(tokenId, { ...latest, rngState: nextRngState });
      }, aiDelay);
      return () => window.clearTimeout(id);
    }
  }, [
    animatingToken,
    difficulty,
    executeAnimatedMove,
    fastPace,
    isOpen,
    isRolling,
    schedule,
    showStartMenu,
    state,
    triggerRoll,
  ]);

  const activePlayer = state.players[state.turnIndex];
  const isHumanTurn =
    !showStartMenu && state.status === 'playing' && activePlayer && !activePlayer.isAi;

  const legalTokenSet = useMemo(() => {
    if (!isHumanTurn || state.turnPhase !== 'awaiting_move' || isRolling || animatingToken) {
      return new Set<number>();
    }
    return new Set<number>(getLegalTokenIds(state));
  }, [animatingToken, isHumanTurn, isRolling, state]);

  const handleTokenClick = useCallback(
    (tokenId: number) => {
      if (!isHumanTurn || state.turnPhase !== 'awaiting_move' || isRolling || animatingToken) {
        return;
      }
      if (!legalTokenSet.has(tokenId)) return;
      executeAnimatedMove(tokenId, state);
    },
    [animatingToken, executeAnimatedMove, isHumanTurn, isRolling, legalTokenSet, state],
  );

  if (!isOpen) return null;

  const canHumanRoll =
    Boolean(isHumanTurn) &&
    state.turnPhase === 'awaiting_roll' &&
    !isRolling &&
    animatingToken === null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/80 p-2 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ludo-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[97vh] w-full max-w-5xl flex-col overflow-y-auto rounded-2xl border border-cream-200 bg-cream-50 shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b border-cream-200 bg-white px-4 py-2.5 sm:px-5">
          <div>
            <h3
              id="ludo-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              লুডু (Ludo)
            </h3>
            <p className="text-[11px] text-soil-500 sm:text-xs">
              ৫২ ঘরের ক্লাসিক লুডু • ৪ রঙ, নিরাপদ তারা ঘর ও এক্স্যাক্ট হোম নিয়ম
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              data-testid="ludo-fast-toggle"
              onClick={() => setFastPace((prev) => !prev)}
              className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                fastPace
                  ? 'border-marigold-600 bg-marigold-400 text-paddy-950'
                  : 'border-cream-200 bg-cream-50 text-soil-700 hover:bg-cream-100'
              }`}
              title="এআই ও অ্যানিমেশনের গতি বাড়ান"
            >
              ⚡ {fastPace ? 'দ্রুত: চালু' : 'দ্রুত গতি'}
            </button>
            <button
              type="button"
              onClick={() => startNewGame()}
              className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900 transition hover:border-paddy-500 hover:bg-paddy-50 sm:text-sm"
            >
              ↻ রিস্টার্ট
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-bold text-soil-700 transition hover:bg-terracotta-100 hover:text-terracotta-700"
            >
              হোমপেজ
            </button>
          </div>
        </div>

        {/* Main Content */}
        <div className="space-y-3 p-3 sm:p-5">
          <LudoHud state={state} statusBannerBn={statusBannerBn} />

          <div className="relative">
            <div className="grid grid-cols-1 items-center gap-4 lg:grid-cols-12">
              {/* Board */}
              <div className="lg:col-span-8">
                <LudoBoard
                  state={state}
                  legalTokenIds={legalTokenSet}
                  animatingToken={animatingToken}
                  interactive={Boolean(isHumanTurn)}
                  onTokenClick={handleTokenClick}
                />
              </div>

              {/* Right Dice & Quick Controls Panel */}
              <div className="flex flex-col justify-between gap-3 rounded-3xl border border-cream-200 bg-white p-4 shadow-xs lg:col-span-4">
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-bold text-soil-500">বর্তমান পালা</p>
                    <div className="mt-1 flex items-center gap-2">
                      <span
                        className="h-4 w-4 rounded-full border border-white shadow-xs"
                        style={{
                          backgroundColor: LUDO_COLOR_META[activePlayer.color].fill,
                        }}
                      />
                      <span className="font-display text-lg font-extrabold text-paddy-950">
                        {activePlayer.nameBn}
                      </span>
                    </div>
                  </div>

                  <LudoDice
                    value={displayDie}
                    activeColor={activePlayer.color}
                    isRolling={isRolling}
                    canRoll={canHumanRoll}
                    onRoll={triggerRoll}
                  />

                  <div className="rounded-2xl border border-cream-200 bg-cream-50 p-3 text-xs leading-relaxed text-soil-700">
                    <p>
                      <strong className="text-paddy-950">নিয়ম সংক্ষেপ:</strong> ৬ উঠলে বেস থেকে
                      গুটি বের হবে। ৬ উঠলে, গুটি কাটলে বা ঘরে পৌঁছালে অতিরিক্ত চাল। পরপর ৩ বার ৬
                      উঠলে চাল বাতিল! তারা (★) ও শুরুর ঘরে গুটি নিরাপদ।
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-200 pt-3 text-xs">
                  <span className="font-semibold text-soil-500">
                    মোট চাল: {toBanglaDigits(state.moveCount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearAllTimers();
                      setIsRolling(false);
                      setAnimatingToken(null);
                      setShowStartMenu(true);
                    }}
                    className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-3 py-1.5 font-bold text-soil-700 hover:bg-cream-100"
                  >
                    সেটিংস বদলান
                  </button>
                </div>
              </div>
            </div>

            {/* Start / Setup Overlay */}
            {showStartMenu && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-3xl bg-soil-900/80 p-3 backdrop-blur-xs sm:p-4">
                <div className="w-full max-w-lg rounded-3xl border border-marigold-400/40 bg-cream-50 p-5 text-center shadow-2xl sm:p-6">
                  <span className="inline-flex items-center gap-1 rounded-full bg-marigold-100 px-3 py-1 text-xs font-bold text-soil-900">
                    🎲 পরিবারের প্রিয় ক্লাসিক
                  </span>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
                    লুডু (Ludo)
                  </h4>
                  <p className="mt-1 text-xs text-soil-700 sm:text-sm">
                    নিজের রঙ ও প্রতিপক্ষ বেছে নিয়ে ৪টি গুটি সবার আগে মাঝের ঘরে পৌঁছে দিন!
                  </p>

                  {/* Mode selection */}
                  <div className="mt-4 text-left">
                    <p className="mb-1.5 text-xs font-bold text-soil-600">খেলার ধরন</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setMode(opt.key)}
                          className={`cursor-pointer rounded-xl border py-2 text-xs font-bold transition ${
                            mode === opt.key
                              ? 'border-paddy-700 bg-paddy-800 text-white shadow-xs'
                              : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                          }`}
                        >
                          {opt.labelBn}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Color selection */}
                  <div className="mt-3 text-left">
                    <p className="mb-1.5 text-xs font-bold text-soil-600">আপনার রঙ বেছে নিন</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {CLOCKWISE_COLORS.map((c) => {
                        const meta = LUDO_COLOR_META[c];
                        const selected = humanColor === c;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setHumanColor(c)}
                            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
                              selected
                                ? 'text-white shadow-xs ring-2 ring-soil-900/30'
                                : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                            }`}
                            style={
                              selected
                                ? { backgroundColor: meta.fill, borderColor: meta.dark }
                                : undefined
                            }
                          >
                            <span
                              className="h-3 w-3 rounded-full border border-white"
                              style={{ backgroundColor: meta.fill }}
                            />
                            {meta.nameBn}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* AI Difficulty */}
                  {mode !== 'pvp_2' && (
                    <div className="mt-3 text-left">
                      <p className="mb-1.5 text-xs font-bold text-soil-600">এআই-এর দক্ষতা</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['easy', 'medium', 'hard'] as AiDifficulty[]).map((diff) => (
                          <button
                            key={diff}
                            type="button"
                            onClick={() => setDifficulty(diff)}
                            className={`cursor-pointer rounded-xl border py-2 text-xs font-bold transition ${
                              difficulty === diff
                                ? 'border-marigold-600 bg-marigold-500 text-paddy-950 shadow-xs'
                                : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                            }`}
                          >
                            {LUDO_AI_LABELS_BN[diff]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => startNewGame()}
                    className="mt-5 w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-lg font-extrabold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800"
                  >
                    ▶ খেলা শুরু করুন
                  </button>
                </div>
              </div>
            )}

            {/* Victory & Rankings Overlay */}
            {state.status === 'finished' && !showStartMenu && (
              <div
                className="absolute inset-0 z-20 flex items-center justify-center rounded-3xl bg-paddy-950/80 p-4 backdrop-blur-xs"
                role="status"
                aria-live="polite"
              >
                <div className="w-full max-w-md rounded-3xl border border-marigold-400/45 bg-cream-50 p-6 text-center shadow-2xl">
                  <div className="text-4xl" aria-hidden="true">
                    🏆
                  </div>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                    {state.players[state.winnerIndex ?? 0].nameBn} জিতেছে!
                  </h4>
                  <p className="mt-1 text-xs font-medium text-soil-700">
                    সবার আগে ৪টি গুটি ঘরে পৌঁছে দিয়েছে ({toBanglaDigits(state.moveCount)} চালে)।
                  </p>

                  {/* Rankings Table */}
                  <div className="mt-4 space-y-2 rounded-2xl border border-cream-200 bg-white p-3 text-left">
                    <p className="text-xs font-bold text-soil-500">চূড়ান্ত অবস্থান (র‍্যাংকিং)</p>
                    {state.rankings.map((entry) => {
                      const meta = LUDO_COLOR_META[entry.color];
                      const maxTotalProgress = TOKENS_PER_PLAYER * (HOME_PROGRESS + 1);
                      const pct = Math.round((entry.totalProgress / maxTotalProgress) * 100);
                      return (
                        <div
                          key={entry.playerIndex}
                          className="flex items-center justify-between gap-2 rounded-xl border border-cream-100 bg-cream-50/70 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-extrabold text-paddy-900">
                              {RANK_LABELS_BN[entry.rank - 1] ?? `${toBanglaDigits(entry.rank)}ম`}
                            </span>
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: meta.fill }}
                            />
                            <span className="font-bold text-soil-900">{entry.nameBn}</span>
                          </div>
                          <div className="flex items-center gap-2.5 font-semibold text-soil-700">
                            <span>ঘরে: {toBanglaDigits(entry.tokensHome)}/৪</span>
                            <span className="text-paddy-800">{toBanglaDigits(pct)}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => startNewGame()}
                      className="flex-1 cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 px-4 py-2.5 text-sm font-bold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800"
                    >
                      ↻ আবার খেলুন
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowStartMenu(true)}
                      className="cursor-pointer rounded-2xl border border-cream-200 bg-white px-4 py-2.5 text-sm font-semibold text-soil-700 hover:bg-cream-100"
                    >
                      সেটিংস
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
