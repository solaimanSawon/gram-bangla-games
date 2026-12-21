import {
  SNAKES_LADDERS_CONFIG as CFG,
  createSnakesLaddersState,
  getSquareCoords,
  rollAndApplyTurn,
  type SnakesLaddersRollRecord,
  type SnakesLaddersState,
} from '@gram-bangla/shared/snakes-ladders';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { SnakesLaddersAudio } from '../../games/snakes-ladders/audio';
import { SnakesLaddersBoard, SnakesLaddersDice } from './SnakesLaddersBoard';
import { SnakesLaddersOnlineView } from './SnakesLaddersOnlineView';

interface SnakesLaddersModalProps {
  isOpen: boolean;
  initialView?: 'offline' | 'online';
  initialRoomCode?: string;
  onClose: () => void;
}

type OfflinePreset = 'ai1' | 'ai2' | 'ai3' | 'pvp2';

function generateSeed(): number {
  return ((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0) || 1;
}

function buildPlayersForPreset(preset: OfflinePreset) {
  if (preset === 'pvp2') {
    return [
      { color: 'red' as const, nameBn: 'খেলোয়াড় ১', isAi: false },
      { color: 'green' as const, nameBn: 'খেলোয়াড় ২', isAi: false },
    ];
  }
  const aiCount = preset === 'ai1' ? 1 : preset === 'ai2' ? 2 : 3;
  const list: { color: 'red' | 'green' | 'yellow' | 'blue'; nameBn: string; isAi: boolean }[] = [
    { color: 'red', nameBn: 'আপনি', isAi: false },
  ];
  const aiColors: ('green' | 'yellow' | 'blue')[] = ['green', 'yellow', 'blue'];
  for (let i = 0; i < aiCount; i++) {
    list.push({
      color: aiColors[i],
      nameBn: `এআই ${toBanglaDigits(i + 1)}`,
      isAi: true,
    });
  }
  return list;
}

export function SnakesLaddersModal({
  isOpen,
  initialView = 'offline',
  initialRoomCode,
  onClose,
}: SnakesLaddersModalProps) {
  const audioRef = useRef<SnakesLaddersAudio>(new SnakesLaddersAudio());
  const animRunIdRef = useRef(0);
  const aiTimerRef = useRef<number | null>(null);

  const [viewMode, setViewMode] = useState<'offline' | 'online'>(initialView);
  const [preset, setPreset] = useState<OfflinePreset>('ai1');
  const [requireSix, setRequireSix] = useState<boolean>(false);
  const [fastMode, setFastMode] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [inMenu, setInMenu] = useState<boolean>(true);

  const [gameState, setGameState] = useState<SnakesLaddersState>(() =>
    createSnakesLaddersState({
      seed: generateSeed(),
      players: buildPlayersForPreset('ai1'),
      requireSixToStart: false,
    }),
  );
  const [displayPositions, setDisplayPositions] = useState<number[]>([0, 0]);
  const [glideToken, setGlideToken] = useState<{ playerIndex: number; x: number; y: number } | null>(
    null,
  );
  const [diceValue, setDiceValue] = useState<number>(1);
  const [rollingAnim, setRollingAnim] = useState<boolean>(false);
  const [animating, setAnimating] = useState<boolean>(false);
  const [jumpBanner, setJumpBanner] = useState<string | null>(null);

  const clearPendingTimers = useCallback(() => {
    animRunIdRef.current += 1;
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
  }, []);

  const startNewGame = useCallback(
    (opts?: { preset?: OfflinePreset; requireSix?: boolean; showMenu?: boolean }) => {
      clearPendingTimers();
      const nextPreset = opts?.preset ?? preset;
      const nextReqSix = opts?.requireSix ?? requireSix;
      const fresh = createSnakesLaddersState({
        seed: generateSeed(),
        players: buildPlayersForPreset(nextPreset),
        requireSixToStart: nextReqSix,
      });
      setGameState(fresh);
      setDisplayPositions(fresh.players.map((p) => p.position));
      setGlideToken(null);
      setDiceValue(1);
      setRollingAnim(false);
      setAnimating(false);
      setJumpBanner(null);
      setInMenu(opts?.showMenu ?? false);
    },
    [clearPendingTimers, preset, requireSix],
  );

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setViewMode(initialView);
    startNewGame({ showMenu: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearPendingTimers();
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const executeRoll = useCallback(() => {
    if (animating || inMenu || viewMode !== 'offline' || gameState.phase !== 'playing') return;

    const runId = ++animRunIdRef.current;
    const audio = audioRef.current;
    const next = structuredClone(gameState);
    const roll: SnakesLaddersRollRecord | null = rollAndApplyTurn(next);
    if (!roll) return;

    setAnimating(true);
    setRollingAnim(true);
    setDiceValue(roll.dice);
    setJumpBanner(null);
    audio.playDiceRoll();

    const rollMs = fastMode ? 90 : 210;
    const hopMs = fastMode ? 55 : 120;
    const glideMs = fastMode ? 180 : 380;

    const finish = () => {
      if (animRunIdRef.current !== runId) return;
      setRollingAnim(false);
      setGlideToken(null);
      setGameState(next);
      setDisplayPositions(next.players.map((p) => p.position));
      setAnimating(false);
      if (roll.won) audio.playWin();
      else if (roll.dice === 6 && !roll.threeSixesCancelled) audio.playSix();
    };

    window.setTimeout(() => {
      if (animRunIdRef.current !== runId) return;
      setRollingAnim(false);

      if (roll.stepPath.length === 0) {
        finish();
        return;
      }

      let stepIdx = 0;
      const hopNext = () => {
        if (animRunIdRef.current !== runId) return;
        if (stepIdx < roll.stepPath.length) {
          const sq = roll.stepPath[stepIdx++];
          audio.playHop();
          setDisplayPositions((prev) => {
            const copy = [...prev];
            copy[roll.playerIndex] = sq;
            return copy;
          });
          window.setTimeout(hopNext, hopMs);
          return;
        }

        if (roll.jumpKind) {
          const fromPt = getSquareCoords(roll.landedSquare);
          const toPt = getSquareCoords(roll.to);
          if (roll.jumpKind === 'ladder') {
            audio.playLadder();
            setJumpBanner(`🪜 মই বেয়ে ওঠা! ${toBanglaDigits(roll.landedSquare)} → ${toBanglaDigits(roll.to)}`);
          } else {
            audio.playSnake();
            setJumpBanner(`🐍 সাপে কাটল! ${toBanglaDigits(roll.landedSquare)} → ${toBanglaDigits(roll.to)}`);
          }

          const startTs = performance.now();
          const glideStep = (now: number) => {
            if (animRunIdRef.current !== runId) return;
            const t = Math.min(1, (now - startTs) / glideMs);
            const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
            setGlideToken({
              playerIndex: roll.playerIndex,
              x: fromPt.x + (toPt.x - fromPt.x) * ease,
              y: fromPt.y + (toPt.y - fromPt.y) * ease,
            });
            if (t < 1) {
              window.requestAnimationFrame(glideStep);
            } else {
              finish();
              window.setTimeout(() => {
                if (animRunIdRef.current === runId) setJumpBanner(null);
              }, 1100);
            }
          };
          window.requestAnimationFrame(glideStep);
          return;
        }

        finish();
      };

      hopNext();
    }, rollMs);
  }, [animating, fastMode, gameState, inMenu, viewMode]);

  // Automatic AI turn trigger in offline mode
  useEffect(() => {
    if (!isOpen || viewMode !== 'offline' || inMenu || animating || gameState.phase !== 'playing') {
      return;
    }
    const curPlayer = gameState.players[gameState.currentTurn];
    if (!curPlayer?.isAi) return;

    aiTimerRef.current = window.setTimeout(
      () => {
        aiTimerRef.current = null;
        executeRoll();
      },
      fastMode ? 220 : 520,
    );

    return () => {
      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
    };
  }, [animating, executeRoll, fastMode, gameState, inMenu, isOpen, viewMode]);

  if (!isOpen) return null;

  const activePlayer = gameState.players[gameState.currentTurn];
  const isHumanTurn =
    !inMenu && !animating && gameState.phase === 'playing' && !activePlayer?.isAi;
  const winner =
    gameState.winnerIndex !== null ? gameState.players[gameState.winnerIndex] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/80 p-1.5 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sl-modal-title"
    >
      <div className="flex max-h-[98vh] w-full max-w-3xl flex-col overflow-y-auto rounded-2xl border border-cream-200 bg-cream-50 shadow-2xl sm:rounded-3xl">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 bg-white px-3.5 py-2.5 sm:px-5">
          <div>
            <h3
              id="sl-modal-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              সাপ-লুডু (Snakes & Ladders)
            </h3>
            <p className="text-[11px] text-soil-500 sm:text-xs">
              {viewMode === 'online'
                ? '২–৪ জনের অনলাইন রুম ও লাইভ সিঙ্ক'
                : '১০০ ঘরের ক্লাসিক সাপ ও মই বোর্ড খেলা'}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {viewMode === 'offline' ? (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('online')}
                  className="cursor-pointer rounded-xl border border-paddy-600/40 bg-paddy-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900"
                >
                  🌐 অনলাইন
                </button>
                <button
                  type="button"
                  data-testid="sl-fast-btn"
                  onClick={() => setFastMode((f) => !f)}
                  className={`cursor-pointer rounded-xl border px-2 py-1.5 text-xs font-bold ${
                    fastMode
                      ? 'border-marigold-600 bg-marigold-400 text-paddy-950'
                      : 'border-cream-200 bg-cream-50 text-soil-600'
                  }`}
                >
                  ⚡ দ্রুত
                </button>
                <button
                  type="button"
                  data-testid="sl-mute-btn"
                  onClick={() => {
                    setSoundEnabled((prev) => {
                      const next = !prev;
                      audioRef.current.enabled = next;
                      return next;
                    });
                  }}
                  className={`cursor-pointer rounded-xl border px-2 py-1.5 text-xs font-bold ${
                    soundEnabled
                      ? 'border-paddy-600 bg-paddy-100 text-paddy-950'
                      : 'border-cream-200 bg-cream-50 text-soil-500'
                  }`}
                >
                  {soundEnabled ? '🔊 শব্দ' : '🔇 মিউট'}
                </button>
                <button
                  type="button"
                  data-testid="sl-restart-btn"
                  onClick={() => startNewGame({ showMenu: false })}
                  className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2.5 py-1.5 text-xs font-bold text-paddy-900"
                >
                  ↻ রিস্টার্ট
                </button>
                <button
                  type="button"
                  onClick={() => startNewGame({ showMenu: true })}
                  className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2 py-1.5 text-xs font-bold text-soil-700"
                >
                  মেনু
                </button>
              </>
            ) : null}
            <button
              type="button"
              data-testid="sl-home-btn"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-bold text-soil-700 hover:bg-terracotta-100 hover:text-terracotta-700"
            >
              হোমপেজ
            </button>
          </div>
        </div>

        {viewMode === 'online' ? (
          <SnakesLaddersOnlineView
            initialRoomCode={initialRoomCode}
            onBackToOffline={() => {
              setViewMode('offline');
              startNewGame({ showMenu: true });
            }}
            onBackHome={onClose}
          />
        ) : (
          <div
            data-testid="sl-offline-stage"
            data-phase={inMenu ? 'menu' : gameState.phase}
            data-turn={gameState.currentTurn}
            data-turns={gameState.turnCount}
            data-positions={gameState.players.map((p) => p.position).join('-')}
            className="space-y-2.5 p-2.5 sm:p-4"
          >
            {/* Players HUD */}
            <div
              className={`grid gap-2 ${
                gameState.players.length <= 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {gameState.players.map((p, idx) => {
                const isTurn = !inMenu && gameState.phase === 'playing' && gameState.currentTurn === idx;
                const pal = CFG.COLOR_HEX[p.color];
                return (
                  <div
                    key={p.color}
                    className={`rounded-2xl border px-3 py-2 transition ${
                      isTurn
                        ? 'border-paddy-700 bg-white ring-2 ring-paddy-500/30'
                        : 'border-cream-200 bg-white/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white shadow-xs"
                          style={{ backgroundColor: pal.fill }}
                        />
                        <span className="truncate text-xs font-extrabold text-soil-900">
                          {p.nameBn}
                        </span>
                      </div>
                      {isTurn && (
                        <span className="shrink-0 rounded-md bg-paddy-800 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                          চাল
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs font-semibold text-soil-600">
                      <span>
                        ঘর:{' '}
                        <strong className="font-display text-sm text-paddy-950">
                          {toBanglaDigits(p.position)}/১০০
                        </strong>
                      </span>
                      <span className="text-[11px]">
                        🪜{toBanglaDigits(p.laddersClimbed)} 🐍{toBanglaDigits(p.snakesHit)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {!inMenu && (
              <div
                data-testid="sl-status-banner"
                className="rounded-xl border border-marigold-400/50 bg-marigold-100/80 px-3 py-1.5 text-xs font-bold text-soil-900"
              >
                {gameState.messageBn}
              </div>
            )}

            {/* SVG Board + Overlays */}
            <div className="relative">
              <SnakesLaddersBoard
                players={gameState.players}
                displayPositions={displayPositions}
                glideToken={glideToken}
                currentTurn={gameState.currentTurn}
                highlightSquare={gameState.lastRoll?.to ?? null}
              />

              {jumpBanner && (
                <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center">
                  <div className="rounded-2xl border-2 border-marigold-400 bg-paddy-950/90 px-4 py-2 text-sm font-extrabold text-marigold-300 shadow-xl">
                    {jumpBanner}
                  </div>
                </div>
              )}

              {/* Setup Menu Overlay */}
              {inMenu && (
                <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto rounded-2xl bg-paddy-950/82 p-3 backdrop-blur-xs sm:p-5">
                  <div className="w-full max-w-md space-y-4 rounded-3xl border border-marigold-400/45 bg-cream-50 p-5 shadow-2xl">
                    <div className="text-center">
                      <span className="inline-block rounded-full bg-paddy-100 px-3 py-1 text-xs font-bold text-paddy-900">
                        ১০০ ঘরের ক্লাসিক ইনডোর খেলা
                      </span>
                      <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                        সাপ-লুডু খেলুন
                      </h4>
                      <p className="mt-1 text-xs text-soil-600">
                        ৮টি মই ও ৮টি সাপ (৯৯-এ বিশাল সাপ!) — সবার আগে ১০০ ঘরে পৌঁছান!
                      </p>
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-bold text-soil-700">খেলার ধরন</p>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            ['ai1', '🤖 ১ এআই (২ জন)'],
                            ['ai2', '🤖 ২ এআই (৩ জন)'],
                            ['ai3', '🤖 ৩ এআই (৪ জন)'],
                            ['pvp2', '👥 ২ জন (একই ডিভাইস)'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            data-testid={`sl-preset-${key}`}
                            onClick={() => setPreset(key)}
                            className={`cursor-pointer rounded-2xl border py-2.5 text-xs font-extrabold transition ${
                              preset === key
                                ? 'border-paddy-700 bg-paddy-800 text-white'
                                : 'border-cream-200 bg-white text-soil-700 hover:bg-cream-100'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-cream-200 bg-white px-3.5 py-2.5 text-xs font-bold text-soil-800">
                      <span>৬ ছাড়া খেলা শুরু হবে না (ক্লাসিক নিয়ম)</span>
                      <button
                        type="button"
                        onClick={() => setRequireSix((v) => !v)}
                        className={`cursor-pointer rounded-xl px-3 py-1 text-xs font-extrabold ${
                          requireSix ? 'bg-paddy-800 text-white' : 'bg-cream-200 text-soil-700'
                        }`}
                      >
                        {requireSix ? 'চালু' : 'বন্ধ'}
                      </button>
                    </div>

                    <button
                      type="button"
                      data-testid="sl-start-btn"
                      onClick={() => {
                        audioRef.current.unlock();
                        startNewGame({ preset, requireSix, showMenu: false });
                      }}
                      className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md"
                    >
                      ▶ খেলা শুরু করুন
                    </button>
                  </div>
                </div>
              )}

              {/* Victory Overlay */}
              {!inMenu && gameState.phase === 'finished' && (
                <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto rounded-2xl bg-paddy-950/88 p-4 backdrop-blur-xs">
                  <div className="w-full max-w-sm rounded-3xl border border-marigold-400/50 bg-cream-50 p-6 text-center shadow-2xl">
                    <div className="text-5xl">🏆</div>
                    <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                      {winner?.nameBn ?? 'বিজয়ী'} জিতেছে!
                    </h4>
                    <div className="mt-4 space-y-1.5 rounded-2xl border border-cream-200 bg-white p-3 text-xs font-bold">
                      {gameState.rankings.map((pIdx, rank) => {
                        const pl = gameState.players[pIdx];
                        return (
                          <div key={pl.color} className="flex items-center justify-between">
                            <span>
                              {toBanglaDigits(rank + 1)}. {pl.nameBn}
                            </span>
                            <span className="text-paddy-900">
                              ঘর {toBanglaDigits(pl.position)} • 🪜{toBanglaDigits(pl.laddersClimbed)} 🐍
                              {toBanglaDigits(pl.snakesHit)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-4 space-y-2">
                      <button
                        type="button"
                        onClick={() => startNewGame({ showMenu: false })}
                        className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white"
                      >
                        ↻ আবার খেলুন
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="w-full cursor-pointer rounded-2xl border border-cream-200 bg-white py-2 text-xs font-bold text-soil-700"
                      >
                        হোমপেজ
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Dice Roll Control */}
            <div className="mx-auto flex w-full max-w-[540px] items-center justify-between gap-3 rounded-2xl border border-cream-200 bg-white p-3">
              <div className="flex items-center gap-3">
                <SnakesLaddersDice value={diceValue} rolling={rollingAnim} />
                <div>
                  <p className="text-xs font-extrabold text-paddy-950">
                    {activePlayer?.isAi
                      ? `${activePlayer.nameBn} ছক্কা চালছে...`
                      : `${activePlayer?.nameBn ?? 'আপনার'} চাল!`}
                  </p>
                  <p className="text-[11px] text-soil-500">
                    ছক্কা: {toBanglaDigits(diceValue)} • ৬ উঠলে অতিরিক্ত চাল
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="sl-roll-btn"
                disabled={!isHumanTurn}
                onClick={() => {
                  audioRef.current.unlock();
                  executeRoll();
                }}
                className={`rounded-2xl px-6 py-3 font-display text-base font-extrabold text-white shadow-md transition ${
                  isHumanTurn
                    ? 'cursor-pointer bg-gradient-to-r from-paddy-800 to-paddy-700 hover:from-paddy-900 hover:to-paddy-800 active:scale-95'
                    : 'cursor-not-allowed bg-soil-500/50'
                }`}
              >
                🎲 ছক্কা চালুন
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
