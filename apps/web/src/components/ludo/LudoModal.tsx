import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  BASE_TOKEN_COORDS,
  CLOCKWISE_COLORS,
  HOME_PROGRESS,
  HOME_TRIANGLE_COORDS,
  LUDO_AI_LABELS_BN,
  LUDO_COLOR_META,
  MAIN_TRACK_COORDS,
  TOKENS_PER_PLAYER,
  applyTokenMove,
  chooseLudoAiMove,
  createLudoState,
  getDangerTokenKeys,
  getGlobalTrackIndex,
  getLegalTokenIds,
  getTokenGridCoord,
  isSafeTrackIndex,
  rollDice,
  type AiDifficulty,
  type LudoColor,
  type LudoMoveRecord,
  type LudoSetupMode,
  type LudoState,
} from '../../games/ludo';
import { ludoSound } from '../../games/ludo/sound';
import {
  LudoBoard,
  type AnimatingTokenOverride,
  type BoardBurstEffect,
  type BoardToastBanner,
  type FlyingBackToken,
} from './LudoBoard';
import { LudoDice } from './LudoDice';
import { LudoHud } from './LudoHud';
import { LudoOnlineView } from './LudoOnlineView';

interface LudoModalProps {
  isOpen: boolean;
  initialView?: 'offline' | 'online';
  initialRoomCode?: string;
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

export function LudoModal({
  isOpen,
  initialView = 'offline',
  initialRoomCode,
  onClose,
}: LudoModalProps) {
  const [view, setView] = useState<'offline' | 'online'>(initialView);
  const [mode, setMode] = useState<LudoSetupMode>('ai_1');
  const [difficulty, setDifficulty] = useState<AiDifficulty>('medium');
  const [humanColor, setHumanColor] = useState<LudoColor>('red');
  const [fastPace, setFastPace] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [showStartMenu, setShowStartMenu] = useState<boolean>(true);

  const [state, setState] = useState<LudoState>(() =>
    createLudoState({ mode: 'ai_1', humanColor: 'red', difficulty: 'medium', seed: 20260420 }),
  );
  const [displayDie, setDisplayDie] = useState<number>(6);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [animatingToken, setAnimatingToken] = useState<AnimatingTokenOverride | null>(null);
  const [flyingBackTokens, setFlyingBackTokens] = useState<FlyingBackToken[]>([]);
  const [boardBurst, setBoardBurst] = useState<BoardBurstEffect | null>(null);
  const [boardToast, setBoardToast] = useState<BoardToastBanner | null>(null);
  const [statusBannerBn, setStatusBannerBn] = useState<string>('ছক্কা চেলে খেলা শুরু করুন!');

  const timersRef = useRef<number[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const burstTimerRef = useRef<number | null>(null);
  const effectSeqRef = useRef<number>(1);
  const stateRef = useRef<LudoState>(state);
  stateRef.current = state;

  // Callback invoked when the user taps to skip an in-progress roll/hop/capture animation
  const skipAnimationRef = useRef<(() => void) | null>(null);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    skipAnimationRef.current = null;
  }, []);

  const clearEffectTimers = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (burstTimerRef.current !== null) {
      window.clearTimeout(burstTimerRef.current);
      burstTimerRef.current = null;
    }
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const showToast = useCallback(
    (textBn: string, tone: BoardToastBanner['tone'], durationMs?: number) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const id = effectSeqRef.current++;
      setBoardToast({ id, textBn, tone });
      const ttl = durationMs ?? (fastPace ? 800 : 1250);
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setBoardToast((prev) => (prev?.id === id ? null : prev));
      }, ttl);
    },
    [fastPace],
  );

  const showBurst = useCallback(
    (col: number, row: number, kind: BoardBurstEffect['kind']) => {
      if (burstTimerRef.current !== null) {
        window.clearTimeout(burstTimerRef.current);
      }
      const id = effectSeqRef.current++;
      setBoardBurst({ id, col, row, kind });
      burstTimerRef.current = window.setTimeout(() => {
        burstTimerRef.current = null;
        setBoardBurst((prev) => (prev?.id === id ? null : prev));
      }, fastPace ? 360 : 680);
    },
    [fastPace],
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      ludoSound.setMuted(next);
      return next;
    });
  }, []);

  const skipActiveAnimation = useCallback(() => {
    if (skipAnimationRef.current) {
      const fn = skipAnimationRef.current;
      skipAnimationRef.current = null;
      fn();
    }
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
      setFlyingBackTokens([]);
      setBoardBurst(null);
      setBoardToast(null);
      setShowStartMenu(false);
      setStatusBannerBn(`${fresh.players[0].nameBn}-এর পালা — ছক্কা চালুন!`);
    },
    [clearAllTimers, difficulty, humanColor, mode],
  );

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    clearAllTimers();
    setView(initialView);
    setShowStartMenu(true);
    setIsRolling(false);
    setAnimatingToken(null);
    setFlyingBackTokens([]);
    setBoardBurst(null);
    setBoardToast(null);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearAllTimers();
      clearEffectTimers();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [clearAllTimers, clearEffectTimers, initialView, isOpen, onClose]);

  const finalizeMoveEffects = useCallback(
    (next: LudoState, record: LudoMoveRecord) => {
      setAnimatingToken(null);
      setFlyingBackTokens([]);
      setState(next);

      const moverName = next.players[record.playerIndex].nameBn;
      const targetTrack = getGlobalTrackIndex(record.color, record.toProgress);
      const landedSafe =
        record.fromProgress >= 0 && targetTrack !== null && isSafeTrackIndex(targetTrack);

      if (next.status === 'finished') {
        ludoSound.playVictory();
        const center = HOME_TRIANGLE_COORDS[record.color];
        showBurst(center.col, center.row, 'home');
        showToast(`🏆 ${next.players[next.winnerIndex!].nameBn} বিজয়ী!`, 'home', 1800);
        setStatusBannerBn(`🏆 ${next.players[next.winnerIndex!].nameBn} বিজয়ী হয়েছে!`);
      } else if (record.captured.length > 0) {
        showToast('💥 কাটা পড়ল!', 'capture');
        setStatusBannerBn(`💥 ${moverName} প্রতিপক্ষের গুটি কেটেছে! অতিরিক্ত চাল!`);
      } else if (record.reachedHome) {
        ludoSound.playTokenHome();
        const center = HOME_TRIANGLE_COORDS[record.color];
        showBurst(center.col, center.row, 'home');
        showToast('🏠 ঘরে পৌঁছেছে! +১ চাল', 'home');
        setStatusBannerBn(`🏠 ${moverName}-এর গুটি ঘরে পৌঁছেছে! অতিরিক্ত চাল!`);
      } else if (landedSafe) {
        ludoSound.playSafeLanding();
        const coord = getTokenGridCoord(record.color, record.tokenId, record.toProgress);
        showBurst(coord.col, coord.row, 'safe');
        showToast('⭐ নিরাপদ ঘর!', 'safe');
        if (record.extraTurn) {
          setStatusBannerBn(`🎲 ৬ ও নিরাপদ ঘর! ${moverName} আবার চালবে।`);
        } else {
          setStatusBannerBn(`${next.players[next.turnIndex].nameBn}-এর পালা — ছক্কা চালুন।`);
        }
      } else if (record.extraTurn) {
        setStatusBannerBn(`🎲 ৬ উঠেছে! ${moverName} আবার চালবে।`);
      } else {
        setStatusBannerBn(`${next.players[next.turnIndex].nameBn}-এর পালা — ছক্কা চালুন।`);
      }
    },
    [showBurst, showToast],
  );

  // Execute token move with step-by-step hop animation, tick SFX, and capture fly-back
  const executeAnimatedMove = useCallback(
    (tokenId: number, current: LudoState) => {
      const next = applyTokenMove(current, tokenId);
      const record = next.lastMove;
      if (!record) {
        setState(next);
        return;
      }

      const stepDelay = fastPace ? 22 : 75;
      const steps = record.pathSteps;
      let moveCommitted = false;

      const commitImmediately = () => {
        if (moveCommitted) return;
        moveCommitted = true;
        clearAllTimers();
        finalizeMoveEffects(next, record);
      };

      skipAnimationRef.current = commitImmediately;

      const startCaptureOrFinalize = () => {
        if (moveCommitted) return;
        if (record.captured.length === 0) {
          commitImmediately();
          return;
        }

        // Capture feedback: sound + "কাটা পড়ল!" banner + burst + smooth fly-back to base
        ludoSound.playCapture();
        const capCoord = MAIN_TRACK_COORDS[record.captured[0].fromTrackIndex];
        if (capCoord) {
          showBurst(capCoord.col, capCoord.row, 'capture');
        }
        showToast('💥 কাটা পড়ল!', 'capture');

        const flyFrames = fastPace ? 3 : 6;
        const flyStepMs = fastPace ? 24 : 38;

        for (let frame = 1; frame <= flyFrames; frame++) {
          const t = frame / flyFrames;
          const liftPx = Math.sin(t * Math.PI) * 34;
          schedule(() => {
            if (moveCommitted) return;
            const frameTokens: FlyingBackToken[] = record.captured.map((cap) => {
              const from = MAIN_TRACK_COORDS[cap.fromTrackIndex] ?? { col: 7, row: 7 };
              const to = BASE_TOKEN_COORDS[cap.color][cap.tokenId] ?? BASE_TOKEN_COORDS[cap.color][0];
              return {
                playerIndex: cap.playerIndex,
                color: cap.color,
                tokenId: cap.tokenId,
                col: from.col + (to.col - from.col) * t,
                row: from.row + (to.row - from.row) * t,
                liftPx,
              };
            });
            setFlyingBackTokens(frameTokens);

            if (frame === flyFrames) {
              schedule(commitImmediately, flyStepMs);
            }
          }, (frame - 1) * flyStepMs);
        }
      };

      if (steps.length <= 1) {
        ludoSound.playHopTick(0);
        setAnimatingToken({
          playerIndex: record.playerIndex,
          tokenId: record.tokenId,
          progress: record.toProgress,
          stepSeq: effectSeqRef.current++,
        });
        schedule(startCaptureOrFinalize, stepDelay);
        return;
      }

      steps.forEach((stepProgress, idx) => {
        schedule(() => {
          if (moveCommitted) return;
          ludoSound.playHopTick(idx);
          setAnimatingToken({
            playerIndex: record.playerIndex,
            tokenId: record.tokenId,
            progress: stepProgress,
            stepSeq: effectSeqRef.current++,
          });
          if (idx === steps.length - 1) {
            schedule(startCaptureOrFinalize, stepDelay);
          }
        }, idx * stepDelay);
      });
    },
    [clearAllTimers, fastPace, finalizeMoveEffects, schedule, showBurst, showToast],
  );

  // Trigger animated dice roll with sound (uses pure seeded rollDice inside rules)
  const triggerRoll = useCallback(() => {
    const cur = stateRef.current;
    if (
      cur.status !== 'playing' ||
      cur.turnPhase !== 'awaiting_roll' ||
      isRolling ||
      animatingToken !== null ||
      flyingBackTokens.length > 0
    ) {
      return;
    }

    setIsRolling(true);
    ludoSound.playDiceRoll();

    const activeName = cur.players[cur.turnIndex].nameBn;
    const rollDuration = fastPace ? 55 : 210;
    let rollCommitted = false;

    const commitRoll = () => {
      if (rollCommitted) return;
      rollCommitted = true;
      clearAllTimers();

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
        ludoSound.playTurnPass();
        showToast('⚠️ পরপর ৩ বার ৬ — চাল বাতিল!', 'info');
        setStatusBannerBn(
          `⚠️ ${activeName} পরপর তিনবার ৬ তুলেছে — চাল বাতিল! এখন ${rolledState.players[rolledState.turnIndex].nameBn}-এর পালা।`,
        );
      } else if (outcome === 'no_moves') {
        ludoSound.playTurnPass();
        setStatusBannerBn(
          `${activeName} তুলেছে ${toBanglaDigits(rolledVal)} — কোনো বৈধ চাল নেই। এখন ${rolledState.players[rolledState.turnIndex].nameBn}-এর পালা।`,
        );
      } else {
        if (rolledVal === 6) {
          ludoSound.playSix();
          showToast('🎲 ছক্কা! +১ অতিরিক্ত চাল', 'six');
        }
        const legalCount = getLegalTokenIds(rolledState).length;
        setStatusBannerBn(
          `${activeName} তুলেছে ${toBanglaDigits(rolledVal)} — ${
            legalCount === 1
              ? 'হাইলাইট করা গুটি বা তার ঘর ট্যাপ করুন।'
              : 'যেকোনো হাইলাইট করা গুটি ট্যাপ করুন।'
          }`,
        );
      }
    };

    skipAnimationRef.current = commitRoll;

    if (!fastPace) {
      schedule(() => setDisplayDie(((displayDie + 1) % 6) + 1), 60);
      schedule(() => setDisplayDie(((displayDie + 3) % 6) + 1), 125);
    }

    schedule(commitRoll, rollDuration);
  }, [
    animatingToken,
    clearAllTimers,
    displayDie,
    fastPace,
    flyingBackTokens.length,
    isRolling,
    schedule,
    showToast,
  ]);

  // Fast, snappy automatic AI turns
  useEffect(() => {
    if (!isOpen || view !== 'offline' || showStartMenu || state.status !== 'playing') return;
    if (isRolling || animatingToken !== null || flyingBackTokens.length > 0) return;

    const activePlayer = state.players[state.turnIndex];
    if (!activePlayer?.isAi) return;

    const aiDelay = fastPace ? 45 : 210;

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
    flyingBackTokens.length,
    isOpen,
    isRolling,
    schedule,
    showStartMenu,
    state,
    triggerRoll,
    view,
  ]);

  const activePlayer = state.players[state.turnIndex];
  const isHumanTurn =
    !showStartMenu && state.status === 'playing' && activePlayer && !activePlayer.isAi;
  const isAnimating = isRolling || animatingToken !== null || flyingBackTokens.length > 0;

  const legalTokenSet = useMemo(() => {
    if (!isHumanTurn || state.turnPhase !== 'awaiting_move' || isAnimating) {
      return new Set<number>();
    }
    return new Set<number>(getLegalTokenIds(state));
  }, [isAnimating, isHumanTurn, state]);

  // Danger hints: ON for easy/medium (and local 2P), OFF on hard difficulty
  const showDangerHints = mode === 'pvp_2' || difficulty !== 'hard';
  const dangerTokenKeys = useMemo(() => {
    if (!showDangerHints || state.status !== 'playing') {
      return new Set<string>();
    }
    return getDangerTokenKeys(state);
  }, [showDangerHints, state]);

  const handleTokenClick = useCallback(
    (tokenId: number) => {
      if (!isHumanTurn || state.turnPhase !== 'awaiting_move' || isAnimating) {
        return;
      }
      if (!legalTokenSet.has(tokenId)) return;
      executeAnimatedMove(tokenId, state);
    },
    [executeAnimatedMove, isAnimating, isHumanTurn, legalTokenSet, state],
  );

  if (!isOpen) return null;

  const canHumanRoll =
    Boolean(isHumanTurn) && state.turnPhase === 'awaiting_roll' && !isAnimating;
  const yourPlayerIndex = mode === 'pvp_2' ? null : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/85 p-0.5 backdrop-blur-xs sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ludo-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[99dvh] w-full max-w-5xl flex-col overflow-y-auto rounded-2xl border border-cream-200 bg-cream-50 shadow-2xl sm:max-h-[96vh] sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Compact Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-cream-200 bg-white px-3 py-2 sm:px-5 sm:py-2.5">
          <div className="min-w-0">
            <h3
              id="ludo-title"
              className="font-display text-base font-extrabold text-paddy-950 sm:text-xl"
            >
              লুডু (Ludo)
            </h3>
            <p className="hidden text-xs text-soil-500 sm:block">
              ৫২ ঘরের ক্লাসিক লুডু • ৪ রঙ, নিরাপদ তারা ঘর ও এক্স্যাক্ট হোম নিয়ম
            </p>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            {view === 'offline' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    clearAllTimers();
                    setView('online');
                  }}
                  className="cursor-pointer rounded-xl border border-paddy-700/30 bg-paddy-50 px-2 py-1.5 text-[11px] font-bold text-paddy-900 transition hover:bg-paddy-100 sm:px-2.5 sm:text-xs"
                >
                  🌐 অনলাইন
                </button>
                <button
                  type="button"
                  data-testid="ludo-mute-toggle"
                  onClick={toggleMute}
                  className={`cursor-pointer rounded-xl border px-2 py-1.5 text-[11px] font-bold transition sm:px-2.5 sm:text-xs ${
                    muted
                      ? 'border-terracotta-500/40 bg-terracotta-100 text-terracotta-700'
                      : 'border-cream-200 bg-cream-50 text-soil-700 hover:bg-cream-100'
                  }`}
                  title={muted ? 'শব্দ চালু করুন' : 'শব্দ বন্ধ করুন'}
                >
                  {muted ? '🔇 মিউট' : '🔊 শব্দ'}
                </button>
                <button
                  type="button"
                  data-testid="ludo-fast-toggle"
                  onClick={() => setFastPace((prev) => !prev)}
                  className={`cursor-pointer rounded-xl border px-2 py-1.5 text-[11px] font-bold transition sm:px-2.5 sm:text-xs ${
                    fastPace
                      ? 'border-marigold-600 bg-marigold-400 text-paddy-950'
                      : 'border-cream-200 bg-cream-50 text-soil-700 hover:bg-cream-100'
                  }`}
                  title="এআই ও অ্যানিমেশনের গতি বাড়ান"
                >
                  ⚡ {fastPace ? 'দ্রুত: চালু' : 'দ্রুত'}
                </button>
                <button
                  type="button"
                  onClick={() => startNewGame()}
                  className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2 py-1.5 text-[11px] font-bold text-paddy-900 transition hover:border-paddy-500 hover:bg-paddy-50 sm:px-2.5 sm:text-xs"
                >
                  ↻ রিস্টার্ট
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setView('offline')}
                className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-xs font-bold text-soil-700 hover:bg-cream-100"
              >
                অফলাইন মোড
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2 py-1.5 text-[11px] font-bold text-soil-700 transition hover:bg-terracotta-100 hover:text-terracotta-700 sm:px-2.5 sm:text-xs"
            >
              হোমপেজ
            </button>
          </div>
        </div>

        {/* Main Content — either Online Ludo or Offline Ludo */}
        {view === 'online' ? (
          <LudoOnlineView
            initialRoomCode={initialRoomCode}
            onBackToOffline={() => setView('offline')}
            onBackHome={onClose}
          />
        ) : (
        <div className="space-y-2 p-2 sm:space-y-3 sm:p-4">
          <LudoHud
            state={state}
            statusBannerBn={statusBannerBn}
            yourPlayerIndex={yourPlayerIndex}
          />

          <div className="relative">
            <div className="grid grid-cols-1 items-center gap-2.5 sm:gap-4 lg:grid-cols-12">
              {/* Board */}
              <div className="lg:col-span-8">
                <LudoBoard
                  state={state}
                  legalTokenIds={legalTokenSet}
                  dangerTokenKeys={dangerTokenKeys}
                  animatingToken={animatingToken}
                  flyingBackTokens={flyingBackTokens}
                  boardBurst={boardBurst}
                  boardToast={boardToast}
                  interactive={Boolean(isHumanTurn)}
                  canSkipAnimation={isAnimating}
                  onTokenClick={handleTokenClick}
                  onSkipAnimation={skipActiveAnimation}
                />
              </div>

              {/* Dice & Quick Controls Panel */}
              <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-cream-200 bg-white p-3 shadow-xs sm:gap-3 sm:rounded-3xl sm:p-4 lg:col-span-4">
                <div className="space-y-2.5 sm:space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-4 w-4 rounded-full border border-white shadow-xs"
                        style={{
                          backgroundColor: LUDO_COLOR_META[activePlayer.color].fill,
                        }}
                      />
                      <span className="font-display text-base font-extrabold text-paddy-950 sm:text-lg">
                        {activePlayer.nameBn}
                      </span>
                    </div>
                    {isHumanTurn && (
                      <span className="rounded-full bg-paddy-100 px-2.5 py-0.5 text-[11px] font-extrabold text-paddy-900">
                        আপনার পালা
                      </span>
                    )}
                  </div>

                  <LudoDice
                    value={displayDie}
                    activeColor={activePlayer.color}
                    isRolling={isRolling}
                    canRoll={canHumanRoll}
                    awaitingMove={state.turnPhase === 'awaiting_move' && !isAnimating}
                    isHumanTurn={Boolean(isHumanTurn)}
                    canSkipAnimation={isAnimating}
                    onRoll={triggerRoll}
                    onSkipAnimation={skipActiveAnimation}
                  />

                  <div className="hidden rounded-2xl border border-cream-200 bg-cream-50 p-3 text-xs leading-relaxed text-soil-700 sm:block">
                    <p>
                      <strong className="text-paddy-950">টিপস:</strong> হাইলাইট করা গুটি বা তার
                      ঘরের যেকোনো জায়গায় ট্যাপ করুন। অ্যানিমেশন চলাকালে বোর্ডে ট্যাপ করে স্কিপ করা
                      যাবে।{' '}
                      {showDangerHints && (
                        <span>
                          কমলা <strong className="text-terracotta-700">(!)</strong> চিহ্ন মানে
                          পেছনে ৬ ঘরের মধ্যে প্রতিপক্ষ আছে।
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-200 pt-2.5 text-xs">
                  <span className="font-semibold text-soil-500">
                    মোট চাল: {toBanglaDigits(state.moveCount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearAllTimers();
                      setIsRolling(false);
                      setAnimatingToken(null);
                      setFlyingBackTokens([]);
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
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-soil-900/80 p-2 backdrop-blur-xs sm:rounded-3xl sm:p-4">
                <div className="w-full max-w-lg rounded-2xl border border-marigold-400/40 bg-cream-50 p-4 text-center shadow-2xl sm:rounded-3xl sm:p-6">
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
                  <div className="mt-3.5 text-left">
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
                      <div className="mb-1.5 flex items-center justify-between">
                        <p className="text-xs font-bold text-soil-600">এআই-এর দক্ষতা</p>
                        <span className="text-[11px] font-medium text-soil-500">
                          {difficulty === 'hard' ? 'বিপদ চিহ্ন বন্ধ' : 'বিপদ চিহ্ন (!) চালু'}
                        </span>
                      </div>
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
                    className="mt-4 w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-lg font-extrabold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800"
                  >
                    ▶ খেলা শুরু করুন
                  </button>
                </div>
              </div>
            )}

            {/* Victory & Rankings Overlay */}
            {state.status === 'finished' && !showStartMenu && (
              <div
                className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-paddy-950/80 p-3 backdrop-blur-xs sm:rounded-3xl sm:p-4"
                role="status"
                aria-live="polite"
              >
                <div className="w-full max-w-md rounded-3xl border border-marigold-400/45 bg-cream-50 p-5 text-center shadow-2xl sm:p-6">
                  <div className="text-4xl" aria-hidden="true">
                    🏆
                  </div>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                    {state.players[state.winnerIndex ?? 0].nameBn} জিতেছে!
                  </h4>
                  <p className="mt-1 text-xs font-medium text-soil-700">
                    সবার আগে ৪টি গুটি ঘরে পৌঁছে দিয়েছে ({toBanglaDigits(state.moveCount)} চালে)।
                  </p>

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
        )}
      </div>
    </div>
  );
}
