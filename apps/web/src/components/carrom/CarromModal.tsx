import {
  CARROM_CONFIG as CFG,
  CARROM_QUEEN_STATUS_LABELS_BN,
  applyCarromShot,
  createCarromMatch,
  getBaselineY,
  setStrikerX,
  startNextBoard,
  stepWithAccumulator,
  type CarromDifficulty,
  type CarromEvent,
  type CarromMode,
  type CarromPhase,
  type CarromPlayerIndex,
  type CarromQueenStatus,
  type CarromState,
} from '@gram-bangla/shared/carrom';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { CarromAudio } from '../../games/carrom/audio';
import {
  buildCarromBoardTexture,
  createCarromEffects,
  renderCarromFrame,
  spawnCarromParticles,
  updateCarromEffects,
  type CarromAimGuide,
} from '../../games/carrom/renderer';
import { CarromOnlineView } from './CarromOnlineView';

interface CarromModalProps {
  isOpen: boolean;
  initialView?: 'offline' | 'online';
  initialRoomCode?: string;
  onClose: () => void;
}

interface CarromHudSnapshot {
  phase: CarromPhase;
  mode: CarromMode;
  difficulty: CarromDifficulty;
  boardNumber: number;
  turn: CarromPlayerIndex;
  scores: [number, number];
  boardScores: [number, number];
  boardsWon: [number, number];
  whiteLeft: number;
  blackLeft: number;
  queenStatus: CarromQueenStatus;
  strikerX: number;
  shotCount: number;
  lastMessageBn: string | null;
  lastFoulBn: string | null;
  lastBoardWinner: CarromPlayerIndex | 'draw' | null;
  matchWinner: CarromPlayerIndex | 'draw' | null;
}

interface PointerInteraction {
  mode: 'none' | 'slide' | 'aim';
  pointerId: number | null;
  aim: CarromAimGuide | null;
}

function generateSeed(): number {
  return ((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0) || 1;
}

function formatSignedBangla(n: number): string {
  if (n < 0) return `-${toBanglaDigits(Math.abs(n))}`;
  return toBanglaDigits(n);
}

function extractHud(state: CarromState): CarromHudSnapshot {
  let whiteLeft = 0;
  let blackLeft = 0;
  for (const c of state.coins) {
    if (c.pocketed) continue;
    if (c.kind === 'white') whiteLeft += 1;
    else if (c.kind === 'black') blackLeft += 1;
  }
  return {
    phase: state.phase,
    mode: state.mode,
    difficulty: state.difficulty,
    boardNumber: state.boardNumber,
    turn: state.turn,
    scores: [state.scores[0], state.scores[1]],
    boardScores: [state.boardScores[0], state.boardScores[1]],
    boardsWon: [state.boardsWon[0], state.boardsWon[1]],
    whiteLeft,
    blackLeft,
    queenStatus: state.queenStatus,
    strikerX: Math.round(state.striker.x),
    shotCount: state.shotCount,
    lastMessageBn: state.lastMessageBn,
    lastFoulBn: state.lastFoulBn,
    lastBoardWinner: state.lastBoardWinner,
    matchWinner: state.matchWinner,
  };
}

export function CarromModal({
  isOpen,
  initialView = 'offline',
  initialRoomCode,
  onClose,
}: CarromModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardTexRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<CarromAudio>(new CarromAudio());
  const fxRef = useRef(createCarromEffects());
  const accumulatorRef = useRef(0);
  const lastWallMsRef = useRef(0);

  const [viewMode, setViewMode] = useState<'offline' | 'online'>(initialView);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [mode, setMode] = useState<CarromMode>('ai');
  const [difficulty, setDifficulty] = useState<CarromDifficulty>('medium');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [livePowerPct, setLivePowerPct] = useState<number>(0);

  const matchRef = useRef<CarromState>(
    createCarromMatch({ seed: generateSeed(), mode: 'ai', difficulty: 'medium' }, true),
  );
  const [hud, setHud] = useState<CarromHudSnapshot>(() => extractHud(matchRef.current));

  const pointerRef = useRef<PointerInteraction>({
    mode: 'none',
    pointerId: null,
    aim: null,
  });

  const syncHud = useCallback(() => {
    setHud(extractHud(matchRef.current));
  }, []);

  const handleEvents = useCallback((events: CarromEvent[]) => {
    const audio = audioRef.current;
    const fx = fxRef.current;

    for (const ev of events) {
      switch (ev.type) {
        case 'strike':
          audio.playStrike(ev.power);
          spawnCarromParticles(fx, ev.x, ev.y, '#fde68a', 6);
          break;
        case 'coin_hit':
          audio.playCoinHit(ev.intensity);
          spawnCarromParticles(fx, ev.x, ev.y, '#fef3c7', 5);
          break;
        case 'cushion_hit':
          audio.playCushionHit(ev.intensity);
          break;
        case 'pocket':
          if (ev.kind === 'striker') {
            audio.playFoul();
            spawnCarromParticles(fx, ev.x, ev.y, '#ef4444', 12);
          } else if (ev.kind === 'queen') {
            audio.playPocket(true);
            spawnCarromParticles(fx, ev.x, ev.y, '#fb7185', 16);
          } else {
            audio.playPocket(false);
            spawnCarromParticles(
              fx,
              ev.x,
              ev.y,
              ev.kind === 'white' ? '#fef9c3' : '#94a3b8',
              10,
            );
          }
          break;
        case 'foul':
          audio.playFoul();
          break;
        case 'queen_covered':
        case 'board_won':
        case 'match_won':
          audio.playWinChord();
          break;
        case 'queen_returned':
          audio.playFoul();
          break;
        case 'queen_pocketed':
          break;
      }
    }
  }, []);

  const startNewMatch = useCallback(
    (opts?: { mode?: CarromMode; difficulty?: CarromDifficulty; inMenu?: boolean }) => {
      const nextMode = opts?.mode ?? mode;
      const nextDiff = opts?.difficulty ?? difficulty;
      accumulatorRef.current = 0;
      lastWallMsRef.current = Date.now();
      pointerRef.current = { mode: 'none', pointerId: null, aim: null };
      setLivePowerPct(0);

      matchRef.current = createCarromMatch(
        {
          seed: generateSeed(),
          mode: nextMode,
          difficulty: nextDiff,
        },
        opts?.inMenu ?? false,
      );
      syncHud();
    },
    [difficulty, mode, syncHud],
  );

  // Modal lifecycle, Escape key, scroll lock, and fixed-timestep rAF + wall-clock loop
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (!boardTexRef.current) {
      boardTexRef.current = buildCarromBoardTexture();
    }

    setViewMode(initialView);
    startNewMatch({ inMenu: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    let rafId = 0;
    let lastRenderTs = 0;
    lastWallMsRef.current = Date.now();

    const stepPhysicsByWallClock = (nowMs: number) => {
      const match = matchRef.current;
      if (match.phase !== 'simulating' && match.phase !== 'ai_thinking') {
        lastWallMsRef.current = nowMs;
        return;
      }

      let remaining = Math.min(0.25, Math.max(0, (nowMs - lastWallMsRef.current) / 1000));
      lastWallMsRef.current = nowMs;

      const prevPhase = match.phase;
      const prevTurn = match.turn;
      const prevBoard = match.boardNumber;
      const prevShots = match.shotCount;
      let anyRuleEvent = false;

      while (remaining > 1e-6 && (match.phase === 'simulating' || match.phase === 'ai_thinking')) {
        const slice = Math.min(CFG.MAX_FRAME_DT, remaining);
        remaining -= slice;
        const res = stepWithAccumulator(match, slice, accumulatorRef.current);
        accumulatorRef.current = res.accumulator;
        if (res.events.length > 0) {
          handleEvents(res.events);
          if (
            res.events.some(
              (ev) =>
                ev.type === 'pocket' ||
                ev.type === 'foul' ||
                ev.type === 'queen_covered' ||
                ev.type === 'queen_returned' ||
                ev.type === 'board_won' ||
                ev.type === 'match_won',
            )
          ) {
            anyRuleEvent = true;
          }
        }
      }

      if (
        anyRuleEvent ||
        match.phase !== prevPhase ||
        match.turn !== prevTurn ||
        match.boardNumber !== prevBoard ||
        match.shotCount !== prevShots
      ) {
        syncHud();
      }
    };

    const tick = (ts: number) => {
      if (!lastRenderTs) lastRenderTs = ts;
      const visualDt = Math.min(CFG.MAX_FRAME_DT, Math.max(0, (ts - lastRenderTs) / 1000));
      lastRenderTs = ts;

      if (viewModeRef.current !== 'online') {
        stepPhysicsByWallClock(Date.now());
        updateCarromEffects(fxRef.current, visualDt);

        const canvas = canvasRef.current;
        const tex = boardTexRef.current;
        if (canvas && tex) {
          renderCarromFrame(canvas, tex, matchRef.current, fxRef.current, pointerRef.current.aim);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
    // Intentionally tied only to modal open/close lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const isHumanTurn =
    hud.phase === 'place_and_aim' && !(hud.mode === 'ai' && hud.turn === 1);

  const toBoardPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: CFG.CENTER, y: CFG.CENTER };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CFG.BOARD_SIZE,
      y: ((clientY - rect.top) / rect.height) * CFG.BOARD_SIZE,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    audioRef.current.unlock();
    const match = matchRef.current;
    if (match.phase !== 'place_and_aim') return;
    if (match.mode === 'ai' && match.turn === 1) return;

    const pt = toBoardPoint(e.clientX, e.clientY);
    const s = match.striker;
    const distToStriker = Math.hypot(pt.x - s.x, pt.y - s.y);
    const baselineY = getBaselineY(match.turn);

    // 1. Grabbed directly on/near striker -> pull back to aim & shoot
    if (distToStriker <= CFG.STRIKER_RADIUS + 34) {
      pointerRef.current = {
        mode: 'aim',
        pointerId: e.pointerId,
        aim: null,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // 2. Tapped/dragged anywhere along the player's baseline zone -> slide striker horizontally
    if (
      Math.abs(pt.y - baselineY) <= 44 &&
      pt.x >= CFG.BASELINE_X_MIN - 28 &&
      pt.x <= CFG.BASELINE_X_MAX + 28
    ) {
      setStrikerX(match, pt.x);
      syncHud();
      pointerRef.current = {
        mode: 'slide',
        pointerId: e.pointerId,
        aim: null,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = pointerRef.current;
    if (inter.mode === 'none' || inter.pointerId !== e.pointerId) return;

    const match = matchRef.current;
    if (match.phase !== 'place_and_aim') return;

    const pt = toBoardPoint(e.clientX, e.clientY);

    if (inter.mode === 'slide') {
      setStrikerX(match, pt.x);
      syncHud();
      return;
    }

    if (inter.mode === 'aim') {
      const s = match.striker;
      const dx = s.x - pt.x;
      const dy = s.y - pt.y;
      const dist = Math.hypot(dx, dy);

      if (dist < CFG.MIN_DRAG_DIST) {
        inter.aim = null;
        setLivePowerPct(0);
      } else {
        const clampedDist = Math.min(CFG.MAX_DRAG_DIST, dist);
        const power = Math.max(
          CFG.MIN_SHOT_POWER,
          Math.min(CFG.MAX_SHOT_POWER, clampedDist / CFG.MAX_DRAG_DIST),
        );
        inter.aim = {
          angle: Math.atan2(dy, dx),
          power,
          dragDist: clampedDist,
        };
        setLivePowerPct(Math.round(power * 100));
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = pointerRef.current;
    if (inter.mode === 'none' || inter.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const aim = inter.aim;
    pointerRef.current = { mode: 'none', pointerId: null, aim: null };
    setLivePowerPct(0);

    if (inter.mode === 'aim' && aim) {
      const match = matchRef.current;
      if (match.phase === 'place_and_aim') {
        lastWallMsRef.current = Date.now();
        accumulatorRef.current = 0;
        const events = applyCarromShot(match, {
          turn: match.turn,
          strikerX: match.striker.x,
          angle: aim.angle,
          power: aim.power,
        });
        handleEvents(events);
        syncHud();
      }
    }
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isHumanTurn) return;
    setStrikerX(matchRef.current, Number(e.target.value));
    syncHud();
  };

  const handleToggleMute = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      audioRef.current.enabled = next;
      return next;
    });
  };

  const handleNextBoard = () => {
    audioRef.current.unlock();
    startNextBoard(matchRef.current);
    lastWallMsRef.current = Date.now();
    accumulatorRef.current = 0;
    syncHud();
  };

  const p1Name = hud.mode === 'ai' ? 'আপনি (সাদা)' : 'খেলোয়াড় ১ (সাদা)';
  const p2Name =
    hud.mode === 'ai'
      ? `এআই • ${CFG.AI_PRESETS[hud.difficulty].labelBn} (কালো)`
      : 'খেলোয়াড় ২ (কালো)';

  const turnLabelBn =
    hud.phase === 'simulating'
      ? 'গুটি চলছে...'
      : hud.phase === 'ai_thinking'
        ? 'এআই নিশানা করছে...'
        : hud.turn === 0
          ? hud.mode === 'ai'
            ? 'আপনার চাল (সাদা)'
            : 'খেলোয়াড় ১-এর চাল (সাদা)'
          : hud.mode === 'ai'
            ? 'এআই-এর চাল (কালো)'
            : 'খেলোয়াড় ২-এর চাল (কালো)';

  const queenPillColor =
    hud.queenStatus === 'covered'
      ? 'bg-paddy-100 text-paddy-900 border-paddy-400'
      : hud.queenStatus === 'pending_cover'
        ? 'bg-rose-100 text-rose-800 border-rose-400 animate-pulse'
        : hud.queenStatus === 'returned'
          ? 'bg-marigold-100 text-soil-900 border-marigold-400'
          : 'bg-cream-100 text-soil-800 border-cream-200';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/80 p-1.5 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="carrom-modal-title"
    >
      <div
        data-testid="carrom-stage"
        data-phase={hud.phase}
        data-turn={hud.turn}
        data-mode={hud.mode}
        data-board={hud.boardNumber}
        data-scores={`${hud.scores[0]}-${hud.scores[1]}`}
        data-boards-won={`${hud.boardsWon[0]}-${hud.boardsWon[1]}`}
        data-coins-left={`${hud.whiteLeft}-${hud.blackLeft}`}
        data-queen={hud.queenStatus}
        data-striker-x={hud.strikerX}
        data-shots={hud.shotCount}
        className="flex max-h-[98vh] w-full max-w-3xl flex-col overflow-y-auto rounded-2xl border border-cream-200 bg-cream-50 shadow-2xl sm:rounded-3xl"
      >
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 bg-white px-3.5 py-2.5 sm:px-5">
          <div>
            <h3
              id="carrom-modal-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              ক্যারাম (Carrom)
            </h3>
            <p className="text-[11px] text-soil-500 sm:text-xs">
              {viewMode === 'online'
                ? 'অনলাইন রুম ও লাইভ শট সিঙ্ক • কোড শেয়ার করে বন্ধুর সাথে খেলুন'
                : 'বেস্ট-অব-৩ বোর্ড • সাদা বনাম কালো ও লাল রানি'}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {viewMode === 'offline' ? (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('online')}
                  className="cursor-pointer rounded-xl border border-paddy-600/40 bg-paddy-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900 transition hover:bg-paddy-100"
                >
                  🌐 অনলাইনে খেলুন
                </button>
                <button
                  type="button"
                  data-testid="carrom-mute-btn"
                  onClick={handleToggleMute}
                  className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                    soundEnabled
                      ? 'border-paddy-600 bg-paddy-100 text-paddy-950'
                      : 'border-cream-200 bg-cream-50 text-soil-500'
                  }`}
                >
                  {soundEnabled ? '🔊 শব্দ' : '🔇 মিউট'}
                </button>
                <button
                  type="button"
                  data-testid="carrom-restart-btn"
                  onClick={() => startNewMatch({ inMenu: false })}
                  className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900 transition hover:bg-paddy-50"
                >
                  ↻ রিস্টার্ট
                </button>
                <button
                  type="button"
                  onClick={() => startNewMatch({ inMenu: true })}
                  className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-xs font-bold text-soil-700 transition hover:bg-cream-100"
                >
                  মেনু
                </button>
              </>
            ) : null}
            <button
              type="button"
              data-testid="carrom-home-btn"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-bold text-soil-700 transition hover:bg-terracotta-100 hover:text-terracotta-700"
            >
              হোমপেজ
            </button>
          </div>
        </div>

        {viewMode === 'online' ? (
          <CarromOnlineView
            initialRoomCode={initialRoomCode}
            onBackToOffline={() => {
              setViewMode('offline');
              startNewMatch({ inMenu: true });
            }}
            onBackHome={onClose}
          />
        ) : (
        /* Playable Stage Body */
        <div className="space-y-2.5 p-2.5 sm:p-4">
          {/* Bangla Scoreboard + Queen & Board Status */}
          <div className="grid grid-cols-2 gap-2">
            {/* Player 0 (White) */}
            <div
              className={`rounded-2xl border px-3 py-2 transition ${
                hud.turn === 0 && (hud.phase === 'place_and_aim' || hud.phase === 'simulating')
                  ? 'border-paddy-700 bg-white ring-2 ring-paddy-500/30'
                  : 'border-cream-200 bg-white/80'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#a68c5e] bg-[#fbf6e8]" />
                  <span className="truncate text-xs font-extrabold text-soil-900">{p1Name}</span>
                </div>
                <span className="shrink-0 rounded-md bg-paddy-50 px-1.5 py-0.5 text-[10px] font-bold text-paddy-900">
                  বোর্ড: {toBanglaDigits(hud.boardsWon[0])}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs font-semibold text-soil-600">
                <span>
                  স্কোর:{' '}
                  <strong
                    data-testid="carrom-hud-p0-score"
                    className="font-display text-sm text-paddy-950"
                  >
                    {formatSignedBangla(hud.scores[0])}
                  </strong>
                </span>
                <span>বাকি: {toBanglaDigits(hud.whiteLeft)}/৯</span>
              </div>
            </div>

            {/* Player 1 (Black / AI) */}
            <div
              className={`rounded-2xl border px-3 py-2 transition ${
                hud.turn === 1 &&
                (hud.phase === 'place_and_aim' ||
                  hud.phase === 'ai_thinking' ||
                  hud.phase === 'simulating')
                  ? 'border-terracotta-600 bg-white ring-2 ring-terracotta-500/30'
                  : 'border-cream-200 bg-white/80'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-soil-900 bg-[#252930]" />
                  <span className="truncate text-xs font-extrabold text-soil-900">{p2Name}</span>
                </div>
                <span className="shrink-0 rounded-md bg-terracotta-100/70 px-1.5 py-0.5 text-[10px] font-bold text-terracotta-700">
                  বোর্ড: {toBanglaDigits(hud.boardsWon[1])}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs font-semibold text-soil-600">
                <span>
                  স্কোর:{' '}
                  <strong
                    data-testid="carrom-hud-p1-score"
                    className="font-display text-sm text-paddy-950"
                  >
                    {formatSignedBangla(hud.scores[1])}
                  </strong>
                </span>
                <span>বাকি: {toBanglaDigits(hud.blackLeft)}/৯</span>
              </div>
            </div>
          </div>

          {/* Board Info, Turn Indicator & Queen Status Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cream-200 bg-white px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-soil-900 px-2 py-0.5 font-bold text-cream-50">
                বোর্ড {toBanglaDigits(hud.boardNumber)}/{toBanglaDigits(CFG.TOTAL_BOARDS)}
              </span>
              <span
                data-testid="carrom-turn-badge"
                className={`rounded-lg px-2 py-0.5 font-extrabold ${
                  hud.turn === 0
                    ? 'bg-paddy-100 text-paddy-900'
                    : 'bg-terracotta-100 text-terracotta-700'
                }`}
              >
                {turnLabelBn}
              </span>
            </div>

            <span
              data-testid="carrom-queen-status"
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${queenPillColor}`}
            >
              👑 রানি: {CARROM_QUEEN_STATUS_LABELS_BN[hud.queenStatus]}
            </span>
          </div>

          {/* Foul / Event Notice Banner */}
          {(hud.lastFoulBn || hud.lastMessageBn) && hud.phase !== 'menu' && (
            <div
              data-testid="carrom-status-banner"
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                hud.lastFoulBn
                  ? 'border-terracotta-500/50 bg-terracotta-100 text-terracotta-700'
                  : 'border-marigold-400/50 bg-marigold-100/80 text-soil-900'
              }`}
            >
              {hud.lastFoulBn ? `⚠️ ${hud.lastFoulBn}` : hud.lastMessageBn}
            </div>
          )}

          {/* Square Responsive HiDPI Carrom Board */}
          <div className="relative mx-auto w-full max-w-[540px] overflow-hidden rounded-2xl border-2 border-[#3b1c10] bg-[#2b130a] shadow-xl">
            <canvas
              ref={canvasRef}
              width={CFG.BOARD_SIZE}
              height={CFG.BOARD_SIZE}
              data-testid="carrom-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`block aspect-square w-full touch-none select-none ${
                isHumanTurn ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
              }`}
            />

            {/* Start / Mode Setup Menu Overlay */}
            {hud.phase === 'menu' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-paddy-950/82 p-3 backdrop-blur-xs sm:p-5">
                <div className="w-full max-w-md space-y-4 rounded-3xl border border-marigold-400/45 bg-cream-50 p-5 shadow-2xl">
                  <div className="text-center">
                    <span className="inline-block rounded-full bg-terracotta-100 px-3 py-1 text-xs font-bold text-terracotta-700">
                      বেস্ট-অব-৩ বোর্ড • ক্লাসিক নিয়ম
                    </span>
                    <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                      ক্যারাম খেলুন
                    </h4>
                    <p className="mt-1 text-xs text-soil-600">
                      সাদা গুটি (নিচ) বনাম কালো গুটি (উপর) • রানি ঢাকলে +৫০ পয়েন্ট!
                    </p>
                  </div>

                  {/* Mode Selection */}
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-soil-700">খেলার ধরন</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid="carrom-mode-ai"
                        onClick={() => setMode('ai')}
                        className={`cursor-pointer rounded-2xl border py-2.5 text-sm font-extrabold transition ${
                          mode === 'ai'
                            ? 'border-paddy-700 bg-paddy-800 text-white shadow-sm'
                            : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                        }`}
                      >
                        🤖 এআই বনাম
                      </button>
                      <button
                        type="button"
                        data-testid="carrom-mode-pvp"
                        onClick={() => setMode('pvp')}
                        className={`cursor-pointer rounded-2xl border py-2.5 text-sm font-extrabold transition ${
                          mode === 'pvp'
                            ? 'border-paddy-700 bg-paddy-800 text-white shadow-sm'
                            : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                        }`}
                      >
                        👥 একই ডিভাইসে ২ জন
                      </button>
                    </div>
                  </div>

                  {/* AI Difficulty */}
                  {mode === 'ai' && (
                    <div>
                      <p className="mb-1.5 text-xs font-bold text-soil-700">এআই-এর দক্ষতা</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['easy', 'medium', 'hard'] as CarromDifficulty[]).map((diff) => (
                          <button
                            key={diff}
                            type="button"
                            data-testid={`carrom-diff-${diff}`}
                            onClick={() => setDifficulty(diff)}
                            className={`cursor-pointer rounded-xl border py-2 text-xs font-extrabold transition ${
                              difficulty === diff
                                ? 'border-marigold-600 bg-marigold-400 text-paddy-950'
                                : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                            }`}
                          >
                            {CFG.AI_PRESETS[diff].labelBn}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl border border-cream-200 bg-white p-3 text-[11px] leading-relaxed text-soil-700">
                    <p>
                      <strong className="text-paddy-950">কীভাবে খেলবেন:</strong> নিচের স্লাইডার বা
                      বেসলাইনে টেনে স্ট্রাইকার বসান, তারপর স্ট্রাইকারের ওপর চেপে পিছনে টেনে ছেড়ে শট
                      দিন।
                    </p>
                  </div>

                  <button
                    type="button"
                    data-testid="carrom-start-btn"
                    onClick={() => {
                      audioRef.current.unlock();
                      startNewMatch({ mode, difficulty, inMenu: false });
                    }}
                    className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800"
                  >
                    ▶ খেলা শুরু করুন
                  </button>
                </div>
              </div>
            )}

            {/* Board End Overlay (Next Board in Best-of-3) */}
            {hud.phase === 'board_end' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-paddy-950/85 p-4 backdrop-blur-xs">
                <div className="w-full max-w-sm rounded-3xl border border-marigold-400/50 bg-cream-50 p-6 text-center shadow-2xl">
                  <div className="text-4xl">🎯</div>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                    বোর্ড {toBanglaDigits(hud.boardNumber)} সমাপ্ত!
                  </h4>
                  <p className="mt-1 text-sm font-bold text-terracotta-700">
                    {hud.lastBoardWinner === 0
                      ? `${p1Name} এই বোর্ড জিতেছে!`
                      : hud.lastBoardWinner === 1
                        ? `${p2Name} এই বোর্ড জিতেছে!`
                        : 'এই বোর্ড ড্র হয়েছে!'}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-cream-200 bg-white p-3 text-xs font-bold">
                    <div>
                      <p className="text-soil-500">{p1Name}</p>
                      <p className="font-display text-lg text-paddy-950">
                        মোট: {formatSignedBangla(hud.scores[0])}
                      </p>
                      <p className="text-[11px] text-paddy-800">
                        বোর্ড জয়: {toBanglaDigits(hud.boardsWon[0])}
                      </p>
                    </div>
                    <div>
                      <p className="text-soil-500">{p2Name}</p>
                      <p className="font-display text-lg text-paddy-950">
                        মোট: {formatSignedBangla(hud.scores[1])}
                      </p>
                      <p className="text-[11px] text-terracotta-700">
                        বোর্ড জয়: {toBanglaDigits(hud.boardsWon[1])}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="carrom-next-board-btn"
                    onClick={handleNextBoard}
                    className="mt-4 w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md"
                  >
                    ▶ বোর্ড {toBanglaDigits(hud.boardNumber + 1)} শুরু করুন
                  </button>
                </div>
              </div>
            )}

            {/* Match End Overlay (Best-of-3 Final Result) */}
            {hud.phase === 'match_end' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-paddy-950/88 p-4 backdrop-blur-xs">
                <div className="w-full max-w-sm rounded-3xl border border-marigold-400/50 bg-cream-50 p-6 text-center shadow-2xl">
                  <div className="text-5xl">🏆</div>
                  <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                    {hud.matchWinner === 0
                      ? `${p1Name} ম্যাচ জিতেছে!`
                      : hud.matchWinner === 1
                        ? `${p2Name} ম্যাচ জিতেছে!`
                        : 'ম্যাচ ড্র হয়েছে!'}
                  </h4>
                  <p className="mt-1 text-xs font-semibold text-soil-600">
                    বেস্ট-অব-৩ বোর্ডের ফলাফল • মোট স্কোর সংরক্ষিত
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-cream-200 bg-white p-3 text-xs font-bold">
                    <div>
                      <p className="text-soil-500">{p1Name}</p>
                      <p className="font-display text-xl text-paddy-950">
                        {formatSignedBangla(hud.scores[0])}
                      </p>
                      <p className="text-[11px] text-paddy-800">
                        বোর্ড: {toBanglaDigits(hud.boardsWon[0])}
                      </p>
                    </div>
                    <div>
                      <p className="text-soil-500">{p2Name}</p>
                      <p className="font-display text-xl text-paddy-950">
                        {formatSignedBangla(hud.scores[1])}
                      </p>
                      <p className="text-[11px] text-terracotta-700">
                        বোর্ড: {toBanglaDigits(hud.boardsWon[1])}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2">
                    <button
                      type="button"
                      data-testid="carrom-play-again-btn"
                      onClick={() => startNewMatch({ inMenu: false })}
                      className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md"
                    >
                      ↻ আবার খেলুন
                    </button>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => startNewMatch({ inMenu: true })}
                        className="flex-1 cursor-pointer rounded-2xl border border-cream-200 bg-white py-2 text-xs font-bold text-soil-700"
                      >
                        মেনু
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 cursor-pointer rounded-2xl border border-cream-200 bg-white py-2 text-xs font-bold text-soil-700"
                      >
                        হোমপেজ
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mobile-Friendly Striker Position Slider + Live Power Meter */}
          <div className="mx-auto w-full max-w-[540px] space-y-2 rounded-2xl border border-cream-200 bg-white p-3">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-soil-700">
              <label htmlFor="carrom-striker-range">🎯 স্ট্রাইকারের অবস্থান</label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-soil-500">শক্তি:</span>
                <div className="h-2.5 w-24 overflow-hidden rounded-full bg-cream-200">
                  <div
                    className={`h-full transition-all duration-75 ${
                      livePowerPct > 75
                        ? 'bg-terracotta-600'
                        : livePowerPct > 40
                          ? 'bg-marigold-500'
                          : 'bg-paddy-600'
                    }`}
                    style={{ width: `${livePowerPct}%` }}
                  />
                </div>
                <span className="w-9 text-right font-mono text-[11px] font-extrabold text-paddy-950">
                  {toBanglaDigits(livePowerPct)}%
                </span>
              </div>
            </div>

            <input
              id="carrom-striker-range"
              data-testid="carrom-striker-slider"
              type="range"
              min={CFG.BASELINE_X_MIN}
              max={CFG.BASELINE_X_MAX}
              step={1}
              value={hud.strikerX}
              disabled={!isHumanTurn}
              onChange={handleSliderChange}
              className="h-3 w-full touch-none accent-paddy-800 disabled:opacity-45"
            />

            <p className="text-center text-[11px] text-soil-500">
              স্লাইডার বা বেসলাইনে টেনে স্ট্রাইকার বসান, তারপর স্ট্রাইকারের ওপর চেপে পিছনে টেনে ছেড়ে শট দিন।
            </p>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
