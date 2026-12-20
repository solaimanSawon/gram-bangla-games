import {
  SHOLO_GUTI_BOARD,
  type BoardPoint,
  type SholoGutiState,
} from '../../games/sholo-guti';

interface SholoGutiBoardProps {
  state: SholoGutiState;
  selectedPoint: number | null;
  stepTargets: ReadonlySet<number>;
  captureTargets: ReadonlyMap<number, number>; // landingId -> jumpedEnemyId
  disabled: boolean;
  onPointClick: (pointId: number) => void;
}

const SVG_W = 460;
const SVG_H = 740;
const PAD_X = 56;
const PAD_Y = 48;
const STEP_X = (SVG_W - PAD_X * 2) / 4; // 87
const STEP_Y = (SVG_H - PAD_Y * 2) / 8; // 80.5

function pointToSvg(pt: BoardPoint): { cx: number; cy: number } {
  return {
    cx: PAD_X + pt.x * STEP_X,
    cy: PAD_Y + pt.y * STEP_Y,
  };
}

export function SholoGutiBoard({
  state,
  selectedPoint,
  stepTargets,
  captureTargets,
  disabled,
  onPointClick,
}: SholoGutiBoardProps) {
  const { points, edges } = SHOLO_GUTI_BOARD;

  // Determine last-move path coordinates for visual trail
  const lastMovePoints: number[] = state.lastMove
    ? state.lastMove.kind === 'step'
      ? [state.lastMove.from, state.lastMove.to]
      : state.lastMove.path
    : [];
  const lastMoveStart = lastMovePoints[0] ?? -1;
  const lastMoveEnd = lastMovePoints[lastMovePoints.length - 1] ?? -1;

  // Enemies highlighted as capturable from the currently selected piece
  const capturableEnemies = new Set<number>(captureTargets.values());

  return (
    <div className="mx-auto flex w-full max-w-[440px] items-center justify-center">
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="max-h-[60vh] w-full touch-manipulation select-none rounded-3xl border-4 border-[#8c5d32] shadow-xl sm:max-h-[64vh]"
        role="img"
        aria-label="১৬ গুটি খেলার ঐতিহ্যবাহী ৩৭-পয়েন্ট বোর্ড"
      >
        <defs>
          {/* Warm village earthen courtyard background */}
          <radialGradient id="sg-earth" cx="50%" cy="46%" r="65%">
            <stop offset="0%" stopColor="#dfc092" />
            <stop offset="65%" stopColor="#cca16b" />
            <stop offset="100%" stopColor="#b0804b" />
          </radialGradient>

          {/* Red seed (Bottom player) */}
          <radialGradient id="sg-piece-red" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#f87171" />
            <stop offset="45%" stopColor="#dc2626" />
            <stop offset="100%" stopColor="#7f1d1d" />
          </radialGradient>

          {/* Black seed (Top player / AI) */}
          <radialGradient id="sg-piece-black" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#64748b" />
            <stop offset="42%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#090d12" />
          </radialGradient>
        </defs>

        {/* Earthen courtyard backdrop */}
        <rect x="0" y="0" width={SVG_W} height={SVG_H} fill="url(#sg-earth)" />

        {/* Subtle organic courtyard soil patches */}
        <ellipse cx="115" cy="210" rx="72" ry="44" fill="#b88952" opacity="0.22" />
        <ellipse cx="355" cy="520" rx="84" ry="48" fill="#b88952" opacity="0.22" />
        <rect
          x="12"
          y="12"
          width={SVG_W - 24}
          height={SVG_H - 24}
          rx="18"
          fill="none"
          stroke="#fcf8ee"
          strokeOpacity="0.28"
          strokeWidth="2"
          strokeDasharray="8 6"
        />

        {/* Chalk board lines (shadow pass + crisp chalk pass) */}
        <g strokeLinecap="round">
          {edges.map(([a, b]) => {
            const pa = pointToSvg(points[a]);
            const pb = pointToSvg(points[b]);
            return (
              <g key={`${a}-${b}`}>
                <line
                  x1={pa.cx + 1.5}
                  y1={pa.cy + 2}
                  x2={pb.cx + 1.5}
                  y2={pb.cy + 2}
                  stroke="#57391c"
                  strokeOpacity="0.32"
                  strokeWidth="4.2"
                />
                <line
                  x1={pa.cx}
                  y1={pa.cy}
                  x2={pb.cx}
                  y2={pb.cy}
                  stroke="#fcf8ee"
                  strokeOpacity="0.92"
                  strokeWidth="3.2"
                />
              </g>
            );
          })}
        </g>

        {/* Last move golden trail */}
        {lastMovePoints.length >= 2 && (
          <g pointerEvents="none">
            <polyline
              points={lastMovePoints
                .map((id) => {
                  const p = pointToSvg(points[id]);
                  return `${p.cx},${p.cy}`;
                })
                .join(' ')}
              fill="none"
              stroke="#f59e0b"
              strokeWidth="5"
              strokeDasharray="7 5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.88"
            />
          </g>
        )}

        {/* Active capture chain trail */}
        {state.activeChain && state.activeChain.path.length >= 2 && (
          <polyline
            points={state.activeChain.path
              .map((id) => {
                const p = pointToSvg(points[id]);
                return `${p.cx},${p.cy}`;
              })
              .join(' ')}
            fill="none"
            stroke="#16a34a"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
            pointerEvents="none"
          />
        )}

        {/* 37 Intersection points, highlights, and pieces */}
        {points.map((pt) => {
          const { cx, cy } = pointToSvg(pt);
          const occupant = state.board[pt.id];
          const isSelected = selectedPoint === pt.id;
          const isStepTarget = stepTargets.has(pt.id);
          const isCaptureTarget = captureTargets.has(pt.id);
          const isCapturableEnemy = capturableEnemies.has(pt.id);
          const isLastFrom = pt.id === lastMoveStart && state.activeChain === null;
          const isLastTo = pt.id === lastMoveEnd && state.activeChain === null;

          const interactive =
            !disabled &&
            (isStepTarget ||
              isCaptureTarget ||
              (state.activeChain === null && occupant === state.turn) ||
              (state.activeChain !== null && state.activeChain.pieceAt === pt.id));

          return (
            <g
              key={pt.id}
              data-testid={`sg-point-${pt.x}-${pt.y}`}
              data-point-id={pt.id}
              data-occupant={occupant ?? 'empty'}
              onClick={() => {
                if (!disabled) onPointClick(pt.id);
              }}
              className={interactive ? 'cursor-pointer' : 'cursor-default'}
            >
              {/* Small chalk intersection dot */}
              <circle cx={cx} cy={cy} r="5.2" fill="#fcf8ee" stroke="#6e4720" strokeWidth="1.4" />

              {/* Last-move origin/destination ring */}
              {(isLastFrom || isLastTo) && (
                <circle
                  cx={cx}
                  cy={cy}
                  r="22"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2.5"
                  strokeDasharray={isLastFrom ? '4 4' : undefined}
                  opacity="0.82"
                />
              )}

              {/* Legal step target marker */}
              {isStepTarget && (
                <g>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="16"
                    fill="#16a34a"
                    fillOpacity="0.28"
                    stroke="#15803d"
                    strokeWidth="2.6"
                  />
                  <circle cx={cx} cy={cy} r="6.5" fill="#22c55e" stroke="#fcf8ee" strokeWidth="1.6" />
                </g>
              )}

              {/* Legal capture landing marker */}
              {isCaptureTarget && (
                <g>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="19"
                    fill="#f59e0b"
                    fillOpacity="0.34"
                    stroke="#d97706"
                    strokeWidth="3"
                  />
                  <circle cx={cx} cy={cy} r="7.5" fill="#fbbf24" stroke="#78350f" strokeWidth="1.6" />
                </g>
              )}

              {/* Piece rendering */}
              {occupant && (
                <g>
                  {/* Selected glow halo */}
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r="22"
                      fill="#fbbf24"
                      fillOpacity="0.32"
                      stroke="#fef08a"
                      strokeWidth="3.2"
                    />
                  )}

                  {/* Capturable enemy warning ring */}
                  {isCapturableEnemy && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r="20.5"
                      fill="none"
                      stroke="#fef08a"
                      strokeWidth="2.5"
                      strokeDasharray="4 3"
                    />
                  )}

                  {/* Drop shadow */}
                  <ellipse cx={cx + 2} cy={cy + 4} rx="15.5" ry="13.5" fill="#2b1b0e" opacity="0.4" />

                  {/* Seed body */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 16.5 : 15}
                    fill={occupant === 'bottom' ? 'url(#sg-piece-red)' : 'url(#sg-piece-black)'}
                    stroke={occupant === 'bottom' ? '#fef3c7' : '#fde68a'}
                    strokeWidth="2.2"
                  />

                  {/* Subtle inner seed ring */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r="9.5"
                    fill="none"
                    stroke="#ffffff"
                    strokeOpacity={occupant === 'bottom' ? 0.34 : 0.22}
                    strokeWidth="1.4"
                  />

                  {/* Gloss highlight */}
                  <ellipse
                    cx={cx - 4.5}
                    cy={cy - 5}
                    rx="4"
                    ry="2.6"
                    fill="#ffffff"
                    opacity="0.42"
                  />
                </g>
              )}

              {/* Generous mobile tap hit area */}
              <circle cx={cx} cy={cy} r="25" fill="transparent" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
