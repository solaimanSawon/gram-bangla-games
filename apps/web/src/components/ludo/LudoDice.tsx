import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { LUDO_COLOR_META, type LudoColor } from '../../games/ludo';

interface LudoDiceProps {
  value: number;
  activeColor: LudoColor;
  isRolling: boolean;
  canRoll: boolean;
  onRoll: () => void;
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

export function LudoDice({ value, activeColor, isRolling, canRoll, onRoll }: LudoDiceProps) {
  const meta = LUDO_COLOR_META[activeColor];
  const pips = PIP_POSITIONS[value] ?? PIP_POSITIONS[1];

  return (
    <div className="flex items-center gap-3">
      <div
        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 bg-white shadow-md transition-transform ${
          isRolling ? 'scale-105 rotate-12' : 'scale-100 rotate-0'
        }`}
        style={{ borderColor: meta.fill }}
        aria-label={`ছক্কার মান ${toBanglaDigits(value)}`}
      >
        <svg viewBox="0 0 56 56" className="h-12 w-12">
          <rect x="2" y="2" width="52" height="52" rx="12" fill="#fcf9f2" stroke="#e9dec6" strokeWidth="2" />
          {pips.map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r="4.8"
              fill={value === 6 ? meta.fill : '#2b2118'}
            />
          ))}
        </svg>
      </div>

      <button
        type="button"
        data-testid="ludo-roll-btn"
        disabled={!canRoll}
        onClick={onRoll}
        className={`flex-1 rounded-2xl px-5 py-3 font-display text-base font-extrabold text-white shadow-md transition sm:flex-none ${
          canRoll
            ? 'cursor-pointer active:scale-[0.98]'
            : 'cursor-not-allowed opacity-50'
        }`}
        style={{
          backgroundColor: canRoll ? meta.fill : '#856f5c',
        }}
      >
        {isRolling ? '🎲 ঘুরছে...' : '🎲 ছক্কা চালুন'}
      </button>
    </div>
  );
}
