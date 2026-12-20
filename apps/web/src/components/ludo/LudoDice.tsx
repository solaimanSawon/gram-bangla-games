import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { LUDO_COLOR_META, type LudoColor } from '../../games/ludo';

interface LudoDiceProps {
  value: number;
  activeColor: LudoColor;
  isRolling: boolean;
  canRoll: boolean;
  awaitingMove: boolean;
  isHumanTurn: boolean;
  canSkipAnimation: boolean;
  onRoll: () => void;
  onSkipAnimation?: () => void;
}

const PIP_POSITIONS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[28, 28]],
  2: [
    [16, 16],
    [40, 40],
  ],
  3: [
    [16, 16],
    [28, 28],
    [40, 40],
  ],
  4: [
    [16, 16],
    [40, 16],
    [16, 40],
    [40, 40],
  ],
  5: [
    [16, 16],
    [40, 16],
    [28, 28],
    [16, 40],
    [40, 40],
  ],
  6: [
    [16, 14],
    [40, 14],
    [16, 28],
    [40, 28],
    [16, 42],
    [40, 42],
  ],
};

export function LudoDice({
  value,
  activeColor,
  isRolling,
  canRoll,
  awaitingMove,
  isHumanTurn,
  canSkipAnimation,
  onRoll,
  onSkipAnimation,
}: LudoDiceProps) {
  const meta = LUDO_COLOR_META[activeColor];
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];

  const handlePrimaryTap = () => {
    if (canSkipAnimation && onSkipAnimation) {
      onSkipAnimation();
      return;
    }
    if (canRoll) {
      onRoll();
    }
  };

  return (
    <div className="flex items-center gap-3">
      {/* Big clickable die face — stays prominently visible during the move phase */}
      <button
        type="button"
        onClick={handlePrimaryTap}
        disabled={!canRoll && !canSkipAnimation}
        className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 bg-white shadow-md transition-transform ${
          isRolling
            ? 'ludo-dice-tumble'
            : awaitingMove
              ? 'scale-105 ring-3 ring-marigold-400/70'
              : canRoll
                ? 'cursor-pointer hover:scale-105 active:scale-95'
                : 'scale-100'
        }`}
        style={{ borderColor: meta.fill }}
        aria-label={`ছক্কার মান ${toBanglaDigits(value)}`}
      >
        <svg viewBox="0 0 56 56" className="h-14 w-14">
          <rect
            x="2"
            y="2"
            width="52"
            height="52"
            rx="12"
            fill={value === 6 ? '#fffbeb' : '#fcf9f2'}
            stroke={value === 6 ? '#f59e0b' : '#e9dec6'}
            strokeWidth="2.2"
          />
          {pips.map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r="5.1"
              fill={value === 6 ? meta.fill : '#2b2118'}
            />
          ))}
        </svg>

        {awaitingMove && (
          <span
            data-testid="ludo-dice-result-badge"
            className="absolute -top-2 -right-2 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white px-1 font-display text-xs font-extrabold text-white shadow-xs"
            style={{ backgroundColor: meta.fill }}
          >
            {toBanglaDigits(value)}
          </span>
        )}
      </button>

      {/* Big mobile-friendly Roll / Status Tap Target */}
      <button
        type="button"
        data-testid="ludo-roll-btn"
        disabled={!canRoll && !canSkipAnimation}
        onClick={handlePrimaryTap}
        className={`min-h-[60px] flex-1 rounded-2xl px-4 py-3 font-display text-base font-extrabold text-white shadow-md transition sm:text-lg ${
          canRoll
            ? 'cursor-pointer ring-2 ring-marigold-300/80 hover:brightness-105 active:scale-[0.98]'
            : canSkipAnimation
              ? 'cursor-pointer bg-soil-700 hover:bg-soil-900'
              : 'cursor-not-allowed opacity-75'
        }`}
        style={
          canSkipAnimation
            ? undefined
            : {
                backgroundColor: canRoll ? meta.fill : awaitingMove && isHumanTurn ? '#d97706' : '#856f5c',
              }
        }
      >
        {canSkipAnimation ? (
          '⏭️ স্কিপ করুন'
        ) : isRolling ? (
          '🎲 ছক্কা ঘুরছে...'
        ) : awaitingMove && isHumanTurn ? (
          `👆 ${toBanglaDigits(value)} উঠেছে — গুটি ট্যাপ করুন`
        ) : canRoll ? (
          '🎲 ছক্কা চালুন!'
        ) : (
          '⏳ অপেক্ষা করুন...'
        )}
      </button>
    </div>
  );
}
