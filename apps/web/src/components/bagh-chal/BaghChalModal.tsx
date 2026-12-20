import { useCallback, useEffect, useMemo, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  BAGH_CHAL_AI_CONFIG,
  TIGER_WIN_CAPTURES,
  TOTAL_GOATS,
  applyMove,
  chooseAiMove,
  createInitialState,
  getBlockedTigerPoints,
  getGoatPlacementMoves,
  getStepMovesFrom,
  getTigerCapturesFrom,
  type AiDifficulty,
  type BaghChalState,
  type GameMode,
} from '../../games/bagh-chal';
import { BaghChalBoard } from './BaghChalBoard';
import { BaghChalHud } from './BaghChalHud';
import { BaghChalOnlineView } from './BaghChalOnlineView';

interface BaghChalModalProps {
  isOpen: boolean;
  initialView?: 'offline' | 'online';
  initialRoomCode?: string;
  onClose: () => void;
}

function generateSessionSeed(): number {
  return ((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0) || 1;
}

const MODE_OPTIONS: readonly { key: GameMode; labelBn: string; shortBn: string }[] = [
  { key: 'play_goat', labelBn: 'ছাগল হয়ে খেলুন', shortBn: 'ছাগল' },
  { key: 'play_tiger', labelBn: 'বাঘ হয়ে খেলুন', shortBn: 'বাঘ' },
  { key: 'pvp', labelBn: '২ জন', shortBn: '২ জন' },
];

export function BaghChalModal({
  isOpen,
  initialView = 'offline',
  initialRoomCode,
  onClose,
}: BaghChalModalProps) {
  const [view, setView] = useState<'offline' | 'online'>(initialView);
  const [mode, setMode] = useState<GameMode>('play_goat');
  const [difficulty, setDifficulty] = useState<AiDifficulty>('medium');
  const [showStartMenu, setShowStartMenu] = useState<boolean>(true);
  const [state, setState] = useState<BaghChalState>(() => createInitialState(20260420));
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

  // Lock body scroll & Escape handler while modal is open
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

  const isAiTurn =
    view === 'offline' &&
    !showStartMenu &&
    state.status === 'playing' &&
    ((mode === 'play_goat' && state.turn === 'tiger') ||
      (mode === 'play_tiger' && state.turn === 'goat'));

  // Run AI move cleanly on AI's turn (supports both AI Tigers and AI Goats!)
  useEffect(() => {
    if (!isOpen || !isAiTurn) return;

    setAiThinking(true);
    setSelectedPoint(null);

    const timer = window.setTimeout(() => {
      const { move, nextRngState } = chooseAiMove(state, difficulty);
      setAiThinking(false);
      if (!move) return;
      const next = applyMove({ ...state, rngState: nextRngState }, move);
      setState(next);
    }, 360);

    return () => {
      window.clearTimeout(timer);
      setAiThinking(false);
    };
  }, [difficulty, isAiTurn, isOpen, state]);

  const blockedTigerSet = useMemo(
    () => new Set<number>(getBlockedTigerPoints(state.board)),
    [state.board],
  );

  const { placementTargets, stepTargets, captureTargets } = useMemo(() => {
    const placements = new Set<number>();
    const steps = new Set<number>();
    const captures = new Map<number, number>();

    if (showStartMenu || state.status !== 'playing' || isAiTurn || aiThinking) {
      return { placementTargets: placements, stepTargets: steps, captureTargets: captures };
    }

    if (state.turn === 'goat' && state.phase === 'placement') {
      for (const m of getGoatPlacementMoves(state.board)) {
        placements.add(m.to);
      }
      return { placementTargets: placements, stepTargets: steps, captureTargets: captures };
    }

    if (selectedPoint !== null) {
      if (state.turn === 'tiger' && state.board[selectedPoint] === 'tiger') {
        for (const c of getTigerCapturesFrom(state.board, selectedPoint)) {
          captures.set(c.to, c.over);
        }
        for (const s of getStepMovesFrom(state.board, 'tiger', selectedPoint)) {
          steps.add(s.to);
        }
      } else if (
        state.turn === 'goat' &&
        state.phase === 'movement' &&
        state.board[selectedPoint] === 'goat'
      ) {
        for (const s of getStepMovesFrom(state.board, 'goat', selectedPoint)) {
          steps.add(s.to);
        }
      }
    }

    return { placementTargets: placements, stepTargets: steps, captureTargets: captures };
  }, [aiThinking, isAiTurn, selectedPoint, showStartMenu, state]);

  const handlePointClick = useCallback(
    (pointId: number) => {
      if (showStartMenu || isAiTurn || aiThinking || state.status !== 'playing') return;

      // 1. Goat placement phase: tap any empty point to place a goat
      if (state.turn === 'goat' && state.phase === 'placement') {
        if (placementTargets.has(pointId)) {
          setState((prev) => applyMove(prev, { kind: 'place', side: 'goat', to: pointId }));
          setSelectedPoint(null);
        }
        return;
      }

      // 2. Execute tiger capture if highlighted capture landing tapped
      if (selectedPoint !== null && state.turn === 'tiger' && captureTargets.has(pointId)) {
        const over = captureTargets.get(pointId)!;
        setState((prev) =>
          applyMove(prev, {
            kind: 'capture',
            side: 'tiger',
            from: selectedPoint,
            over,
            to: pointId,
          }),
        );
        setSelectedPoint(null);
        return;
      }

      // 3. Execute step move (tiger or movement-phase goat)
      if (selectedPoint !== null && stepTargets.has(pointId)) {
        setState((prev) =>
          applyMove(prev, {
            kind: 'step',
            side: prev.turn,
            from: selectedPoint,
            to: pointId,
          }),
        );
        setSelectedPoint(null);
        return;
      }

      // 4. Select/deselect own movable piece
      if (state.board[pointId] === state.turn) {
        setSelectedPoint((prev) => (prev === pointId ? null : pointId));
      } else {
        setSelectedPoint(null);
      }
    },
    [aiThinking, captureTargets, isAiTurn, placementTargets, selectedPoint, showStartMenu, state, stepTargets],
  );

  if (!isOpen) return null;

  const isGameOver = state.status === 'won' || state.status === 'draw';

  let resultTitleBn = '';
  let resultReasonBn = '';
  if (state.status === 'won') {
    resultTitleBn = state.winner === 'tiger' ? 'বাঘ জিতেছে!' : 'ছাগল জিতেছে!';
    if (state.winReason === 'five_captured') {
      resultReasonBn = 'বাঘ ৫টি ছাগল শিকার করে বিজয়ী হয়েছে।';
    } else if (state.winReason === 'tigers_blocked') {
      resultReasonBn = 'সব ৪টি বাঘের চাল সম্পূর্ণ বন্ধ হয়ে গেছে!';
    } else {
      resultReasonBn = 'ছাগলের কোনো বৈধ চাল অবশিষ্ট নেই।';
    }
  } else if (state.status === 'draw') {
    resultTitleBn = 'ম্যাচ ড্র হয়েছে!';
    resultReasonBn =
      state.drawReason === 'threefold_repetition'
        ? 'বোর্ডের একই অবস্থান ৩ বার পুনরাবৃত্তি হয়েছে।'
        : 'চালের পর্বে টানা ৫০ চালে কোনো শিকার হয়নি।';
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/80 p-2 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bagh-chal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[97vh] w-full max-w-4xl flex-col overflow-y-auto rounded-2xl border border-cream-200 bg-cream-50 shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between gap-2 border-b border-cream-200 bg-white px-4 py-2.5 sm:px-5">
          <div>
            <h3
              id="bagh-chal-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              বাঘ-ছাগল (Bagh-Chal)
            </h3>
            <p className="text-[11px] text-soil-500 sm:text-xs">
              ৪ বাঘ বনাম ২০ ছাগলের ঐতিহ্যবাহী অপ্রতিসম বুদ্ধির লড়াই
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

        {/* Playable Area */}
        {view === 'online' ? (
          <BaghChalOnlineView
            initialRoomCode={initialRoomCode}
            onBackToOffline={() => setView('offline')}
            onBackHome={onClose}
          />
        ) : (
        <div className="space-y-3 p-3 sm:p-5">
          <BaghChalHud
            state={state}
            mode={mode}
            blockedTigerCount={blockedTigerSet.size}
            aiThinking={aiThinking}
          />

          <div className="relative">
            <BaghChalBoard
              state={state}
              selectedPoint={selectedPoint}
              placementTargets={placementTargets}
              stepTargets={stepTargets}
              captureTargets={captureTargets}
              blockedTigers={blockedTigerSet}
              disabled={showStartMenu || isAiTurn || aiThinking || isGameOver}
              onPointClick={handlePointClick}
            />

            {/* Start / Mode Select Overlay */}
            {showStartMenu && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-3xl bg-soil-900/80 p-4 backdrop-blur-xs">
                <div className="w-full max-w-md rounded-3xl border border-marigold-400/40 bg-cream-50 p-5 text-center shadow-2xl sm:p-6">
                  <span className="inline-flex items-center gap-1 rounded-full bg-marigold-100 px-3 py-1 text-xs font-bold text-soil-900">
                    🐅 ৪ বাঘ বনাম ২০ ছাগল 🐐
                  </span>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
                    বাঘ-ছাগল
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-soil-700 sm:text-sm">
                    বাঘ ৫টি ছাগল শিকার করলে জিতবে; ছাগল সব ৪টি বাঘকে আটকে ফেললে জিতবে।
                    প্রথমে ছাগল বসানো শুরু হয়!
                  </p>

                  {/* Mode select */}
                  <div className="mt-4 text-left">
                    <p className="mb-1.5 text-xs font-bold text-soil-600">খেলার মোড বেছে নিন</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setMode(opt.key)}
                          className={`cursor-pointer rounded-xl border px-2 py-2.5 text-xs font-bold transition ${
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

                  {/* AI Difficulty */}
                  {mode !== 'pvp' && (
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
                            {BAGH_CHAL_AI_CONFIG[diff].labelBn}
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
                    {state.status === 'draw' ? '🤝' : state.winner === 'tiger' ? '🐅' : '🐐'}
                  </div>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                    {resultTitleBn}
                  </h4>
                  <p className="mt-1 text-xs font-medium text-soil-700 sm:text-sm">
                    {resultReasonBn}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-cream-200 bg-white p-3">
                    <div>
                      <p className="font-display text-lg font-extrabold text-paddy-800">
                        {toBanglaDigits(state.goatsPlaced)}/{toBanglaDigits(TOTAL_GOATS)}
                      </p>
                      <p className="text-[11px] font-semibold text-soil-500">ছাগল বসানো</p>
                    </div>
                    <div className="border-x border-cream-200">
                      <p className="font-display text-lg font-extrabold text-terracotta-700">
                        {toBanglaDigits(state.goatsCaptured)}/{toBanglaDigits(TIGER_WIN_CAPTURES)}
                      </p>
                      <p className="text-[11px] font-semibold text-soil-500">বাঘের শিকার</p>
                    </div>
                    <div>
                      <p className="font-display text-lg font-extrabold text-soil-900">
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
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => startNewGame(opt.key, difficulty)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 font-bold transition ${
                      mode === opt.key
                        ? 'bg-paddy-800 text-white'
                        : 'text-soil-700 hover:text-soil-900'
                    }`}
                  >
                    {opt.shortBn}
                  </button>
                ))}
              </div>

              {mode !== 'pvp' && (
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
                      {BAGH_CHAL_AI_CONFIG[diff].labelBn}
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
