import { useCallback, useEffect, useMemo, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  SHOLO_GUTI_AI_CONFIG,
  applyChainJump,
  applyMove,
  applySingleStep,
  chooseAiMove,
  countPieces,
  createInitialState,
  endCaptureChain,
  getSingleJumpsFrom,
  getStepMovesForPiece,
  type AiDifficulty,
  type GameMode,
  type SholoGutiState,
} from '../../games/sholo-guti';
import { SholoGutiBoard } from './SholoGutiBoard';
import { SholoGutiHud } from './SholoGutiHud';
import { SholoGutiOnlineView } from './SholoGutiOnlineView';

interface SholoGutiModalProps {
  isOpen: boolean;
  initialView?: 'offline' | 'online';
  initialRoomCode?: string;
  onClose: () => void;
}

function generateSessionSeed(): number {
  return ((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0) || 1;
}

export function SholoGutiModal({
  isOpen,
  initialView = 'offline',
  initialRoomCode,
  onClose,
}: SholoGutiModalProps) {
  const [view, setView] = useState<'offline' | 'online'>(initialView);
  const [mode, setMode] = useState<GameMode>('ai');
  const [difficulty, setDifficulty] = useState<AiDifficulty>('medium');
  const [showStartMenu, setShowStartMenu] = useState<boolean>(true);
  const [state, setState] = useState<SholoGutiState>(() => createInitialState(20260420));
  const [selectedPoint, setSelectedPoint] = useState<number | null>(null);
  const [aiThinking, setAiThinking] = useState<boolean>(false);

  const startNewGame = useCallback((nextMode?: GameMode, nextDiff?: AiDifficulty) => {
    if (nextMode) setMode(nextMode);
    if (nextDiff) setDifficulty(nextDiff);
    setState(createInitialState(generateSessionSeed()));
    setSelectedPoint(null);
    setAiThinking(false);
    setShowStartMenu(false);
  }, []);

  // Modal lifecycle: lock body scroll, Escape closes, reset to menu on open
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setView(initialView);
    setShowStartMenu(true);
    setState(createInitialState(generateSessionSeed()));
    setSelectedPoint(null);
    setAiThinking(false);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [initialView, isOpen, onClose]);

  // Trigger AI turn smoothly when mode === 'ai' and turn === 'top'
  useEffect(() => {
    if (!isOpen || view !== 'offline' || showStartMenu || mode !== 'ai') return;
    if (state.status !== 'playing' || state.turn !== 'top' || state.activeChain !== null) return;

    setAiThinking(true);
    setSelectedPoint(null);

    const timer = window.setTimeout(() => {
      const { move, nextRngState } = chooseAiMove(state, difficulty);
      setAiThinking(false);
      if (!move) return;

      const nextState = applyMove({ ...state, rngState: nextRngState }, move);
      setState(nextState);
    }, 380);

    return () => {
      window.clearTimeout(timer);
      setAiThinking(false);
    };
  }, [difficulty, isOpen, mode, showStartMenu, state]);

  // Keep selectedPoint locked to activeChain piece whenever a chain is active
  const effectiveSelected = state.activeChain ? state.activeChain.pieceAt : selectedPoint;

  const { stepTargets, captureTargets } = useMemo(() => {
    const steps = new Set<number>();
    const captures = new Map<number, number>();

    if (state.status !== 'playing' || effectiveSelected === null || aiThinking) {
      return { stepTargets: steps, captureTargets: captures };
    }

    // During a capture chain, ONLY continuation captures are legal (no steps!)
    const jumps = getSingleJumpsFrom(state.board, state.turn, effectiveSelected);
    for (const j of jumps) {
      captures.set(j.to, j.over);
    }

    if (state.activeChain === null) {
      const legalSteps = getStepMovesForPiece(state.board, state.turn, effectiveSelected);
      for (const s of legalSteps) {
        steps.add(s.to);
      }
    }

    return { stepTargets: steps, captureTargets: captures };
  }, [aiThinking, effectiveSelected, state]);

  const handlePointClick = useCallback(
    (pointId: number) => {
      if (showStartMenu || aiThinking || state.status !== 'playing') return;
      if (mode === 'ai' && state.turn === 'top') return;

      // 1. If a legal capture target was tapped -> execute one jump (may open/continue chain)
      if (effectiveSelected !== null && captureTargets.has(pointId)) {
        const next = applyChainJump(state, effectiveSelected, pointId);
        setState(next);
        setSelectedPoint(next.activeChain ? next.activeChain.pieceAt : null);
        return;
      }

      // 2. If mid-chain, ignore any non-capture click (player must jump or click "চাল শেষ")
      if (state.activeChain !== null) {
        return;
      }

      // 3. If a legal step target was tapped -> execute step
      if (effectiveSelected !== null && stepTargets.has(pointId)) {
        const next = applySingleStep(state, effectiveSelected, pointId);
        setState(next);
        setSelectedPoint(null);
        return;
      }

      // 4. Otherwise select/deselect own piece
      if (state.board[pointId] === state.turn) {
        setSelectedPoint((prev) => (prev === pointId ? null : pointId));
      } else {
        setSelectedPoint(null);
      }
    },
    [aiThinking, captureTargets, effectiveSelected, mode, showStartMenu, state, stepTargets],
  );

  const handleEndChain = useCallback(() => {
    if (!state.activeChain) return;
    setState((prev) => endCaptureChain(prev));
    setSelectedPoint(null);
  }, [state.activeChain]);

  if (!isOpen) return null;

  const isGameOver = state.status === 'won' || state.status === 'draw';
  const winnerText =
    state.status === 'draw'
      ? 'ম্যাচ ড্র হয়েছে!'
      : state.winner === 'bottom'
        ? 'খেলোয়াড় ১ (লাল) জিতেছে!'
        : mode === 'ai'
          ? 'এআই বট (কালো) জিতেছে!'
          : 'খেলোয়াড় ২ (কালো) জিতেছে!';

  const resultReasonText =
    state.status === 'draw'
      ? 'টানা ৮০ চালে কোনো গুটি কাটা হয়নি।'
      : state.winReason === 'blockade'
        ? 'প্রতিপক্ষের কোনো বৈধ চাল বাকি নেই (ব্লকেড)!'
        : 'প্রতিপক্ষের সব ১৬টি গুটি কেটে ফেলেছে!';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/80 p-2 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sholo-guti-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[97vh] w-full max-w-4xl flex-col overflow-y-auto rounded-2xl border border-cream-200 bg-cream-50 shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b border-cream-200 bg-white px-4 py-2.5 sm:px-5">
          <div>
            <h3
              id="sholo-guti-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              ১৬ গুটি (Sholo Guti)
            </h3>
            <p className="text-[11px] text-soil-500 sm:text-xs">
              গ্রামবাংলার ঐতিহ্যবাহী ৩৭-ঘরের কৌশলগত বোর্ড খেলা
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {view === 'offline' ? (
              <>
                <button
                  type="button"
                  onClick={() => setView('online')}
                  className="cursor-pointer rounded-xl border border-paddy-700/30 bg-paddy-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900 hover:bg-paddy-100"
                >
                  🌐 অনলাইন
                </button>
                <button
                  type="button"
                  onClick={() => startNewGame()}
                  className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900 transition hover:border-paddy-500 hover:bg-paddy-50 sm:text-sm"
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
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-bold text-soil-700 transition hover:bg-terracotta-100 hover:text-terracotta-700"
            >
              হোমপেজ
            </button>
          </div>
        </div>

        {/* Main Content */}
        {view === 'online' ? (
          <SholoGutiOnlineView
            initialRoomCode={initialRoomCode}
            onBackToOffline={() => setView('offline')}
            onBackHome={onClose}
          />
        ) : (
        <div className="relative space-y-3 p-3 sm:p-5">
          <SholoGutiHud
            state={state}
            mode={mode}
            aiThinking={aiThinking}
            onEndChain={handleEndChain}
          />

          <div className="relative">
            <SholoGutiBoard
              state={state}
              selectedPoint={effectiveSelected}
              stepTargets={stepTargets}
              captureTargets={captureTargets}
              disabled={showStartMenu || aiThinking || isGameOver}
              onPointClick={handlePointClick}
            />

            {/* Start / Mode Selection Overlay */}
            {showStartMenu && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-3xl bg-soil-900/80 p-4 backdrop-blur-xs">
                <div className="w-full max-w-md rounded-3xl border border-marigold-400/40 bg-cream-50 p-5 text-center shadow-2xl sm:p-6">
                  <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-100 px-3 py-1 text-xs font-bold text-terracotta-700">
                    ♟️ বাংলার চিরচেনা কৌশল
                  </span>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
                    ১৬ গুটি
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-soil-700 sm:text-sm">
                    নিজের ১৬টি লাল গুটি নিয়ে প্রতিপক্ষের সব গুটি কাটুন বা চাল বন্ধ করে দিন।
                    চেইন ক্যাপচারে এক চালে একাধিক গুটি কাটা যায়!
                  </p>

                  {/* Mode Selector */}
                  <div className="mt-4 text-left">
                    <p className="mb-1.5 text-xs font-bold text-soil-600">খেলার মোড</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMode('ai')}
                        className={`cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition sm:text-sm ${
                          mode === 'ai'
                            ? 'border-paddy-700 bg-paddy-800 text-white shadow-xs'
                            : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                        }`}
                      >
                        এআই-এর সাথে
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('pvp')}
                        className={`cursor-pointer rounded-xl border py-2.5 text-xs font-bold transition sm:text-sm ${
                          mode === 'pvp'
                            ? 'border-paddy-700 bg-paddy-800 text-white shadow-xs'
                            : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                        }`}
                      >
                        ২ জন খেলোয়াড়
                      </button>
                    </div>
                  </div>

                  {/* AI Difficulty */}
                  {mode === 'ai' && (
                    <div className="mt-3 text-left">
                      <p className="mb-1.5 text-xs font-bold text-soil-600">এআই-এর দক্ষতা</p>
                      <div className="grid grid-cols-3 gap-2">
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
                            {SHOLO_GUTI_AI_CONFIG[diff].labelBn}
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

            {/* Win / Draw Result Overlay */}
            {isGameOver && !showStartMenu && (
              <div
                className="absolute inset-0 z-20 flex items-center justify-center rounded-3xl bg-paddy-950/80 p-4 backdrop-blur-xs"
                role="status"
                aria-live="polite"
              >
                <div className="w-full max-w-sm rounded-3xl border border-marigold-400/45 bg-cream-50 p-6 text-center shadow-2xl">
                  <div className="text-4xl" aria-hidden="true">
                    {state.status === 'draw' ? '🤝' : '🏆'}
                  </div>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                    {winnerText}
                  </h4>
                  <p className="mt-1 text-xs font-medium text-soil-700 sm:text-sm">
                    {resultReasonText}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-cream-200 bg-white p-3">
                    <div>
                      <p className="font-display text-lg font-extrabold text-red-700">
                        {toBanglaDigits(countPieces(state.board, 'bottom'))}
                      </p>
                      <p className="text-[11px] font-semibold text-soil-500">লাল বাকি</p>
                    </div>
                    <div className="border-x border-cream-200">
                      <p className="font-display text-lg font-extrabold text-soil-900">
                        {toBanglaDigits(countPieces(state.board, 'top'))}
                      </p>
                      <p className="text-[11px] font-semibold text-soil-500">কালো বাকি</p>
                    </div>
                    <div>
                      <p className="font-display text-lg font-extrabold text-paddy-800">
                        {toBanglaDigits(state.moveCount)}
                      </p>
                      <p className="text-[11px] font-semibold text-soil-500">মোট চাল</p>
                    </div>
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

          {/* Bottom Quick Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cream-200 bg-white px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-xl bg-cream-100 p-0.5">
                <button
                  type="button"
                  onClick={() => startNewGame('ai', difficulty)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 font-bold transition ${
                    mode === 'ai' ? 'bg-paddy-800 text-white' : 'text-soil-700 hover:text-soil-900'
                  }`}
                >
                  এআই
                </button>
                <button
                  type="button"
                  onClick={() => startNewGame('pvp', difficulty)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 font-bold transition ${
                    mode === 'pvp' ? 'bg-paddy-800 text-white' : 'text-soil-700 hover:text-soil-900'
                  }`}
                >
                  ২ জন
                </button>
              </div>

              {mode === 'ai' && (
                <div className="inline-flex rounded-xl bg-cream-100 p-0.5">
                  {(['easy', 'medium', 'hard'] as AiDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => setDifficulty(diff)}
                      className={`cursor-pointer rounded-lg px-2 py-1 font-semibold transition ${
                        difficulty === diff
                          ? 'bg-marigold-500 text-paddy-950'
                          : 'text-soil-700 hover:text-soil-900'
                      }`}
                    >
                      {SHOLO_GUTI_AI_CONFIG[diff].labelBn}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowStartMenu(true)}
              className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1 font-bold text-soil-700 hover:bg-cream-100"
            >
              সেটিংস
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
