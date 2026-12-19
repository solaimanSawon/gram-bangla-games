import { useCallback, useEffect, useRef, useState } from 'react';
import { SEVEN_STONES_CONFIG } from '../game/seven-stones/constants';
import { toBanglaDigits } from '../game/seven-stones/formatBn';
import type {
  GameHudSnapshot,
  JoystickVector,
  SevenStonesController,
} from '../game/seven-stones/types';
import { GameHud } from './game/GameHud';
import { GameResultOverlay } from './game/GameResultOverlay';
import { VirtualJoystick } from './game/VirtualJoystick';

interface PhaserStageModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const INITIAL_HUD: GameHudSnapshot = {
  phase: 'AIMING',
  timeLeftSeconds: SEVEN_STONES_CONFIG.ROUND_DURATION_SECONDS,
  timeUsedSeconds: 0,
  stonesRebuilt: 0,
  totalStones: SEVEN_STONES_CONFIG.TOTAL_STONES,
  lives: SEVEN_STONES_CONFIG.MAX_LIVES,
  maxLives: SEVEN_STONES_CONFIG.MAX_LIVES,
  throwsLeft: SEVEN_STONES_CONFIG.MAX_THROWS,
  maxThrows: SEVEN_STONES_CONFIG.MAX_THROWS,
  carryingStone: false,
  ballInFlight: false,
  aimPowerPercent: 0,
  lossReason: null,
  statusMessageBn: `টেনে ধরে (ড্র্যাগ) নিশানা ঠিক করুন ও ছেড়ে বল ছুড়ুন (চেষ্টা বাকি: ${toBanglaDigits(SEVEN_STONES_CONFIG.MAX_THROWS)})`,
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export function PhaserStageModal({ isOpen, onClose }: PhaserStageModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SevenStonesController | null>(null);

  const [isLoadingEngine, setIsLoadingEngine] = useState(false);
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [showTouchJoystick, setShowTouchJoystick] = useState<boolean>(() => detectTouchDevice());

  useEffect(() => {
    if (!isOpen || !containerRef.current) {
      return;
    }

    let cancelled = false;
    setIsLoadingEngine(true);
    setHud(INITIAL_HUD);
    setShowTouchJoystick(detectTouchDevice());

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    void import('../game/seven-stones/createSevenStonesGame').then(
      ({ createSevenStonesGame }) => {
        if (cancelled || !containerRef.current) {
          return;
        }
        controllerRef.current = createSevenStonesGame(containerRef.current, (snapshot) => {
          setHud(snapshot);
        });
        setIsLoadingEngine(false);
      },
    );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelled = true;
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, [isOpen, onClose]);

  const handleJoystickMove = useCallback((vector: JoystickVector) => {
    controllerRef.current?.setJoystickInput(vector);
  }, []);

  const handleRestart = useCallback(() => {
    controllerRef.current?.restart();
  }, []);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/80 p-2 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phaser-stage-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[96vh] w-full max-w-5xl flex-col overflow-y-auto rounded-2xl border border-cream-200 bg-cream-50 shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Modal top bar */}
        <div className="flex items-center justify-between gap-2 border-b border-cream-200 bg-white px-4 py-3 sm:px-5">
          <div>
            <h3
              id="phaser-stage-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              সাতচাড়া (Seven Stones)
            </h3>
            <p className="text-[11px] text-soil-500 sm:text-xs">
              একক-খেলোয়াড় মোড • ৭টি চাড়া সাজিয়ে জিতুন
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRestart}
              className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-3 py-1.5 text-xs font-bold text-paddy-900 transition hover:border-paddy-500 hover:bg-paddy-50 sm:text-sm"
              title="নতুন করে শুরু করুন"
            >
              ↻ রিস্টার্ট
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-cream-200 bg-cream-50 text-lg font-bold text-soil-700 transition hover:bg-terracotta-100 hover:text-terracotta-700"
              aria-label="বন্ধ করুন"
            >
              ×
            </button>
          </div>
        </div>

        {/* Main playable area */}
        <div className="space-y-3 p-3 sm:p-5">
          <GameHud hud={hud} />

          {/* Responsive Phaser 3 game canvas stage */}
          <div className="relative overflow-hidden rounded-2xl border-2 border-paddy-700/40 bg-paddy-800 shadow-inner">
            {isLoadingEngine && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-paddy-900/90 text-sm font-semibold text-cream-50">
                সাতচাড়া গেম লোড হচ্ছে...
              </div>
            )}

            <div
              ref={containerRef}
              className="aspect-[16/10] w-full touch-none select-none"
            />

            {/* Touch virtual joystick overlay during REBUILDING */}
            {hud.phase === 'REBUILDING' && showTouchJoystick && (
              <div className="pointer-events-auto absolute bottom-3 left-3 z-10 sm:bottom-5 sm:left-5">
                <VirtualJoystick onMove={handleJoystickMove} />
              </div>
            )}

            {/* Win / Lose result overlay */}
            <GameResultOverlay
              hud={hud}
              onRestart={handleRestart}
              onClose={onClose}
            />
          </div>

          {/* Controls hint & mobile joystick toggle */}
          <div className="flex flex-col gap-2 rounded-xl border border-cream-200 bg-white px-3.5 py-2.5 text-xs text-soil-700 sm:flex-row sm:items-center sm:justify-between">
            <p className="leading-relaxed">
              <strong className="text-paddy-950">নিয়ন্ত্রণ:</strong> নিশানা পর্বে মাউস/আঙুল টেনে
              ছেড়ে বল ছুড়ুন। সাজানো পর্বে{' '}
              <kbd className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-soil-900">
                WASD
              </kbd>{' '}
              /{' '}
              <kbd className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-soil-900">
                Arrow
              </kbd>{' '}
              অথবা টাচ জয়স্টিক দিয়ে নড়াচড়া করুন।
            </p>

            <button
              type="button"
              onClick={() => setShowTouchJoystick((prev) => !prev)}
              className={`shrink-0 cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                showTouchJoystick
                  ? 'border-paddy-600 bg-paddy-100 text-paddy-950'
                  : 'border-cream-200 bg-cream-50 text-soil-700 hover:border-paddy-500'
              }`}
            >
              🕹️ টাচ জয়স্টিক: {showTouchJoystick ? 'চালু' : 'বন্ধ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
