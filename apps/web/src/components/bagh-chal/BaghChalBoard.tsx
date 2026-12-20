import {
  BAGH_CHAL_BOARD,
  type BaghChalState,
  type BoardPoint,
} from '../../games/bagh-chal';

interface BaghChalBoardProps {
  state: BaghChalState;
  selectedPoint: number | null;
  placementTargets: ReadonlySet<number>;
  stepTargets: ReadonlySet<number>;
  captureTargets: ReadonlyMap<number, number>; // landingId -> jumpedGoatId
  blockedTigers: ReadonlySet<number>;
  disabled: boolean;
  onPointClick: (pointId: number) => void;
}

const SVG_SIZE = 500;
const PAD = 56;
const STEP = (SVG_SIZE - PAD * 2) / 4; // 97

function toSvg(pt: BoardPoint): { cx: number; cy: number } {
  return {
    cx: PAD + pt.x * STEP,
    cy: PAD + pt.y * STEP,
  };
}

export function BaghChalBoard({
  state,
  selectedPoint,
  placementTargets,
  stepTargets,
  captureTargets,
  blockedTigers,
  disabled,
  onPointClick,
}: BaghChalBoardProps) {
  const { points, edges } = BAGH_CHAL_BOARD;
  const capturableGoats = new Set<number>(captureTargets.values());

  const lastMove = state.lastMove;
  const lastFrom =
    lastMove && (lastMove.kind === 'step' || lastMove.kind === 'capture') ? lastMove.from : -1;
  const lastTo = lastMove ? lastMove.to : -1;

  return (
    <div className="mx-auto flex w-full max-w-[460px] items-center justify-center">
      <svg
        viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
        className="max-h-[58vh] w-full touch-manipulation select-none rounded-3xl border-4 border-[#8c5d32] shadow-xl sm:max-h-[62vh]"
        role="img"
        aria-label="বাঘ-ছাগল খেলার ৫×৫ ঐতিহ্যবাহী বোর্ড"
      >
        <defs>
          {/* Warm village earthen courtyard */}
          <radialGradient id="bc-earth" cx="50%" cy="46%" r="65%">
            <stop offset="0%" stopColor="#e2c496" />
            <stop offset="65%" stopColor="#cea26c" />
            <stop offset="100%" stopColor="#b2814c" />
          </radialGradient>

          {/* Tiger shield gradient */}
          <linearGradient id="bc-tiger-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="55%" stopColor="#ea580c" />
            <stop offset="100%" stopColor="#9a3412" />
          </linearGradient>

          {/* Goat coin gradient */}
          <radialGradient id="bc-goat-bg" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#f5efe0" />
            <stop offset="100%" stopColor="#d6c8ad" />
          </radialGradient>
        </defs>

        {/* Earthen surface */}
        <rect x="0" y="0" width={SVG_SIZE} height={SVG_SIZE} fill="url(#bc-earth)" />
        <ellipse cx="140" cy="145" rx="85" ry="52" fill="#b88952" opacity="0.22" />
        <ellipse cx="365" cy="360" rx="95" ry="56" fill="#b88952" opacity="0.22" />
        <rect
          x="14"
          y="14"
          width={SVG_SIZE - 28}
          height={SVG_SIZE - 28}
          rx="18"
          fill="none"
          stroke="#fcf8ee"
          strokeOpacity="0.28"
          strokeWidth="2"
          strokeDasharray="8 6"
        />

        {/* Chalk board lines */}
        <g strokeLinecap="round">
          {edges.map(([a, b]) => {
            const pa = toSvg(points[a]);
            const pb = toSvg(points[b]);
            return (
              <g key={`${a}-${b}`}>
                <line
                  x1={pa.cx + 1.5}
                  y1={pa.cy + 2}
                  x2={pb.cx + 1.5}
                  y2={pb.cy + 2}
                  stroke="#57391c"
                  strokeOpacity="0.32"
                  strokeWidth="4.4"
                />
                <line
                  x1={pa.cx}
                  y1={pa.cy}
                  x2={pb.cx}
                  y2={pb.cy}
                  stroke="#fcf8ee"
                  strokeOpacity="0.93"
                  strokeWidth="3.4"
                />
              </g>
            );
          })}
        </g>

        {/* Last move golden trail */}
        {lastFrom >= 0 && lastTo >= 0 && (
          <line
            x1={toSvg(points[lastFrom]).cx}
            y1={toSvg(points[lastFrom]).cy}
            x2={toSvg(points[lastTo]).cx}
            y2={toSvg(points[lastTo]).cy}
            stroke="#f59e0b"
            strokeWidth="5.5"
            strokeDasharray="7 5"
            strokeLinecap="round"
            opacity="0.88"
            pointerEvents="none"
          />
        )}

        {/* 25 Intersections & Pieces */}
        {points.map((pt) => {
          const { cx, cy } = toSvg(pt);
          const occupant = state.board[pt.id];
          const isSelected = selectedPoint === pt.id;
          const isPlacementTarget = placementTargets.has(pt.id);
          const isStepTarget = stepTargets.has(pt.id);
          const isCaptureTarget = captureTargets.has(pt.id);
          const isCapturableGoat = capturableGoats.has(pt.id);
          const isBlockedTiger = blockedTigers.has(pt.id);
          const isLastFrom = pt.id === lastFrom;
          const isLastTo = pt.id === lastTo;

          const interactive =
            !disabled &&
            (isPlacementTarget ||
              isStepTarget ||
              isCaptureTarget ||
              (occupant === 'tiger' && state.turn === 'tiger') ||
              (occupant === 'goat' && state.turn === 'goat' && state.phase === 'movement'));

          return (
            <g
              key={pt.id}
              data-testid={`bc-point-${pt.x}-${pt.y}`}
              data-point-id={pt.id}
              data-occupant={occupant ?? 'empty'}
              data-blocked={isBlockedTiger ? 'true' : 'false'}
              onClick={() => {
                if (!disabled) onPointClick(pt.id);
              }}
              className={interactive ? 'cursor-pointer' : 'cursor-default'}
            >
              {/* Chalk intersection dot */}
              <circle cx={cx} cy={cy} r="5.5" fill="#fcf8ee" stroke="#6e4720" strokeWidth="1.5" />

              {/* Last move indicator ring */}
              {(isLastFrom || isLastTo) && (
                <circle
                  cx={cx}
                  cy={cy}
                  r="27"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2.8"
                  strokeDasharray={isLastFrom ? '4 4' : undefined}
                  opacity="0.85"
                />
              )}

              {/* Goat placement target hint (subtle emerald ring on empty squares) */}
              {isPlacementTarget && (
                <g>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="15"
                    fill="#16a34a"
                    fillOpacity="0.18"
                    stroke="#15803d"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                  <circle cx={cx} cy={cy} r="4.5" fill="#22c55e" />
                </g>
              )}

              {/* Legal step target */}
              {isStepTarget && (
                <g>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="18"
                    fill="#16a34a"
                    fillOpacity="0.3"
                    stroke="#15803d"
                    strokeWidth="2.8"
                  />
                  <circle cx={cx} cy={cy} r="7" fill="#22c55e" stroke="#fcf8ee" strokeWidth="1.6" />
                </g>
              )}

              {/* Legal tiger capture landing target */}
              {isCaptureTarget && (
                <g>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="21"
                    fill="#dc2626"
                    fillOpacity="0.28"
                    stroke="#b91c1c"
                    strokeWidth="3.2"
                  />
                  <circle cx={cx} cy={cy} r="8" fill="#f59e0b" stroke="#7f1d1d" strokeWidth="1.8" />
                </g>
              )}

              {/* TIGER PIECE: Rounded diamond/shield + tiger face icon */}
              {occupant === 'tiger' && (
                <g>
                  {/* Blocked tiger distinct emerald lock halo */}
                  {isBlockedTiger && (
                    <g>
                      <circle
                        cx={cx}
                        cy={cy}
                        r="28.5"
                        fill="#0f766e"
                        fillOpacity="0.22"
                        stroke="#14b8a6"
                        strokeWidth="3.2"
                        strokeDasharray="5 3"
                      />
                    </g>
                  )}

                  {/* Selected halo */}
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r="27"
                      fill="#fbbf24"
                      fillOpacity="0.34"
                      stroke="#fef08a"
                      strokeWidth="3.5"
                    />
                  )}

                  {/* Shadow */}
                  <ellipse cx={cx + 2} cy={cy + 5} rx="20" ry="16" fill="#2b1b0e" opacity="0.42" />

                  {/* Distinct octagonal/rounded-square shield shape (NOT a plain circle) */}
                  <rect
                    x={cx - 20}
                    y={cy - 20}
                    width="40"
                    height="40"
                    rx="11"
                    fill="url(#bc-tiger-bg)"
                    stroke={isBlockedTiger ? '#5eead4' : '#fef3c7'}
                    strokeWidth="2.6"
                  />

                  {/* Stylized Tiger Head Icon */}
                  <g transform={`translate(${cx}, ${cy})`}>
                    {/* Pointed tiger ears */}
                    <polygon points="-13,-8 -9,-16 -3,-11" fill="#7c2d12" stroke="#fef3c7" strokeWidth="1.2" />
                    <polygon points="13,-8 9,-16 3,-11" fill="#7c2d12" stroke="#fef3c7" strokeWidth="1.2" />
                    {/* Face silhouette */}
                    <circle cx="0" cy="1" r="11.5" fill="#fde68a" stroke="#7c2d12" strokeWidth="1.4" />
                    {/* Tiger forehead stripes */}
                    <path d="M-3,-8 L-3,-3 M0,-9 L0,-2 M3,-8 L3,-3" stroke="#7c2d12" strokeWidth="1.8" strokeLinecap="round" />
                    {/* Whisker stripes */}
                    <path d="M-11,1 L-6,1 M6,1 L11,1" stroke="#7c2d12" strokeWidth="1.5" strokeLinecap="round" />
                    {/* Fierce eyes */}
                    <circle cx="-4.2" cy="0.5" r="1.8" fill="#1f130d" />
                    <circle cx="4.2" cy="0.5" r="1.8" fill="#1f130d" />
                    {/* Nose & muzzle */}
                    <polygon points="-2.6,4.5 2.6,4.5 0,7.2" fill="#9a3412" />
                  </g>

                  {/* Tiny "আটকা" badge on fully blocked tiger */}
                  {isBlockedTiger && (
                    <g transform={`translate(${cx + 15}, ${cy - 16})`}>
                      <circle cx="0" cy="0" r="9" fill="#0f766e" stroke="#ccfbf1" strokeWidth="1.6" />
                      <path
                        d="M-3,1 V-2 A3,3 0 0,1 3,-2 V1 M-4,1 H4 V5 H-4 Z"
                        fill="#ccfbf1"
                        stroke="#ccfbf1"
                        strokeWidth="0.6"
                      />
                    </g>
                  )}
                </g>
              )}

              {/* GOAT PIECE: Smooth ivory circle + horned goat head icon */}
              {occupant === 'goat' && (
                <g>
                  {/* Warning ring when jumpable by selected tiger */}
                  {isCapturableGoat && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r="24.5"
                      fill="none"
                      stroke="#dc2626"
                      strokeWidth="3"
                      strokeDasharray="4 3"
                    />
                  )}

                  {/* Selected halo */}
                  {isSelected && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r="24"
                      fill="#fbbf24"
                      fillOpacity="0.35"
                      stroke="#fef08a"
                      strokeWidth="3.2"
                    />
                  )}

                  {/* Shadow */}
                  <ellipse cx={cx + 2} cy={cy + 4.5} rx="17" ry="14" fill="#2b1b0e" opacity="0.38" />

                  {/* Smooth circular ivory coin */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 19 : 17.5}
                    fill="url(#bc-goat-bg)"
                    stroke="#1e5631"
                    strokeWidth="2.5"
                  />

                  {/* Stylized Goat Head & Curved Horns Icon */}
                  <g transform={`translate(${cx}, ${cy + 1})`}>
                    {/* Curved horns */}
                    <path
                      d="M-3,-6 Q-9,-13 -11,-7 M3,-6 Q9,-13 11,-7"
                      fill="none"
                      stroke="#574536"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    {/* Ears */}
                    <ellipse cx="-8" cy="-3" rx="3.2" ry="1.8" transform="rotate(-20 -8 -3)" fill="#785e49" />
                    <ellipse cx="8" cy="-3" rx="3.2" ry="1.8" transform="rotate(20 8 -3)" fill="#785e49" />
                    {/* Goat face */}
                    <path
                      d="M-6,-5 C-6,-8 6,-8 6,-5 L4.5,6 C3,9 -3,9 -4.5,6 Z"
                      fill="#574536"
                    />
                    {/* Eyes & snout dot */}
                    <circle cx="-2.4" cy="-1.2" r="1.2" fill="#fcf9f2" />
                    <circle cx="2.4" cy="-1.2" r="1.2" fill="#fcf9f2" />
                    <circle cx="0" cy="4.2" r="1.4" fill="#e9dec6" />
                  </g>
                </g>
              )}

              {/* Generous mobile touch hit area */}
              <circle cx={cx} cy={cy} r="28" fill="transparent" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
