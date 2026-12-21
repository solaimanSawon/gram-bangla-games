import {
  SNAKES_LADDERS_CONFIG as CFG,
  getSquareCoords,
  type SnakesLaddersPlayer,
} from '@gram-bangla/shared/snakes-ladders';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';

interface SnakesLaddersBoardProps {
  players: readonly SnakesLaddersPlayer[];
  /** Animated display position (0..100) for each player index */
  displayPositions: readonly number[];
  /** Optional smooth SVG glide coordinate during a ladder climb or snake slide */
  glideToken?: { playerIndex: number; x: number; y: number } | null;
  currentTurn: number;
  highlightSquare?: number | null;
  testId?: string;
}

const SNAKE_PALETTES = [
  { body: '#15803d', stripe: '#bbf7d0', head: '#166534' },
  { body: '#c2410c', stripe: '#fed7aa', head: '#9a3412' },
  { body: '#7e22ce', stripe: '#e9d5ff', head: '#581c87' },
  { body: '#0f766e', stripe: '#99f6e4', head: '#115e59' },
  { body: '#b45309', stripe: '#fde68a', head: '#78350f' },
  { body: '#1d4ed8', stripe: '#bfdbfe', head: '#1e3a8a' },
  { body: '#be185d', stripe: '#fbcfe8', head: '#831843' },
  // 99 -> 41 iconic red-crimson king cobra!
  { body: '#dc2626', stripe: '#fef08a', head: '#991b1b' },
] as const;

const TILE_COLORS = ['#fffaf0', '#edf7ea', '#fef3d8', '#fcebe3'] as const;

function getTileFill(square: number): string {
  if (square === 100) return '#fef08a';
  if (square === 1) return '#dcfce7';
  const { row, col } = getSquareCoords(square);
  return TILE_COLORS[(row * 3 + col) % TILE_COLORS.length];
}

function renderLadder(from: number, to: number, idx: number) {
  const a = getSquareCoords(from);
  const b = getSquareCoords(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular vector for twin bamboo rails
  const px = (-dy / len) * 14;
  const py = (dx / len) * 14;

  const rungCount = Math.max(4, Math.floor(len / 38));
  const rungs = [];
  for (let i = 1; i < rungCount; i++) {
    const t = i / rungCount;
    const cx = a.x + dx * t;
    const cy = a.y + dy * t;
    rungs.push(
      <line
        key={i}
        x1={cx - px}
        y1={cy - py}
        x2={cx + px}
        y2={cy + py}
        stroke="#92400e"
        strokeWidth="6"
        strokeLinecap="round"
      />,
    );
  }

  return (
    <g key={`ladder-${idx}`} opacity="0.92">
      {/* Drop shadow */}
      <line
        x1={a.x - px + 4}
        y1={a.y - py + 5}
        x2={b.x - px + 4}
        y2={b.y - py + 5}
        stroke="rgba(40,20,5,0.22)"
        strokeWidth="8"
        strokeLinecap="round"
      />
      <line
        x1={a.x + px + 4}
        y1={a.y + py + 5}
        x2={b.x + px + 4}
        y2={b.y + py + 5}
        stroke="rgba(40,20,5,0.22)"
        strokeWidth="8"
        strokeLinecap="round"
      />
      {/* Rungs */}
      {rungs}
      {/* Left & right bamboo rails */}
      <line
        x1={a.x - px}
        y1={a.y - py}
        x2={b.x - px}
        y2={b.y - py}
        stroke="#b45309"
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <line
        x1={a.x + px}
        y1={a.y + py}
        x2={b.x + px}
        y2={b.y + py}
        stroke="#b45309"
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <line
        x1={a.x - px}
        y1={a.y - py}
        x2={b.x - px}
        y2={b.y - py}
        stroke="#fde68a"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.65"
      />
      <line
        x1={a.x + px}
        y1={a.y + py}
        x2={b.x + px}
        y2={b.y + py}
        stroke="#fde68a"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.65"
      />
    </g>
  );
}

function renderSnake(from: number, to: number, idx: number) {
  const head = getSquareCoords(from);
  const tail = getSquareCoords(to);
  const dx = tail.x - head.x;
  const dy = tail.y - head.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const sway = (idx % 2 === 0 ? 1 : -1) * Math.min(72, len * 0.24);

  const c1x = head.x + dx * 0.33 + nx * sway;
  const c1y = head.y + dy * 0.33 + ny * sway;
  const c2x = head.x + dx * 0.68 - nx * sway;
  const c2y = head.y + dy * 0.68 - ny * sway;

  const pathD = `M ${head.x} ${head.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tail.x} ${tail.y}`;
  const pal = SNAKE_PALETTES[idx % SNAKE_PALETTES.length];
  const headAngle = (Math.atan2(head.y - c1y, head.x - c1x) * 180) / Math.PI;

  return (
    <g key={`snake-${idx}`} opacity="0.93">
      {/* Shadow */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(25,10,5,0.2)"
        strokeWidth="17"
        strokeLinecap="round"
        transform="translate(4,5)"
      />
      {/* Main body */}
      <path d={pathD} fill="none" stroke={pal.head} strokeWidth="16" strokeLinecap="round" />
      <path d={pathD} fill="none" stroke={pal.body} strokeWidth="12" strokeLinecap="round" />
      {/* Scale spots */}
      <path
        d={pathD}
        fill="none"
        stroke={pal.stripe}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="4 16"
        opacity="0.85"
      />
      {/* Head with eyes & forked tongue */}
      <g transform={`translate(${head.x}, ${head.y}) rotate(${headAngle})`}>
        {/* Forked tongue */}
        <path
          d="M 12 0 L 22 0 M 22 0 L 27 -4 M 22 0 L 27 4"
          stroke="#ef4444"
          strokeWidth="2.4"
          fill="none"
          strokeLinecap="round"
        />
        <ellipse cx="0" cy="0" rx="14" ry="11" fill={pal.head} stroke="#fff" strokeWidth="1.4" />
        <circle cx="5" cy="-4.2" r="2.8" fill="#ffffff" />
        <circle cx="5" cy="4.2" r="2.8" fill="#ffffff" />
        <circle cx="6.2" cy="-4.2" r="1.4" fill="#111827" />
        <circle cx="6.2" cy="4.2" r="1.4" fill="#111827" />
      </g>
    </g>
  );
}

const MULTI_OFFSETS: readonly [number, number][] = [
  [-18, -14],
  [18, -14],
  [-18, 16],
  [18, 16],
];

export function SnakesLaddersBoard({
  players,
  displayPositions,
  glideToken,
  currentTurn,
  highlightSquare,
  testId = 'sl-board-svg',
}: SnakesLaddersBoardProps) {
  // Group non-gliding players on the same square so overlapping pawns spread cleanly
  const squareGroups = new Map<number, number[]>();
  players.forEach((p, idx) => {
    if (glideToken && glideToken.playerIndex === idx) return;
    const pos = displayPositions[idx] ?? p.position;
    if (pos <= 0) return;
    const list = squareGroups.get(pos) ?? [];
    list.push(idx);
    squareGroups.set(pos, list);
  });

  return (
    <div className="relative mx-auto w-full max-w-[540px] overflow-hidden rounded-2xl border-4 border-[#5c3018] bg-[#42200e] shadow-xl">
      <svg
        viewBox="0 0 1000 1000"
        data-testid={testId}
        className="block aspect-square w-full select-none"
        role="img"
        aria-label="১০০ ঘরের সাপ-লুডু বোর্ড"
      >
        {/* 100 numbered squares */}
        {Array.from({ length: 100 }, (_, i) => {
          const sq = i + 1;
          const { row, col } = getSquareCoords(sq);
          const x = col * 100;
          const y = row * 100;
          const isHighlighted = highlightSquare === sq;
          return (
            <g key={sq}>
              <rect
                x={x}
                y={y}
                width="100"
                height="100"
                fill={getTileFill(sq)}
                stroke="#cbb289"
                strokeWidth="1.5"
              />
              {isHighlighted && (
                <rect
                  x={x + 3}
                  y={y + 3}
                  width="94"
                  height="94"
                  fill="rgba(234, 179, 8, 0.25)"
                  stroke="#d97706"
                  strokeWidth="4"
                  rx="8"
                />
              )}
              <text
                x={x + 10}
                y={y + 27}
                fontSize="22"
                fontWeight="800"
                fill={sq === 100 ? '#92400e' : sq === 1 ? '#166534' : '#5b422d'}
                fontFamily='"Hind Siliguri", sans-serif'
              >
                {toBanglaDigits(sq)}
              </text>
              {sq === 100 && (
                <text x={x + 56} y={y + 68} fontSize="34" textAnchor="middle">
                  🏆
                </text>
              )}
              {sq === 1 && (
                <text
                  x={x + 56}
                  y={y + 72}
                  fontSize="16"
                  fontWeight="800"
                  fill="#15803d"
                  textAnchor="middle"
                  fontFamily='"Hind Siliguri", sans-serif'
                >
                  শুরু
                </text>
              )}
            </g>
          );
        })}

        {/* Ladders first, then Snakes on top */}
        {CFG.LADDERS.map((l, idx) => renderLadder(l.from, l.to, idx))}
        {CFG.SNAKES.map((s, idx) => renderSnake(s.from, s.to, idx))}

        {/* Player Pawn Tokens */}
        {players.map((p, idx) => {
          const isGliding = glideToken?.playerIndex === idx;
          const pos = displayPositions[idx] ?? p.position;
          if (!isGliding && pos <= 0) return null;

          let cx: number;
          let cy: number;
          if (isGliding && glideToken) {
            cx = glideToken.x;
            cy = glideToken.y;
          } else {
            const base = getSquareCoords(pos);
            const group = squareGroups.get(pos) ?? [idx];
            if (group.length > 1) {
              const slot = group.indexOf(idx);
              const [ox, oy] = MULTI_OFFSETS[slot % MULTI_OFFSETS.length];
              cx = base.x + ox;
              cy = base.y + oy;
            } else {
              cx = base.x;
              cy = base.y;
            }
          }

          const pal = CFG.COLOR_HEX[p.color];
          const isActive = idx === currentTurn;

          return (
            <g
              key={p.color}
              transform={`translate(${cx}, ${cy})`}
              style={{ transition: isGliding ? 'none' : 'transform 140ms ease-out' }}
            >
              {isActive && (
                <circle
                  cx="0"
                  cy="0"
                  r="28"
                  fill="none"
                  stroke={pal.fill}
                  strokeWidth="4"
                  opacity="0.65"
                />
              )}
              <ellipse cx="2" cy="18" rx="18" ry="8" fill="rgba(0,0,0,0.28)" />
              <circle cx="0" cy="0" r="20" fill={pal.fill} stroke="#ffffff" strokeWidth="4" />
              <circle cx="0" cy="0" r="14" fill="none" stroke={pal.stroke} strokeWidth="2.5" />
              <circle cx="-5" cy="-6" r="5" fill="rgba(255,255,255,0.45)" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const PIP_LAYOUT: Record<number, readonly [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 25],
    [72, 25],
    [28, 50],
    [72, 50],
    [28, 75],
    [72, 75],
  ],
};

export function SnakesLaddersDice({
  value,
  rolling,
}: {
  value: number;
  rolling: boolean;
}) {
  const pips = PIP_LAYOUT[value] ?? PIP_LAYOUT[1];
  return (
    <svg
      viewBox="0 0 100 100"
      className={`h-12 w-12 shrink-0 drop-shadow-md transition-transform ${
        rolling ? 'animate-spin' : ''
      }`}
      aria-label={`ছক্কা ${toBanglaDigits(value)}`}
    >
      <rect
        x="4"
        y="4"
        width="92"
        height="92"
        rx="18"
        fill="#fffdf8"
        stroke="#78350f"
        strokeWidth="5"
      />
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r="9"
          fill={value === 6 ? '#dc2626' : '#1e293b'}
        />
      ))}
    </svg>
  );
}
