import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  HOME_COLUMN_COORDS,
  LUDO_COLOR_META,
  MAIN_TRACK_COORDS,
  STAR_TRACK_INDICES,
  START_TRACK_INDEX,
  getTokenGridCoord,
  type LudoColor,
  type LudoState,
} from '../../games/ludo';

export interface AnimatingTokenOverride {
  playerIndex: number;
  tokenId: number;
  progress: number;
}

interface LudoBoardProps {
  state: LudoState;
  legalTokenIds: ReadonlySet<number>;
  animatingToken: AnimatingTokenOverride | null;
  interactive: boolean;
  onTokenClick: (tokenId: number) => void;
}

const CELL = 40;
const BOARD_SIZE = CELL * 15; // 600

function cellCenter(col: number, row: number): { cx: number; cy: number } {
  return {
    cx: (col + 0.5) * CELL,
    cy: (row + 0.5) * CELL,
  };
}

const STAR_PATH =
  'M 0 -10 L 2.9 -3.3 L 10 -3.1 L 4.4 1.4 L 6.2 8.4 L 0 4.3 L -6.2 8.4 L -4.4 1.4 L -10 -3.1 L -2.9 -3.3 Z';

const BASE_BOXES: readonly { color: LudoColor; x: number; y: number }[] = [
  { color: 'red', x: 0, y: 0 },
  { color: 'green', x: 9 * CELL, y: 0 },
  { color: 'yellow', x: 9 * CELL, y: 9 * CELL },
  { color: 'blue', x: 0, y: 9 * CELL },
];

const START_CELL_COLORS: ReadonlyMap<number, LudoColor> = new Map<number, LudoColor>([
  [START_TRACK_INDEX.red, 'red'],
  [START_TRACK_INDEX.green, 'green'],
  [START_TRACK_INDEX.yellow, 'yellow'],
  [START_TRACK_INDEX.blue, 'blue'],
]);

const STAR_INDEX_SET: ReadonlySet<number> = new Set<number>(STAR_TRACK_INDICES);

function getStackOffsets(count: number): Array<{ dx: number; dy: number }> {
  if (count <= 1) return [{ dx: 0, dy: 0 }];
  if (count === 2) {
    return [
      { dx: -8.5, dy: 0 },
      { dx: 8.5, dy: 0 },
    ];
  }
  if (count === 3) {
    return [
      { dx: 0, dy: -8 },
      { dx: -8.5, dy: 7 },
      { dx: 8.5, dy: 7 },
    ];
  }
  return [
    { dx: -8, dy: -7.5 },
    { dx: 8, dy: -7.5 },
    { dx: -8, dy: 7.5 },
    { dx: 8, dy: 7.5 },
  ];
}

export function LudoBoard({
  state,
  legalTokenIds,
  animatingToken,
  interactive,
  onTokenClick,
}: LudoBoardProps) {
  // Collect all tokens with live coordinates (including animating step override)
  interface RenderedToken {
    playerIndex: number;
    color: LudoColor;
    tokenId: number;
    progress: number;
    col: number;
    row: number;
    isMovable: boolean;
    isAnimating: boolean;
  }

  const tokensByCell = new Map<string, RenderedToken[]>();

  state.players.forEach((player, playerIndex) => {
    player.tokens.forEach((token) => {
      const isAnimating =
        animatingToken !== null &&
        animatingToken.playerIndex === playerIndex &&
        animatingToken.tokenId === token.id;
      const progress = isAnimating ? animatingToken.progress : token.progress;
      const coord = getTokenGridCoord(player.color, token.id, progress);
      const key = `${coord.col.toFixed(2)},${coord.row.toFixed(2)}`;
      const isMovable =
        interactive &&
        playerIndex === state.turnIndex &&
        legalTokenIds.has(token.id) &&
        animatingToken === null;

      const list = tokensByCell.get(key) ?? [];
      list.push({
        playerIndex,
        color: player.color,
        tokenId: token.id,
        progress,
        col: coord.col,
        row: coord.row,
        isMovable,
        isAnimating,
      });
      tokensByCell.set(key, list);
    });
  });

  // Render non-movable tokens first, then movable / animating tokens on top for effortless tapping
  const positionedTokens: Array<
    RenderedToken & { cx: number; cy: number; stackRadius: number; ownStackCount: number; showCountBadge: boolean }
  > = [];

  for (const group of tokensByCell.values()) {
    const offsets = getStackOffsets(group.length);
    const sameColorCounts = new Map<LudoColor, number>();
    for (const item of group) {
      sameColorCounts.set(item.color, (sameColorCounts.get(item.color) ?? 0) + 1);
    }
    const badgeDrawnForColor = new Set<LudoColor>();

    group.forEach((item, idx) => {
      const base = cellCenter(item.col, item.row);
      const off = offsets[idx % offsets.length];
      const ownCount = sameColorCounts.get(item.color) ?? 1;
      const showBadge =
        item.progress >= 0 && ownCount > 1 && !badgeDrawnForColor.has(item.color);
      if (showBadge) badgeDrawnForColor.add(item.color);

      positionedTokens.push({
        ...item,
        cx: base.cx + off.dx,
        cy: base.cy + off.dy,
        stackRadius: group.length > 1 ? 11.5 : 14.5,
        ownStackCount: ownCount,
        showCountBadge: showBadge,
      });
    });
  }

  positionedTokens.sort((a, b) => {
    const prio = (t: RenderedToken) => (t.isAnimating ? 3 : t.isMovable ? 2 : 1);
    return prio(a) - prio(b);
  });

  return (
    <div className="mx-auto flex w-full max-w-[500px] items-center justify-center">
      <svg
        viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
        className="max-h-[58vh] w-full touch-manipulation select-none rounded-2xl border-4 border-[#6e4720] bg-[#fcf9f2] shadow-xl sm:max-h-[62vh]"
        role="img"
        aria-label="লুডু খেলার ১৫×১৫ স্ট্যান্ডার্ড বোর্ড"
      >
        {/* Warm ivory board background */}
        <rect x="0" y="0" width={BOARD_SIZE} height={BOARD_SIZE} fill="#fcf9f2" />

        {/* 1. Four Corner Bases (6x6 each) */}
        {BASE_BOXES.map(({ color, x, y }) => {
          const meta = LUDO_COLOR_META[color];
          const activePlayer = state.players.find((p) => p.color === color);
          const isTurnColor = state.players[state.turnIndex]?.color === color;
          return (
            <g key={color}>
              <rect
                x={x}
                y={y}
                width={6 * CELL}
                height={6 * CELL}
                fill={meta.fill}
                stroke="#574536"
                strokeWidth="1.5"
              />
              {/* Subtle highlight frame when it's this player's turn */}
              {isTurnColor && state.status === 'playing' && (
                <rect
                  x={x + 4}
                  y={y + 4}
                  width={6 * CELL - 8}
                  height={6 * CELL - 8}
                  rx="14"
                  fill="none"
                  stroke="#fef08a"
                  strokeWidth="4"
                  opacity="0.9"
                />
              )}
              {/* Inner cream yard card */}
              <rect
                x={x + 26}
                y={y + 26}
                width={6 * CELL - 52}
                height={6 * CELL - 52}
                rx="18"
                fill="#fcf9f2"
                stroke={meta.dark}
                strokeWidth="2.2"
              />
              {/* 4 Circular token pads */}
              {[0, 1, 2, 3].map((slot) => {
                const c = getTokenGridCoord(color, slot, -1);
                const { cx, cy } = cellCenter(c.col, c.row);
                return (
                  <circle
                    key={slot}
                    cx={cx}
                    cy={cy}
                    r="18"
                    fill={meta.softBg}
                    stroke={meta.fill}
                    strokeWidth="2.2"
                    opacity={activePlayer ? 1 : 0.45}
                  />
                );
              })}
            </g>
          );
        })}

        {/* 2. 52-Square Main Track */}
        {MAIN_TRACK_COORDS.map((coord, idx) => {
          const x = coord.col * CELL;
          const y = coord.row * CELL;
          const startColor = START_CELL_COLORS.get(idx);
          const isStar = STAR_INDEX_SET.has(idx);
          const fill = startColor
            ? LUDO_COLOR_META[startColor].fill
            : isStar
              ? '#fef3c7'
              : '#fcf9f2';

          return (
            <g key={`track-${idx}`}>
              <rect
                x={x}
                y={y}
                width={CELL}
                height={CELL}
                fill={fill}
                stroke="#856f5c"
                strokeWidth="1.1"
              />
              {startColor && (
                <g transform={`translate(${x + CELL / 2}, ${y + CELL / 2})`}>
                  <path d={STAR_PATH} fill="#ffffff" fillOpacity="0.82" transform="scale(0.88)" />
                </g>
              )}
              {isStar && (
                <g transform={`translate(${x + CELL / 2}, ${y + CELL / 2})`}>
                  <path
                    d={STAR_PATH}
                    fill="#f59e0b"
                    stroke="#92400e"
                    strokeWidth="1.2"
                    transform="scale(0.95)"
                  />
                </g>
              )}
            </g>
          );
        })}

        {/* 3. Four 5-Square Colored Home Columns */}
        {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) =>
          HOME_COLUMN_COORDS[color].map((coord, idx) => (
            <rect
              key={`homecol-${color}-${idx}`}
              x={coord.col * CELL}
              y={coord.row * CELL}
              width={CELL}
              height={CELL}
              fill={LUDO_COLOR_META[color].fill}
              fillOpacity="0.88"
              stroke="#574536"
              strokeWidth="1.1"
            />
          )),
        )}

        {/* 4. Center 3x3 Home Triangles */}
        <g stroke="#574536" strokeWidth="1.5">
          {/* Left = Red */}
          <polygon
            points={`${6 * CELL},${6 * CELL} ${6 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.red.fill}
          />
          {/* Top = Green */}
          <polygon
            points={`${6 * CELL},${6 * CELL} ${9 * CELL},${6 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.green.fill}
          />
          {/* Right = Yellow */}
          <polygon
            points={`${9 * CELL},${6 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.yellow.fill}
          />
          {/* Bottom = Blue */}
          <polygon
            points={`${6 * CELL},${9 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.blue.fill}
          />
          {/* Center ornament */}
          <circle cx={7.5 * CELL} cy={7.5 * CELL} r="14" fill="#fcf9f2" stroke="#92400e" strokeWidth="2" />
          <path
            d={STAR_PATH}
            transform={`translate(${7.5 * CELL}, ${7.5 * CELL}) scale(0.9)`}
            fill="#f59e0b"
            stroke="#92400e"
            strokeWidth="1"
          />
        </g>

        {/* 5. All Active Player Tokens */}
        {positionedTokens.map((t) => {
          const meta = LUDO_COLOR_META[t.color];
          const r = t.isMovable ? t.stackRadius + 1.5 : t.stackRadius;
          return (
            <g
              key={`tok-${t.playerIndex}-${t.tokenId}`}
              data-testid={`ludo-token-${t.color}-${t.tokenId}`}
              data-movable={t.isMovable ? 'true' : 'false'}
              data-progress={t.progress}
              onClick={() => {
                if (t.isMovable) onTokenClick(t.tokenId);
              }}
              className={t.isMovable ? 'cursor-pointer' : 'cursor-default'}
            >
              {/* Movable pulsing halo */}
              {t.isMovable && (
                <circle
                  cx={t.cx}
                  cy={t.cy}
                  r={r + 6}
                  fill="#fbbf24"
                  fillOpacity="0.38"
                  stroke="#fef08a"
                  strokeWidth="3"
                />
              )}

              {/* Drop shadow */}
              <ellipse cx={t.cx + 1.5} cy={t.cy + 3.5} rx={r} ry={r * 0.85} fill="#1f130d" opacity="0.36" />

              {/* Pawn base disc */}
              <circle
                cx={t.cx}
                cy={t.cy}
                r={r}
                fill={meta.fill}
                stroke="#ffffff"
                strokeWidth="2.4"
              />
              {/* Inner raised bead */}
              <circle
                cx={t.cx}
                cy={t.cy - 1}
                r={r * 0.56}
                fill={meta.light}
                stroke={meta.dark}
                strokeWidth="1.2"
              />
              {/* Gloss highlight */}
              <circle cx={t.cx - r * 0.25} cy={t.cy - r * 0.28} r={r * 0.22} fill="#ffffff" opacity="0.65" />

              {/* Count badge when multiple own tokens share one square */}
              {t.showCountBadge && (
                <g transform={`translate(${t.cx + 10}, ${t.cy - 10})`} pointerEvents="none">
                  <circle cx="0" cy="0" r="8.5" fill="#1f130d" stroke="#fef3c7" strokeWidth="1.4" />
                  <text
                    x="0"
                    y="0.5"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#fef08a"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="Hind Siliguri, sans-serif"
                  >
                    {toBanglaDigits(t.ownStackCount)}
                  </text>
                </g>
              )}

              {/* Generous mobile touch area for movable tokens */}
              {t.isMovable && <circle cx={t.cx} cy={t.cy} r={r + 10} fill="transparent" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
