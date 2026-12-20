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
  stepSeq: number;
}

export interface FlyingBackToken {
  playerIndex: number;
  color: LudoColor;
  tokenId: number;
  col: number;
  row: number;
  liftPx: number;
}

export interface BoardBurstEffect {
  id: number;
  col: number;
  row: number;
  kind: 'capture' | 'safe' | 'home' | 'six';
}

export interface BoardToastBanner {
  id: number;
  textBn: string;
  tone: 'capture' | 'six' | 'safe' | 'home' | 'info';
}

interface LudoBoardProps {
  state: LudoState;
  legalTokenIds: ReadonlySet<number>;
  dangerTokenKeys: ReadonlySet<string>;
  animatingToken: AnimatingTokenOverride | null;
  flyingBackTokens: readonly FlyingBackToken[];
  boardBurst: BoardBurstEffect | null;
  boardToast: BoardToastBanner | null;
  interactive: boolean;
  canSkipAnimation: boolean;
  onTokenClick: (tokenId: number) => void;
  onSkipAnimation?: () => void;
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
      { dx: -9, dy: 0 },
      { dx: 9, dy: 0 },
    ];
  }
  if (count === 3) {
    return [
      { dx: 0, dy: -8.5 },
      { dx: -9, dy: 7.5 },
      { dx: 9, dy: 7.5 },
    ];
  }
  return [
    { dx: -8.5, dy: -8 },
    { dx: 8.5, dy: -8 },
    { dx: -8.5, dy: 8 },
    { dx: 8.5, dy: 8 },
  ];
}

const TOAST_STYLES: Record<BoardToastBanner['tone'], string> = {
  capture: 'border-terracotta-500 bg-terracotta-700 text-white shadow-terracotta-700/40',
  six: 'border-marigold-400 bg-marigold-500 text-paddy-950 shadow-marigold-500/40',
  safe: 'border-marigold-300 bg-paddy-900 text-marigold-200 shadow-paddy-900/40',
  home: 'border-paddy-400 bg-paddy-700 text-white shadow-paddy-700/40',
  info: 'border-cream-200 bg-soil-900/90 text-cream-50 shadow-soil-900/30',
};

export function LudoBoard({
  state,
  legalTokenIds,
  dangerTokenKeys,
  animatingToken,
  flyingBackTokens,
  boardBurst,
  boardToast,
  interactive,
  canSkipAnimation,
  onTokenClick,
  onSkipAnimation,
}: LudoBoardProps) {
  interface RenderedToken {
    playerIndex: number;
    color: LudoColor;
    tokenId: number;
    progress: number;
    col: number;
    row: number;
    isMovable: boolean;
    isAnimating: boolean;
    isInDanger: boolean;
    stepSeq: number;
  }

  const flyingKeySet = new Set<string>(
    flyingBackTokens.map((ft) => `${ft.playerIndex}:${ft.tokenId}`),
  );

  const tokensByCell = new Map<string, RenderedToken[]>();
  const movableSquares = new Map<
    string,
    { col: number; row: number; tokenId: number; isBase: boolean }
  >();

  state.players.forEach((player, playerIndex) => {
    player.tokens.forEach((token) => {
      const tokenKey = `${playerIndex}:${token.id}`;
      // Hide stationary token while it is visibly flying back to base
      if (flyingKeySet.has(tokenKey)) return;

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
        animatingToken === null &&
        flyingBackTokens.length === 0;
      const isInDanger = !isAnimating && dangerTokenKeys.has(tokenKey);

      if (isMovable && !movableSquares.has(key)) {
        movableSquares.set(key, {
          col: coord.col,
          row: coord.row,
          tokenId: token.id,
          isBase: progress < 0,
        });
      }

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
        isInDanger,
        stepSeq: isAnimating ? animatingToken.stepSeq : 0,
      });
      tokensByCell.set(key, list);
    });
  });

  const positionedTokens: Array<
    RenderedToken & {
      cx: number;
      cy: number;
      stackRadius: number;
      ownStackCount: number;
      showCountBadge: boolean;
    }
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
        stackRadius: group.length > 1 ? 12.6 : 15.8,
        ownStackCount: ownCount,
        showCountBadge: showBadge,
      });
    });
  }

  positionedTokens.sort((a, b) => {
    const prio = (t: RenderedToken) => (t.isAnimating ? 3 : t.isMovable ? 2 : 1);
    return prio(a) - prio(b);
  });

  const handleSvgClick = () => {
    if (canSkipAnimation && onSkipAnimation) {
      onSkipAnimation();
    }
  };

  return (
    <div className="relative mx-auto flex w-full max-w-[min(97vw,540px)] items-center justify-center">
      <svg
        viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
        onClick={handleSvgClick}
        className={`aspect-square w-full touch-manipulation select-none rounded-2xl border-4 border-[#6e4720] bg-[#fcf9f2] shadow-xl sm:max-h-[64vh] ${
          canSkipAnimation ? 'cursor-pointer' : ''
        }`}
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
              {isTurnColor && state.status === 'playing' && (
                <rect
                  x={x + 4}
                  y={y + 4}
                  width={6 * CELL - 8}
                  height={6 * CELL - 8}
                  rx="14"
                  fill="none"
                  stroke="#fef08a"
                  strokeWidth="4.5"
                  opacity="0.95"
                />
              )}
              <rect
                x={x + 24}
                y={y + 24}
                width={6 * CELL - 48}
                height={6 * CELL - 48}
                rx="18"
                fill="#fcf9f2"
                stroke={meta.dark}
                strokeWidth="2.2"
              />
              {[0, 1, 2, 3].map((slot) => {
                const c = getTokenGridCoord(color, slot, -1);
                const { cx, cy } = cellCenter(c.col, c.row);
                return (
                  <circle
                    key={slot}
                    cx={cx}
                    cy={cy}
                    r="20"
                    fill={meta.softBg}
                    stroke={meta.fill}
                    strokeWidth="2.2"
                    opacity={activePlayer ? 1 : 0.42}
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
                  <path d={STAR_PATH} fill="#ffffff" fillOpacity="0.85" transform="scale(0.9)" />
                </g>
              )}
              {isStar && (
                <g transform={`translate(${x + CELL / 2}, ${y + CELL / 2})`}>
                  <path
                    d={STAR_PATH}
                    fill="#f59e0b"
                    stroke="#92400e"
                    strokeWidth="1.2"
                    transform="scale(0.98)"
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
          <polygon
            points={`${6 * CELL},${6 * CELL} ${6 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.red.fill}
          />
          <polygon
            points={`${6 * CELL},${6 * CELL} ${9 * CELL},${6 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.green.fill}
          />
          <polygon
            points={`${9 * CELL},${6 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.yellow.fill}
          />
          <polygon
            points={`${6 * CELL},${9 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={LUDO_COLOR_META.blue.fill}
          />
          <circle
            cx={7.5 * CELL}
            cy={7.5 * CELL}
            r="15"
            fill="#fcf9f2"
            stroke="#92400e"
            strokeWidth="2"
          />
          <path
            d={STAR_PATH}
            transform={`translate(${7.5 * CELL}, ${7.5 * CELL}) scale(0.95)`}
            fill="#f59e0b"
            stroke="#92400e"
            strokeWidth="1"
          />
        </g>

        {/* 4.5. Full-Square Clickable Hit Zones for Movable Tokens (tap anywhere on the square!) */}
        {Array.from(movableSquares.entries()).map(([key, sq]) => {
          const { cx, cy } = cellCenter(sq.col, sq.row);
          if (sq.isBase) {
            return (
              <circle
                key={`mvsq-${key}`}
                data-testid={`ludo-movable-cell-${sq.tokenId}`}
                cx={cx}
                cy={cy}
                r="26"
                fill="#fbbf24"
                fillOpacity="0.22"
                stroke="#f59e0b"
                strokeWidth="2.5"
                strokeDasharray="4 3"
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onTokenClick(sq.tokenId);
                }}
              />
            );
          }
          return (
            <rect
              key={`mvsq-${key}`}
              data-testid={`ludo-movable-cell-${sq.tokenId}`}
              x={Math.floor(sq.col) * CELL}
              y={Math.floor(sq.row) * CELL}
              width={CELL}
              height={CELL}
              rx="4"
              fill="#fbbf24"
              fillOpacity="0.26"
              stroke="#f59e0b"
              strokeWidth="2.5"
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onTokenClick(sq.tokenId);
              }}
            />
          );
        })}

        {/* 4.8. Celebration Sparkle Burst on Cell (capture / safe / home / six) */}
        {boardBurst && (() => {
          const { cx, cy } = cellCenter(boardBurst.col, boardBurst.row);
          const stroke =
            boardBurst.kind === 'capture'
              ? '#ef4444'
              : boardBurst.kind === 'home'
                ? '#16a34a'
                : '#f59e0b';
          return (
            <g
              key={`burst-${boardBurst.id}`}
              transform={`translate(${cx}, ${cy})`}
              pointerEvents="none"
            >
              <circle
                cx="0"
                cy="0"
                r="22"
                fill={stroke}
                fillOpacity="0.22"
                stroke={stroke}
                strokeWidth="3"
                className="ludo-pulse-ring"
              />
              <path
                d={STAR_PATH}
                fill="#fef08a"
                stroke={stroke}
                strokeWidth="1.2"
                transform="scale(1.55)"
                opacity="0.85"
              />
            </g>
          );
        })()}

        {/* 5. All Active Player Tokens */}
        {positionedTokens.map((t) => {
          const meta = LUDO_COLOR_META[t.color];
          const r = t.isMovable ? t.stackRadius + 1.4 : t.stackRadius;
          return (
            <g
              key={`tok-${t.playerIndex}-${t.tokenId}`}
              data-testid={`ludo-token-${t.color}-${t.tokenId}`}
              data-movable={t.isMovable ? 'true' : 'false'}
              data-danger={t.isInDanger ? 'true' : 'false'}
              data-progress={t.progress}
              onClick={(e) => {
                if (t.isMovable) {
                  e.stopPropagation();
                  onTokenClick(t.tokenId);
                }
              }}
              className={t.isMovable ? 'cursor-pointer' : 'cursor-default'}
            >
              <g
                key={t.isAnimating ? `hop-${t.stepSeq}` : 'rest'}
                className={t.isAnimating ? 'ludo-token-hop' : undefined}
              >
                {/* Animated pulsing ring for movable tokens */}
                {t.isMovable && (
                  <>
                    <circle
                      cx={t.cx}
                      cy={t.cy}
                      r={r + 8}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="3.2"
                      className="ludo-pulse-ring"
                    />
                    <circle
                      cx={t.cx}
                      cy={t.cy}
                      r={r + 4.5}
                      fill="#fbbf24"
                      fillOpacity="0.34"
                      stroke="#fef08a"
                      strokeWidth="2.4"
                    />
                  </>
                )}

                {/* Subtle danger warning halo (easy/medium only, off on hard) */}
                {t.isInDanger && (
                  <circle
                    cx={t.cx}
                    cy={t.cy}
                    r={r + 4}
                    fill="none"
                    stroke="#ea580c"
                    strokeWidth="2.2"
                    strokeDasharray="3.5 2.5"
                    opacity="0.92"
                    pointerEvents="none"
                  />
                )}

                {/* Drop shadow */}
                <ellipse
                  cx={t.cx + 1.5}
                  cy={t.cy + 3.8}
                  rx={r}
                  ry={r * 0.85}
                  fill="#1f130d"
                  opacity="0.36"
                />

                {/* Pawn base disc */}
                <circle
                  cx={t.cx}
                  cy={t.cy}
                  r={r}
                  fill={meta.fill}
                  stroke="#ffffff"
                  strokeWidth="2.6"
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
                <circle
                  cx={t.cx - r * 0.25}
                  cy={t.cy - r * 0.28}
                  r={r * 0.22}
                  fill="#ffffff"
                  opacity="0.7"
                />

                {/* Danger mini warning badge (!) */}
                {t.isInDanger && (
                  <g
                    transform={`translate(${t.cx - r * 0.78}, ${t.cy - r * 0.78})`}
                    pointerEvents="none"
                  >
                    <circle
                      cx="0"
                      cy="0"
                      r="7"
                      fill="#fff7ed"
                      stroke="#dc2626"
                      strokeWidth="1.6"
                    />
                    <text
                      x="0"
                      y="0.5"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#b91c1c"
                      fontSize="10"
                      fontWeight="800"
                    >
                      !
                    </text>
                  </g>
                )}

                {/* Count badge when multiple own tokens share one square */}
                {t.showCountBadge && (
                  <g transform={`translate(${t.cx + 10.5}, ${t.cy - 10.5})`} pointerEvents="none">
                    <circle
                      cx="0"
                      cy="0"
                      r="9"
                      fill="#1f130d"
                      stroke="#fef3c7"
                      strokeWidth="1.5"
                    />
                    <text
                      x="0"
                      y="0.5"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#fef08a"
                      fontSize="10.5"
                      fontWeight="700"
                      fontFamily="Hind Siliguri, sans-serif"
                    >
                      {toBanglaDigits(t.ownStackCount)}
                    </text>
                  </g>
                )}

                {/* Generous touch target for movable tokens */}
                {t.isMovable && <circle cx={t.cx} cy={t.cy} r={r + 12} fill="transparent" />}
              </g>
            </g>
          );
        })}

        {/* 6. Captured Tokens Flying Back to Base */}
        {flyingBackTokens.map((ft) => {
          const meta = LUDO_COLOR_META[ft.color];
          const { cx, cy } = cellCenter(ft.col, ft.row);
          const drawY = cy - ft.liftPx;
          return (
            <g
              key={`fly-${ft.playerIndex}-${ft.tokenId}`}
              data-testid={`ludo-flying-token-${ft.color}-${ft.tokenId}`}
              pointerEvents="none"
            >
              {/* Ground shadow stretches below flying token */}
              <ellipse
                cx={cx}
                cy={cy + 4}
                rx={12}
                ry={7}
                fill="#1f130d"
                opacity="0.26"
              />
              {/* Trail halo */}
              <circle
                cx={cx}
                cy={drawY}
                r="20"
                fill="#ef4444"
                fillOpacity="0.24"
                stroke="#fef08a"
                strokeWidth="2"
              />
              <circle
                cx={cx}
                cy={drawY}
                r="16.5"
                fill={meta.fill}
                stroke="#ffffff"
                strokeWidth="2.8"
              />
              <circle
                cx={cx}
                cy={drawY - 1}
                r="9"
                fill={meta.light}
                stroke={meta.dark}
                strokeWidth="1.2"
              />
            </g>
          );
        })}
      </svg>

      {/* Brief Floating Bangla Event Banner ("কাটা পড়ল!", "ছক্কা!", etc.) */}
      {boardToast && (
        <div
          key={boardToast.id}
          data-testid="ludo-event-toast"
          className={`ludo-toast-pop pointer-events-none absolute top-4 left-1/2 z-10 whitespace-nowrap rounded-full border-2 px-4 py-1.5 font-display text-sm font-extrabold shadow-lg sm:text-base ${
            TOAST_STYLES[boardToast.tone]
          }`}
        >
          {boardToast.textBn}
        </div>
      )}

      {/* Subtle Tap-to-Skip Hint during animations */}
      {canSkipAnimation && (
        <div className="pointer-events-none absolute right-2 bottom-2 rounded-full bg-soil-900/70 px-2.5 py-0.5 text-[10px] font-bold text-cream-50">
          ট্যাপ করে স্কিপ করুন
        </div>
      )}
    </div>
  );
}
