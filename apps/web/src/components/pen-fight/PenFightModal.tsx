import { useCallback, useEffect, useRef, useState } from 'react';
import { PenFightAudio } from '../../games/pen-fight/audio';
import {
  PEN_FIGHT_CONFIG as CFG,
  applyPenStyleToMatch,
  applyShot,
  createMatchState,
  getEffectiveEdgeSaves,
  getGrabWorldPoint,
  hitTestPen,
  resetRoundPens,
  stepWithAccumulator,
  type AiDifficulty,
  type ArenaKey,
  type GameMode,
  type MatchState,
  type PenStyleKey,
  type PhysicsEvent,
  type PlayerIndex,
} from '../../games/pen-fight/physics';
import {
  buildDeskTexture,
  createVisualEffects,
  renderPenFightFrame,
  spawnVisualParticles,
  updateVisualEffects,
  type AimPreview,
} from '../../games/pen-fight/renderer';
import { PenFightHud, type PenFightHudData } from './PenFightHud';
import { PenFightOnlineView } from './PenFightOnlineView';
import { PenFightStartOverlay, PenFightVictoryOverlay } from './PenFightOverlays';

interface PenFightModalProps {
  isOpen: boolean;
  initialView?: 'offline' | 'online';
  initialRoomCode?: string;
  onClose: () => void;
}

interface BannerState {
  id: number;
  title: string;
  subtitle: string;
}

interface CalloutState {
  id: number;
  text: string;
}

interface DragState {
  active: boolean;
  pointerId: number | null;
  penIndex: PlayerIndex;
  localOffset: number;
  grabWorld: { x: number; y: number };
  currentWorld: { x: number; y: number };
}

function generateMatchSeed(): number {
  return ((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0) || 1;
}

function extractHud(match: MatchState): PenFightHudData {
  return {
    phase: match.phase,
    mode: match.mode,
    arena: match.arena,
    turn: match.turn,
    scores: [match.scores[0], match.scores[1]],
    winScore: match.winScore,
    round: match.round,
    rally: match.rally,
    edgeSaves: [match.pens[0].edgeSavesLeft, match.pens[1].edgeSavesLeft],
  };
}

export function PenFightModal({
  isOpen,
  initialView = 'offline',
  initialRoomCode,
  onClose,
}: PenFightModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const deskTextureRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<PenFightAudio>(new PenFightAudio());
  const fxRef = useRef(createVisualEffects());
  const accumulatorRef = useRef(0);

  const [viewMode, setViewMode] = useState<'offline' | 'online'>(initialView);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [mode, setMode] = useState<GameMode>('ai');
  const [difficulty, setDifficulty] = useState<AiDifficulty>('medium');
  const [arena, setArena] = useState<ArenaKey>('open');
  const [penStyle, setPenStyle] = useState<PenStyleKey>('balanced');
  const [winScore, setWinScore] = useState<number>(3);
  const [eraserEnabled, setEraserEnabled] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const matchRef = useRef<MatchState>(
    createMatchState(
      {
        seed: 20260401,
        mode: 'ai',
        arena: 'open',
        difficulty: 'medium',
        penStyle: 'balanced',
        eraserEnabled: true,
        winScore: 3,
      },
      true,
    ),
  );

  const dragRef = useRef<DragState>({
    active: false,
    pointerId: null,
    penIndex: 0,
    localOffset: 0,
    grabWorld: { x: 0, y: 0 },
    currentWorld: { x: 0, y: 0 },
  });

  const [hud, setHud] = useState<PenFightHudData>(() => extractHud(matchRef.current));
  const [winner, setWinner] = useState<PlayerIndex | null>(null);
  const [roundBanner, setRoundBanner] = useState<BannerState | null>(null);
  const [saveCallout, setSaveCallout] = useState<CalloutState | null>(null);

  const bannerTimeoutRef = useRef<number | null>(null);
  const calloutTimeoutRef = useRef<number | null>(null);
  const victoryTimeoutRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (bannerTimeoutRef.current !== null) window.clearTimeout(bannerTimeoutRef.current);
    if (calloutTimeoutRef.current !== null) window.clearTimeout(calloutTimeoutRef.current);
    if (victoryTimeoutRef.current !== null) window.clearTimeout(victoryTimeoutRef.current);
    bannerTimeoutRef.current = null;
    calloutTimeoutRef.current = null;
    victoryTimeoutRef.current = null;
  }, []);

  const syncHud = useCallback(() => {
    setHud(extractHud(matchRef.current));
  }, []);

  const showBanner = useCallback((title: string, subtitle: string) => {
    if (bannerTimeoutRef.current !== null) window.clearTimeout(bannerTimeoutRef.current);
    setRoundBanner({ id: Date.now(), title, subtitle });
    bannerTimeoutRef.current = window.setTimeout(() => setRoundBanner(null), 1850);
  }, []);

  const showCallout = useCallback((text: string) => {
    if (calloutTimeoutRef.current !== null) window.clearTimeout(calloutTimeoutRef.current);
    setSaveCallout({ id: Date.now(), text });
    calloutTimeoutRef.current = window.setTimeout(() => setSaveCallout(null), 1550);
  }, []);

  const handlePhysicsEvents = useCallback(
    (events: PhysicsEvent[]) => {
      const audio = audioRef.current;
      const fx = fxRef.current;
      const match = matchRef.current;
      let shouldSyncHud = false;

      for (const ev of events) {
        switch (ev.type) {
          case 'flick':
            audio.playFlick(ev.power);
            shouldSyncHud = true;
            break;
          case 'pen_hit':
            audio.playClack(ev.intensity);
            spawnVisualParticles(fx, ev.x, ev.y, ev.intensity, '#fef08a');
            fx.shake = Math.min(7, fx.shake + ev.intensity * 4.5);
            break;
          case 'eraser_hit':
            audio.playEraserThump(ev.intensity);
            spawnVisualParticles(fx, ev.x, ev.y, ev.intensity * 0.65, '#e2e8f0');
            break;
          case 'rail_hit':
            audio.playWoodKnock(ev.intensity);
            spawnVisualParticles(fx, ev.x, ev.y, ev.intensity * 0.6, '#fde68a');
            break;
          case 'edge_save': {
            audio.playEdgeSave();
            fx.shake = Math.min(9, fx.shake + 5.5);
            spawnVisualParticles(fx, ev.x, ev.y, 0.9, '#6ee7b7', 12);
            const who = ev.owner === 0 ? 'খেলোয়াড় ১' : match.mode === 'ai' ? 'এআই বট' : 'খেলোয়াড় ২';
            showCallout(`🛡️ ${who} সেভড! কিনারে আটকে গেছে`);
            shouldSyncHud = true;
            break;
          }
          case 'fall_off':
            audio.playFallOff();
            break;
          case 'round_scored': {
            if (ev.outcome === 'draw') {
              audio.playFallOff();
              showBanner('ড্র!', 'দুটো কলমই পড়ে গেছে — আবার রাউন্ড!');
            } else if (ev.outcome === 'p1') {
              audio.playWinChord(ev.isMatchPoint);
              showBanner('খেলোয়াড় ১ পয়েন্ট পেয়েছে!', 'দারুণ টোক্কা! কলম ডেস্কের বাইরে!');
            } else {
              audio.playWinChord(ev.isMatchPoint);
              const name = match.mode === 'ai' ? 'এআই বট' : 'খেলোয়াড় ২';
              showBanner(`${name} পয়েন্ট পেয়েছে!`, 'কলম ডেস্কের বাইরে পড়ে গেছে!');
            }
            shouldSyncHud = true;
            break;
          }
          case 'match_won':
            shouldSyncHud = true;
            if (victoryTimeoutRef.current !== null) window.clearTimeout(victoryTimeoutRef.current);
            victoryTimeoutRef.current = window.setTimeout(() => {
              setWinner(ev.winner);
            }, 850);
            break;
        }
      }

      if (shouldSyncHud) {
        syncHud();
      }
    },
    [showBanner, showCallout, syncHud],
  );

  const startNewMatch = useCallback(
    (overrides?: {
      mode?: GameMode;
      difficulty?: AiDifficulty;
      arena?: ArenaKey;
      penStyle?: PenStyleKey;
      winScore?: number;
      eraserEnabled?: boolean;
      inMenu?: boolean;
    }) => {
      audioRef.current.unlock();
      clearTimers();
      setWinner(null);
      setRoundBanner(null);
      setSaveCallout(null);
      setIsDragging(false);

      dragRef.current.active = false;
      dragRef.current.pointerId = null;
      fxRef.current = createVisualEffects();
      accumulatorRef.current = 0;

      const nextState = createMatchState(
        {
          seed: generateMatchSeed(),
          mode: overrides?.mode ?? mode,
          difficulty: overrides?.difficulty ?? difficulty,
          arena: overrides?.arena ?? arena,
          penStyle: overrides?.penStyle ?? penStyle,
          winScore: overrides?.winScore ?? winScore,
          eraserEnabled: overrides?.eraserEnabled ?? eraserEnabled,
        },
        overrides?.inMenu ?? false,
      );

      matchRef.current = nextState;
      syncHud();
    },
    [arena, clearTimers, difficulty, eraserEnabled, mode, penStyle, syncHud, winScore],
  );

  // Sync modal lifecycle, body scroll lock, Escape key, and rAF fixed-timestep loop
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (!deskTextureRef.current) {
      deskTextureRef.current = buildDeskTexture();
    }

    setViewMode(initialView);

    // Reset to start menu cleanly whenever modal opens
    startNewMatch({ inMenu: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    let rafId = 0;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const frameDt = Math.min(CFG.MAX_FRAME_DT, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      if (viewModeRef.current !== 'online') {
        const match = matchRef.current;
        const prevPhase = match.phase;
        const prevTurn = match.turn;
        const prevRound = match.round;

        if (match.phase !== 'menu' && match.phase !== 'match_end') {
          const res = stepWithAccumulator(match, frameDt, accumulatorRef.current);
          accumulatorRef.current = res.accumulator;
          if (res.events.length > 0) {
            handlePhysicsEvents(res.events);
          }
          if (match.phase !== prevPhase || match.turn !== prevTurn || match.round !== prevRound) {
            syncHud();
          }
        }

        updateVisualEffects(fxRef.current, frameDt);

        const canvas = canvasRef.current;
        const deskTexture = deskTextureRef.current;
        if (canvas && deskTexture) {
          let dragPreview: AimPreview | null = null;
          const drag = dragRef.current;
          if (drag.active && match.phase === 'aim') {
            const pen = match.pens[drag.penIndex];
            const gx = drag.grabWorld.x;
            const gy = drag.grabWorld.y;
            const dx = gx - drag.currentWorld.x;
            const dy = gy - drag.currentWorld.y;
            const dist = Math.hypot(dx, dy);
            if (dist >= CFG.MIN_FLICK_DIST) {
              dragPreview = {
                grabX: gx,
                grabY: gy,
                dirX: dx / dist,
                dirY: dy / dist,
                dragDist: Math.min(CFG.MAX_DRAG_DIST, dist),
                pen,
              };
            }
          }
          renderPenFightFrame(canvas, deskTexture, match, fxRef.current, dragPreview);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      clearTimers();
    };
    // Intentionally tied only to modal open/close lifecycle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const toLogicalPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CFG.LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * CFG.LOGICAL_H,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    audioRef.current.unlock();
    const match = matchRef.current;
    if (match.phase !== 'aim') return;
    if (match.mode === 'ai' && match.turn === 1) return;

    const pt = toLogicalPoint(event.clientX, event.clientY);
    const activePen = match.pens[match.turn];
    if (!activePen || activePen.falling || activePen.out) return;

    const hit = hitTestPen(activePen, pt.x, pt.y);
    if (!hit.hit) return;

    const grabWorld = getGrabWorldPoint(activePen, hit.localOffset);
    dragRef.current = {
      active: true,
      pointerId: event.pointerId,
      penIndex: match.turn,
      localOffset: hit.localOffset,
      grabWorld,
      currentWorld: pt,
    };
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    drag.currentWorld = toLogicalPoint(event.clientX, event.clientY);
  };

  const releasePointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;

    const match = matchRef.current;
    const pen = match.pens[drag.penIndex];
    const gx = drag.grabWorld.x;
    const gy = drag.grabWorld.y;
    const dx = gx - drag.currentWorld.x;
    const dy = gy - drag.currentWorld.y;
    const rawDist = Math.hypot(dx, dy);

    drag.active = false;
    drag.pointerId = null;
    setIsDragging(false);

    if (rawDist >= CFG.MIN_FLICK_DIST && pen && !pen.falling && !pen.out) {
      const clampedDist = Math.min(CFG.MAX_DRAG_DIST, rawDist);
      const events = applyShot(match, {
        turn: drag.penIndex,
        grabLocalOffset: drag.localOffset,
        angle: Math.atan2(dy, dx),
        power: clampedDist / CFG.MAX_DRAG_DIST,
      });
      handlePhysicsEvents(events);
      syncHud();
    }
  };

  const handleModeSwitch = (nextMode: GameMode, restartIfPlaying: boolean) => {
    setMode(nextMode);
    matchRef.current.mode = nextMode;
    if (restartIfPlaying && matchRef.current.phase !== 'menu') {
      startNewMatch({ mode: nextMode, inMenu: false });
    } else {
      syncHud();
    }
  };

  const handleDifficultySwitch = (nextDiff: AiDifficulty) => {
    setDifficulty(nextDiff);
    matchRef.current.difficulty = nextDiff;
  };

  const handleArenaSwitch = (nextArena: ArenaKey) => {
    setArena(nextArena);
    const match = matchRef.current;
    match.arena = nextArena;
    const saves = getEffectiveEdgeSaves(nextArena, match.tune);
    match.pens.forEach((p) => {
      p.edgeSavesLeft = Math.min(p.edgeSavesLeft, saves);
    });
    if (match.phase !== 'menu' && match.rally === 0) {
      resetRoundPens(match);
    }
    syncHud();
  };

  const handleStyleSwitch = (nextStyle: PenStyleKey) => {
    setPenStyle(nextStyle);
    applyPenStyleToMatch(matchRef.current, nextStyle);
  };

  const handleEraserToggle = () => {
    setEraserEnabled((prev) => {
      const next = !prev;
      matchRef.current.eraserEnabled = next;
      return next;
    });
  };

  const handleSoundToggle = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      audioRef.current.enabled = next;
      return next;
    });
  };

  const handleOpenMenu = () => {
    clearTimers();
    setWinner(null);
    matchRef.current.phase = 'menu';
    syncHud();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-soil-900/85 p-2 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pen-fight-title"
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
              id="pen-fight-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              কলম টোক্কা (Pen Fight)
            </h3>
            <p className="text-[11px] text-soil-500 sm:text-xs">
              {viewMode === 'online'
                ? 'অনলাইন রুম ও লবি • কোড শেয়ার করে বন্ধুর সাথে যুক্ত হোন'
                : 'একই ডিভাইসে এআই বনাম অথবা ২ জনের লোকাল লড়াই'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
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
                  onClick={handleSoundToggle}
                  className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                    soundEnabled
                      ? 'border-paddy-600 bg-paddy-100 text-paddy-950'
                      : 'border-cream-200 bg-cream-50 text-soil-500'
                  }`}
                  title={soundEnabled ? 'সাউন্ড বন্ধ করুন' : 'সাউন্ড চালু করুন'}
                >
                  {soundEnabled ? '🔊 সাউন্ড' : '🔇 মিউট'}
                </button>
                <button
                  type="button"
                  onClick={() => startNewMatch({ inMenu: false })}
                  className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900 transition hover:border-paddy-500 hover:bg-paddy-50 sm:text-sm"
                  title="নতুন ম্যাচ শুরু করুন"
                >
                  ↻ রিস্টার্ট
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-bold text-soil-700 transition hover:bg-terracotta-100 hover:text-terracotta-700"
            >
              হোমপেজ
            </button>
          </div>
        </div>

        {viewMode === 'online' ? (
          <PenFightOnlineView
            initialRoomCode={initialRoomCode}
            onBackToOffline={() => {
              setViewMode('offline');
              startNewMatch({ inMenu: true });
            }}
            onBackHome={onClose}
          />
        ) : (
        /* Playable Stage Body */
        <div className="space-y-2.5 p-3 sm:p-4">
          <PenFightHud hud={hud} />

          {/* Responsive HiDPI Canvas Arena */}
          <div className="relative overflow-hidden rounded-2xl border-2 border-soil-700/40 bg-soil-900 shadow-inner">
            <canvas
              ref={canvasRef}
              width={CFG.LOGICAL_W}
              height={CFG.LOGICAL_H}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={releasePointer}
              onPointerCancel={releasePointer}
              className={`block aspect-[1040/600] w-full touch-none select-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            />

            {/* Edge Catch Save Floating Callout */}
            {saveCallout && (
              <div
                key={saveCallout.id}
                className="pointer-events-none absolute top-[14%] left-1/2 z-10 -translate-x-1/2 rounded-full border border-paddy-500 bg-paddy-950/90 px-4 py-1.5 text-center shadow-xl backdrop-blur-xs"
              >
                <span className="font-display text-xs font-bold text-paddy-100 sm:text-base">
                  {saveCallout.text}
                </span>
              </div>
            )}

            {/* Round Scored Floating Banner */}
            {roundBanner && (
              <div
                key={roundBanner.id}
                className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-marigold-400/70 bg-soil-900/92 px-5 py-3 text-center shadow-2xl backdrop-blur-sm"
              >
                <p className="font-display text-xl font-extrabold text-marigold-400 sm:text-3xl">
                  {roundBanner.title}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-cream-100 sm:text-sm">
                  {roundBanner.subtitle}
                </p>
              </div>
            )}

            {/* Start / Setup Menu Overlay */}
            {hud.phase === 'menu' && (
              <PenFightStartOverlay
                mode={mode}
                difficulty={difficulty}
                arena={arena}
                penStyle={penStyle}
                winScore={winScore}
                eraserEnabled={eraserEnabled}
                onModeChange={(m) => handleModeSwitch(m, false)}
                onDifficultyChange={handleDifficultySwitch}
                onArenaChange={handleArenaSwitch}
                onStyleChange={handleStyleSwitch}
                onWinScoreChange={(t) => {
                  setWinScore(t);
                  matchRef.current.winScore = t;
                  syncHud();
                }}
                onEraserToggle={handleEraserToggle}
                onStart={() => startNewMatch({ inMenu: false })}
                onOpenOnline={() => setViewMode('online')}
              />
            )}

            {/* Victory Overlay */}
            {winner !== null && hud.phase === 'match_end' && (
              <PenFightVictoryOverlay
                winner={winner}
                mode={mode}
                scores={hud.scores}
                stats={matchRef.current.stats}
                onMenu={handleOpenMenu}
                onPlayAgain={() => startNewMatch({ inMenu: false })}
                onBackHome={onClose}
              />
            )}
          </div>

          {/* Bottom Quick Controls Bar (No tuning sliders in normal UI) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cream-200 bg-white px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Mode */}
              <div className="inline-flex rounded-xl bg-cream-100 p-0.5">
                <button
                  type="button"
                  onClick={() => handleModeSwitch('ai', true)}
                  className={`cursor-pointer rounded-lg px-2 py-1 font-bold transition ${
                    mode === 'ai' ? 'bg-paddy-800 text-white' : 'text-soil-700 hover:text-soil-900'
                  }`}
                >
                  এআই
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('pvp', true)}
                  className={`cursor-pointer rounded-lg px-2 py-1 font-bold transition ${
                    mode === 'pvp' ? 'bg-paddy-800 text-white' : 'text-soil-700 hover:text-soil-900'
                  }`}
                >
                  ২ জন
                </button>
              </div>

              {/* AI Difficulty */}
              {mode === 'ai' && (
                <div className="inline-flex rounded-xl bg-cream-100 p-0.5">
                  {(['easy', 'medium', 'hard'] as const).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => handleDifficultySwitch(diff)}
                      className={`cursor-pointer rounded-lg px-2 py-1 font-semibold transition ${
                        difficulty === diff
                          ? 'bg-marigold-500 text-paddy-950'
                          : 'text-soil-700 hover:text-soil-900'
                      }`}
                    >
                      {CFG.AI_PRESETS[diff].labelBn}
                    </button>
                  ))}
                </div>
              )}

              {/* Arena */}
              <div className="inline-flex rounded-xl bg-cream-100 p-0.5">
                {(['open', 'rails', 'quick'] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleArenaSwitch(key)}
                    className={`cursor-pointer rounded-lg px-2 py-1 font-semibold transition ${
                      arena === key
                        ? 'bg-terracotta-600 text-white'
                        : 'text-soil-700 hover:text-soil-900'
                    }`}
                  >
                    {CFG.ARENAS[key].labelBn}
                  </button>
                ))}
              </div>

              {/* Pen Style */}
              <div className="inline-flex rounded-xl bg-cream-100 p-0.5">
                {(['balanced', 'heavy', 'light'] as const).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => handleStyleSwitch(style)}
                    className={`cursor-pointer rounded-lg px-2 py-1 font-semibold transition ${
                      penStyle === style
                        ? 'bg-soil-900 text-cream-50'
                        : 'text-soil-700 hover:text-soil-900'
                    }`}
                  >
                    {CFG.STYLES[style].labelBn}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleEraserToggle}
                className={`cursor-pointer rounded-xl border px-2.5 py-1 font-bold transition ${
                  eraserEnabled
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-cream-200 bg-cream-50 text-soil-500'
                }`}
              >
                রাবার: {eraserEnabled ? 'চালু' : 'বন্ধ'}
              </button>
              <button
                type="button"
                onClick={handleOpenMenu}
                className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1 font-bold text-soil-700 transition hover:bg-cream-100"
              >
                মেনু
              </button>
            </div>
          </div>

          <p className="text-center text-[11px] text-soil-500 sm:text-left">
            <strong className="text-paddy-950">খেলার নিয়ম:</strong> নিজের কলমের ওপর মাউস বা আঙুল
            চেপে পিছনে টানুন ও ছেড়ে টোক্কা দিন। কলমের প্রান্তে ধরে টানলে ঘূর্ণন (স্পিন) হবে।
          </p>
        </div>
        )}
      </div>
    </div>
  );
}
