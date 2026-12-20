import { PEN_FIGHT_CONFIG as CFG, type ArenaPreset } from './constants.js';
import { nextSeededRandom, normalizeSeed } from './rng.js';
import type {
  ArenaKey,
  BalanceTune,
  MatchConfig,
  MatchState,
  PenState,
  PenStyleKey,
  PhysicsEvent,
  PlayerIndex,
  Rect2D,
  ShotInput,
} from './types.js';

function drawRandom(state: MatchState): number {
  const { value, nextState } = nextSeededRandom(state.rngState);
  state.rngState = nextState;
  return value;
}

export function getArenaPreset(arena: ArenaKey): ArenaPreset {
  return CFG.ARENAS[arena];
}

export function getEffectiveEdgeSaves(arena: ArenaKey, tune: BalanceTune): number {
  const preset = getArenaPreset(arena);
  return preset.savesOverride !== null ? preset.savesOverride : tune.edgeSaves;
}

export function getRailRects(arena: ArenaKey): Rect2D[] {
  if (!getArenaPreset(arena).rails) return [];
  const d = CFG.DESK;
  const w = CFG.RAIL_SEGMENT_W;
  const t = CFG.RAIL_THICKNESS;
  const x = d.x + (d.w - w) / 2;
  return [
    { x, y: d.y, w, h: t },
    { x, y: d.y + d.h - t, w, h: t },
  ];
}

export function isInLipZone(pen: PenState): boolean {
  const d = CFG.DESK;
  const lz = d.lipZone;
  return (
    pen.x < d.x + lz ||
    pen.x > d.x + d.w - lz ||
    pen.y < d.y + lz ||
    pen.y > d.y + d.h - lz
  );
}

export function isOffDesk(pen: PenState): boolean {
  const d = CFG.DESK;
  return (
    pen.x < d.x ||
    pen.x > d.x + d.w ||
    pen.y < d.y ||
    pen.y > d.y + d.h
  );
}

export function computeFlickSpeed(
  power: number,
  pen: PenState,
  arena: ArenaKey,
  tune: BalanceTune,
): number {
  const t = Math.max(0, Math.min(1, power));
  const curved = Math.pow(t, CFG.POWER_CURVE_EXP);
  const preset = getArenaPreset(arena);
  return curved * CFG.MAX_FLICK_SPEED * pen.dragScale * tune.flickScale * preset.flickMult;
}

export function getGrabWorldPoint(pen: PenState, grabLocalOffset: number): { x: number; y: number } {
  const clampedOffset = Math.max(-pen.L / 2, Math.min(pen.L / 2, grabLocalOffset));
  return {
    x: pen.x + Math.cos(pen.theta) * clampedOffset,
    y: pen.y + Math.sin(pen.theta) * clampedOffset,
  };
}

export function hitTestPen(
  pen: PenState,
  px: number,
  py: number,
): { hit: boolean; localOffset: number } {
  const dx = px - pen.x;
  const dy = py - pen.y;
  const cos = Math.cos(-pen.theta);
  const sin = Math.sin(-pen.theta);
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const clampedX = Math.max(-pen.L / 2, Math.min(pen.L / 2, lx));
  return {
    hit: Math.hypot(lx - clampedX, ly) <= CFG.HIT_PEN_TOLERANCE,
    localOffset: clampedX,
  };
}

export function createPenState(
  owner: PlayerIndex,
  x: number,
  y: number,
  theta: number,
  penStyle: PenStyleKey,
  edgeSavesLeft: number,
): PenState {
  const style = CFG.STYLES[penStyle];
  const L = CFG.PEN_LENGTH;
  const m = style.mass;
  const I = (1 / 12) * m * L * L;
  return {
    owner,
    x,
    y,
    theta,
    vx: 0,
    vy: 0,
    omega: 0,
    L,
    W: CFG.PEN_WIDTH,
    mass: m,
    invMass: 1 / m,
    inertia: I,
    invInertia: 1 / I,
    linearDamp: style.linearDamp,
    angularDamp: style.angularDamp,
    dragScale: style.dragScale,
    edgeSavesLeft,
    wobbleTimer: 0,
    falling: false,
    fallProgress: 0,
    fallScale: 1,
    fallTilt: 0,
    fallAlpha: 1,
    out: false,
  };
}

export function applyPenStyleToMatch(state: MatchState, styleKey: PenStyleKey): void {
  state.penStyle = styleKey;
  const style = CFG.STYLES[styleKey];
  for (const pen of state.pens) {
    pen.mass = style.mass;
    pen.invMass = 1 / style.mass;
    pen.inertia = (1 / 12) * style.mass * pen.L * pen.L;
    pen.invInertia = 1 / pen.inertia;
    pen.linearDamp = style.linearDamp;
    pen.angularDamp = style.angularDamp;
    pen.dragScale = style.dragScale;
  }
}

export function resetRoundPens(state: MatchState): void {
  const d = CFG.DESK;
  const cy = d.y + d.h / 2;
  const saves = getEffectiveEdgeSaves(state.arena, state.tune);

  const p0JitterY = (drawRandom(state) - 0.5) * 20;
  const p0JitterTheta = (drawRandom(state) - 0.5) * 0.14;
  const p1JitterY = (drawRandom(state) - 0.5) * 20;
  const p1JitterTheta = (drawRandom(state) - 0.5) * 0.14;

  state.pens = [
    createPenState(0, d.x + d.w * 0.3, cy + p0JitterY, p0JitterTheta, state.penStyle, saves),
    createPenState(
      1,
      d.x + d.w * 0.7,
      cy + p1JitterY,
      Math.PI + p1JitterTheta,
      state.penStyle,
      saves,
    ),
  ];
  state.rally = 0;
  state.settleTimer = 0;
  state.aiPlan = null;
  state.eventCooldowns = { pen: 0, eraser: 0, rail: 0 };
}

export function createMatchState(config: MatchConfig, startInMenu = false): MatchState {
  const normalizedSeed = normalizeSeed(config.seed);
  const mergedTune: BalanceTune = {
    ...CFG.DEFAULT_TUNE,
    ...config.tune,
  };
  const firstTurn: PlayerIndex = config.firstTurn ?? 0;

  const placeholderPen0 = createPenState(0, 0, 0, 0, config.penStyle, 0);
  const placeholderPen1 = createPenState(1, 0, 0, Math.PI, config.penStyle, 0);

  const state: MatchState = {
    seed: normalizedSeed,
    rngState: normalizedSeed,
    phase: startInMenu ? 'menu' : 'aim',
    mode: config.mode,
    arena: config.arena,
    difficulty: config.difficulty,
    penStyle: config.penStyle,
    eraserEnabled: config.eraserEnabled,
    winScore: config.winScore,
    tune: mergedTune,

    firstTurn,
    turn: firstTurn,
    scores: [0, 0],
    round: 1,
    rally: 0,
    stats: {
      totalTurns: 0,
      edgeSavesUsed: 0,
      longestRally: 0,
    },

    settleTimer: 0,
    roundEndTimer: 0,
    aiTimer: 0,
    aiPlan: null,
    eventCooldowns: { pen: 0, eraser: 0, rail: 0 },

    pens: [placeholderPen0, placeholderPen1],
    shotHistory: [],
  };

  resetRoundPens(state);
  return state;
}

function getPenCircles(pen: PenState): Array<{ x: number; y: number; r: number }> {
  const circles: Array<{ x: number; y: number; r: number }> = [];
  const count: number = CFG.PEN_CIRCLES;
  const radius = pen.W / 2;
  const usableHalf = pen.L / 2 - radius;
  const cos = Math.cos(pen.theta);
  const sin = Math.sin(pen.theta);

  for (let i = 0; i < count; i++) {
    const t = count <= 1 ? 0 : (i / (count - 1)) * 2 - 1;
    const localX = t * usableHalf;
    circles.push({
      x: pen.x + cos * localX,
      y: pen.y + sin * localX,
      r: radius,
    });
  }
  return circles;
}

function applyImpulseAtPoint(
  pen: PenState,
  jx: number,
  jy: number,
  px: number,
  py: number,
  speedCap: number = CFG.MAX_SPEED,
): void {
  const rx = px - pen.x;
  const ry = py - pen.y;
  pen.vx += jx * pen.invMass;
  pen.vy += jy * pen.invMass;
  pen.omega += (rx * jy - ry * jx) * pen.invInertia;

  const spd = Math.hypot(pen.vx, pen.vy);
  if (spd > speedCap) {
    const s = speedCap / spd;
    pen.vx *= s;
    pen.vy *= s;
  }
}

function resolvePenToPen(a: PenState, b: PenState, state: MatchState, events: PhysicsEvent[]): void {
  if (a.falling || b.falling || a.out || b.out) return;

  const aCfg = getArenaPreset(state.arena);
  const kbCap = state.tune.knockbackCap * aCfg.kbMult;
  const eBase = Math.min(0.94, state.tune.restitution * aCfg.bounceMult);

  let hit = false;
  let maxImpact = 0;
  let hitX = 0;
  let hitY = 0;

  for (let iter = 0; iter < CFG.PEN_SOLVER_ITERATIONS; iter++) {
    const circlesA = getPenCircles(a);
    const circlesB = getPenCircles(b);

    let bestOverlap = 0;
    let bestNx = 0;
    let bestNy = 0;
    let bestCx = 0;
    let bestCy = 0;

    for (let i = 0; i < circlesA.length; i++) {
      const ca = circlesA[i];
      for (let j = 0; j < circlesB.length; j++) {
        const cb = circlesB[j];
        const dx = cb.x - ca.x;
        const dy = cb.y - ca.y;
        const distSq = dx * dx + dy * dy;
        const minDist = ca.r + cb.r;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = minDist - dist;
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            if (dist > 1e-6) {
              bestNx = dx / dist;
              bestNy = dy / dist;
            } else {
              const cdx = b.x - a.x;
              const cdy = b.y - a.y;
              const cLen = Math.hypot(cdx, cdy) || 1;
              bestNx = cdx / cLen;
              bestNy = cdy / cLen;
            }
            bestCx = ca.x + bestNx * ca.r;
            bestCy = ca.y + bestNy * ca.r;
          }
        }
      }
    }

    if (bestOverlap <= 0) break;

    const totalInvMass = a.invMass + b.invMass;
    const sep =
      (bestOverlap * CFG.PEN_COLLISION_CORRECTION + CFG.PEN_SEPARATION_SLOP) / totalInvMass;
    a.x -= bestNx * sep * a.invMass;
    a.y -= bestNy * sep * a.invMass;
    b.x += bestNx * sep * b.invMass;
    b.y += bestNy * sep * b.invMass;

    const rAx = bestCx - a.x;
    const rAy = bestCy - a.y;
    const rBx = bestCx - b.x;
    const rBy = bestCy - b.y;
    const vAx = a.vx - a.omega * rAy;
    const vAy = a.vy + a.omega * rAx;
    const vBx = b.vx - b.omega * rBy;
    const vBy = b.vy + b.omega * rBx;
    const rvx = vBx - vAx;
    const rvy = vBy - vAy;
    const vn = rvx * bestNx + rvy * bestNy;

    if (vn < 0) {
      const rACrossN = rAx * bestNy - rAy * bestNx;
      const rBCrossN = rBx * bestNy - rBy * bestNx;
      const denom =
        a.invMass +
        b.invMass +
        rACrossN * rACrossN * a.invInertia +
        rBCrossN * rBCrossN * b.invInertia;

      const jImpulse = (-(1 + eBase) * vn) / denom;
      applyImpulseAtPoint(a, -jImpulse * bestNx, -jImpulse * bestNy, bestCx, bestCy, kbCap);
      applyImpulseAtPoint(b, jImpulse * bestNx, jImpulse * bestNy, bestCx, bestCy, kbCap);

      const tx = -bestNy;
      const ty = bestNx;
      const vt = rvx * tx + rvy * ty;
      const rACrossT = rAx * ty - rAy * tx;
      const rBCrossT = rBx * ty - rBy * tx;
      const denomT =
        a.invMass +
        b.invMass +
        rACrossT * rACrossT * a.invInertia +
        rBCrossT * rBCrossT * b.invInertia;
      let jt = -vt / denomT;
      const mu = CFG.TANGENTIAL_FRICTION_MU;
      jt = Math.max(-jImpulse * mu, Math.min(jImpulse * mu, jt));
      applyImpulseAtPoint(a, -jt * tx, -jt * ty, bestCx, bestCy, kbCap);
      applyImpulseAtPoint(b, jt * tx, jt * ty, bestCx, bestCy, kbCap);

      hit = true;
      if (Math.abs(vn) > maxImpact) {
        maxImpact = Math.abs(vn);
        hitX = bestCx;
        hitY = bestCy;
      }
    }
  }

  if (hit && maxImpact > 32 && state.eventCooldowns.pen <= 0) {
    const intensity = Math.min(1.1, maxImpact / 380);
    events.push({ type: 'pen_hit', x: hitX, y: hitY, intensity });
    state.eventCooldowns.pen = CFG.EVENT_COOLDOWN_PEN;
  }
}

function resolvePenToAABB(
  pen: PenState,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  restitution: number,
  kind: 'eraser' | 'rail',
  state: MatchState,
  events: PhysicsEvent[],
): void {
  if (pen.falling || pen.out) return;

  const circles = getPenCircles(pen);
  let maxImpact = 0;
  let hitX = 0;
  let hitY = 0;

  for (let i = 0; i < circles.length; i++) {
    const c = circles[i];
    const closestX = Math.max(rx, Math.min(rx + rw, c.x));
    const closestY = Math.max(ry, Math.min(ry + rh, c.y));
    const dx = c.x - closestX;
    const dy = c.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq < c.r * c.r) {
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : -1;
      const overlap = c.r - dist;
      pen.x += nx * overlap;
      pen.y += ny * overlap;

      const rpx = closestX - pen.x;
      const rpy = closestY - pen.y;
      const vx = pen.vx - pen.omega * rpy;
      const vy = pen.vy + pen.omega * rpx;
      const vn = vx * nx + vy * ny;
      if (vn >= 0) continue;

      const rCrossN = rpx * ny - rpy * nx;
      const denom = pen.invMass + rCrossN * rCrossN * pen.invInertia;
      const j = (-(1 + restitution) * vn) / denom;
      applyImpulseAtPoint(pen, j * nx, j * ny, closestX, closestY);

      if (Math.abs(vn) > maxImpact) {
        maxImpact = Math.abs(vn);
        hitX = closestX;
        hitY = closestY;
      }
    }
  }

  if (maxImpact > 40) {
    const intensity = Math.min(1, maxImpact / 350);
    if (kind === 'eraser' && state.eventCooldowns.eraser <= 0) {
      events.push({ type: 'eraser_hit', x: hitX, y: hitY, intensity });
      state.eventCooldowns.eraser = CFG.EVENT_COOLDOWN_ERASER;
    } else if (kind === 'rail' && state.eventCooldowns.rail <= 0) {
      events.push({ type: 'rail_hit', x: hitX, y: hitY, intensity });
      state.eventCooldowns.rail = CFG.EVENT_COOLDOWN_RAIL;
    }
  }
}

function tryLipEdgeSave(pen: PenState, state: MatchState, events: PhysicsEvent[]): boolean {
  if (pen.edgeSavesLeft <= 0 || pen.falling || pen.out) return false;
  if (isOffDesk(pen)) return false;

  const d = CFG.DESK;
  const band = CFG.EDGE_SAVE_BAND;
  const speed = Math.hypot(pen.vx, pen.vy);
  if (speed <= CFG.REST_LINEAR_EPS || speed > CFG.EDGE_SAVE_MAX_SPEED) {
    return false;
  }

  const nearLeft = pen.x <= d.x + band && pen.vx < -10;
  const nearRight = pen.x >= d.x + d.w - band && pen.vx > 10;
  const nearTop = pen.y <= d.y + band && pen.vy < -10;
  const nearBottom = pen.y >= d.y + d.h - band && pen.vy > 10;

  if (!nearLeft && !nearRight && !nearTop && !nearBottom) {
    return false;
  }

  const pad = CFG.EDGE_SAVE_PAD;
  pen.edgeSavesLeft -= 1;
  state.stats.edgeSavesUsed += 1;

  pen.x = Math.max(d.x + pad, Math.min(d.x + d.w - pad, pen.x));
  pen.y = Math.max(d.y + pad, Math.min(d.y + d.h - pad, pen.y));
  if (nearLeft || nearRight) pen.vx *= CFG.EDGE_SAVE_REBOUND;
  if (nearTop || nearBottom) pen.vy *= CFG.EDGE_SAVE_REBOUND;
  pen.omega *= 0.32;
  pen.wobbleTimer = 0.55;

  events.push({ type: 'edge_save', owner: pen.owner, x: pen.x, y: pen.y });
  return true;
}

function triggerFallAtDeskEdge(pen: PenState, events: PhysicsEvent[]): void {
  const d = CFG.DESK;
  pen.x = Math.max(d.x, Math.min(d.x + d.w, pen.x));
  pen.y = Math.max(d.y, Math.min(d.y + d.h, pen.y));

  const spd = Math.hypot(pen.vx, pen.vy);
  if (spd > CFG.FALL_MAX_DRIFT_SPEED) {
    const s = CFG.FALL_MAX_DRIFT_SPEED / spd;
    pen.vx *= s;
    pen.vy *= s;
  }

  pen.falling = true;
  events.push({ type: 'fall_off', owner: pen.owner });
}

export function planAiShotForPlayer(state: MatchState, owner: PlayerIndex): ShotInput | null {
  const aiPen = state.pens[owner];
  const oppPen = state.pens[owner === 0 ? 1 : 0];
  if (!aiPen || !oppPen || aiPen.falling || aiPen.out) return null;

  const d = CFG.DESK;
  const cx = d.x + d.w / 2;
  const cy = d.y + d.h / 2;
  const preset = CFG.AI_PRESETS[state.difficulty];

  let targetX: number;
  let targetY: number;
  let desiredDrag: number;

  const aiNearEdge =
    aiPen.x < d.x + 85 ||
    aiPen.x > d.x + d.w - 85 ||
    aiPen.y < d.y + 85 ||
    aiPen.y > d.y + d.h - 85;

  if (aiNearEdge && state.difficulty !== 'easy') {
    targetX = cx + (drawRandom(state) - 0.5) * 80;
    targetY = cy + (drawRandom(state) - 0.5) * 60;
    desiredDrag = 72;
  } else {
    const distLeft = oppPen.x - d.x;
    const distRight = d.x + d.w - oppPen.x;
    const distTop = oppPen.y - d.y;
    const distBottom = d.y + d.h - oppPen.y;
    const minEdge = Math.min(distLeft, distRight, distTop, distBottom);

    let biasX = 0;
    let biasY = 0;
    if (minEdge === distLeft) biasX = -18;
    else if (minEdge === distRight) biasX = 18;
    else if (minEdge === distTop) biasY = -18;
    else biasY = 18;

    targetX = oppPen.x + biasX;
    targetY = oppPen.y + biasY;
    const dist = Math.hypot(targetX - aiPen.x, targetY - aiPen.y);
    desiredDrag = Math.min(CFG.MAX_DRAG_DIST, Math.max(66, dist * 0.36));
  }

  const baseAngle = Math.atan2(targetY - aiPen.y, targetX - aiPen.x);
  const angle = baseAngle + (drawRandom(state) - 0.5) * 2 * preset.angleErr;
  const dragDist = Math.min(
    CFG.MAX_DRAG_DIST,
    Math.max(46, desiredDrag * (1 + (drawRandom(state) - 0.5) * 2 * preset.powerErr)),
  );

  const localOffsets = state.difficulty === 'hard' ? [0, -16, 16] : [0];
  const offsetIdx = Math.floor(drawRandom(state) * localOffsets.length);
  const grabLocalOffset = localOffsets[offsetIdx] ?? 0;

  return {
    turn: owner,
    grabLocalOffset,
    angle,
    power: Math.max(0, Math.min(1, dragDist / CFG.MAX_DRAG_DIST)),
  };
}

export function planAiShot(state: MatchState): ShotInput | null {
  return planAiShotForPlayer(state, 1);
}

export function applyShot(state: MatchState, shot: ShotInput): PhysicsEvent[] {
  if (state.phase !== 'aim' && state.phase !== 'ai_thinking') {
    return [];
  }
  if (shot.turn !== state.turn) {
    return [];
  }

  const pen = state.pens[shot.turn];
  if (!pen || pen.falling || pen.out) {
    return [];
  }

  const clampedPower = Math.max(0, Math.min(1, shot.power));
  const clampedOffset = Math.max(-pen.L / 2, Math.min(pen.L / 2, shot.grabLocalOffset));
  const grab = getGrabWorldPoint(pen, clampedOffset);

  const speed = computeFlickSpeed(clampedPower, pen, state.arena, state.tune);
  const impulseMag = speed * pen.mass;
  const dirX = Math.cos(shot.angle);
  const dirY = Math.sin(shot.angle);

  applyImpulseAtPoint(pen, dirX * impulseMag, dirY * impulseMag, grab.x, grab.y, CFG.MAX_SPEED);

  state.rally += 1;
  state.stats.totalTurns += 1;
  if (state.rally > state.stats.longestRally) {
    state.stats.longestRally = state.rally;
  }

  state.shotHistory.push({
    turn: shot.turn,
    grabLocalOffset: clampedOffset,
    angle: shot.angle,
    power: clampedPower,
  });

  state.aiPlan = null;
  state.phase = 'simulating';
  state.settleTimer = 0;

  return [{ type: 'flick', owner: shot.turn, power: clampedPower }];
}

function handleRoundOutcome(
  state: MatchState,
  p0Out: boolean,
  p1Out: boolean,
  events: PhysicsEvent[],
): void {
  if (p0Out && p1Out) {
    events.push({
      type: 'round_scored',
      outcome: 'draw',
      scores: [state.scores[0], state.scores[1]],
      isMatchPoint: false,
    });
  } else if (p1Out) {
    state.scores[0] += 1;
    const isMatchPoint = state.scores[0] >= state.winScore;
    events.push({
      type: 'round_scored',
      outcome: 'p1',
      scores: [state.scores[0], state.scores[1]],
      isMatchPoint,
    });
  } else if (p0Out) {
    state.scores[1] += 1;
    const isMatchPoint = state.scores[1] >= state.winScore;
    events.push({
      type: 'round_scored',
      outcome: 'p2',
      scores: [state.scores[0], state.scores[1]],
      isMatchPoint,
    });
  }

  if (state.scores[0] >= state.winScore || state.scores[1] >= state.winScore) {
    state.phase = 'match_end';
    const winner: PlayerIndex = state.scores[0] >= state.winScore ? 0 : 1;
    events.push({
      type: 'match_won',
      winner,
      scores: [state.scores[0], state.scores[1]],
    });
  } else {
    state.phase = 'round_end';
    state.roundEndTimer = CFG.ROUND_END_DELAY_SEC;
  }
}

export function stepFixed(state: MatchState, dt: number = CFG.FIXED_DT): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];
  if (state.phase === 'menu' || state.phase === 'match_end') {
    return events;
  }

  const subDt = dt / CFG.SUBSTEPS;
  const aCfg = getArenaPreset(state.arena);
  const rails = getRailRects(state.arena);
  const d = CFG.DESK;
  const ex = d.x + d.w / 2 - CFG.ERASER.w / 2;
  const ey = d.y + d.h / 2 - CFG.ERASER.h / 2;

  for (let s = 0; s < CFG.SUBSTEPS; s++) {
    state.eventCooldowns.pen = Math.max(0, state.eventCooldowns.pen - subDt);
    state.eventCooldowns.eraser = Math.max(0, state.eventCooldowns.eraser - subDt);
    state.eventCooldowns.rail = Math.max(0, state.eventCooldowns.rail - subDt);

    for (const pen of state.pens) {
      if (pen.out) continue;
      if (pen.wobbleTimer > 0) {
        pen.wobbleTimer = Math.max(0, pen.wobbleTimer - subDt);
      }

      if (pen.falling) {
        const fallDamp = Math.exp(-CFG.FALL_DRIFT_DAMP * subDt);
        pen.vx *= fallDamp;
        pen.vy *= fallDamp;
        pen.x += pen.vx * subDt;
        pen.y += pen.vy * subDt;
        pen.fallProgress += subDt * 2.2;
        pen.fallScale = Math.max(0.32, 1 - pen.fallProgress * 0.68);
        pen.fallTilt += (pen.omega >= 0 ? 1 : -1) * subDt * 2.4;
        pen.fallAlpha = Math.max(0, 1 - pen.fallProgress * 1.15);
        if (pen.fallProgress >= 1) {
          pen.out = true;
        }
        continue;
      }

      pen.x += pen.vx * subDt;
      pen.y += pen.vy * subDt;
      pen.theta += pen.omega * subDt;

      const lipMult = isInLipZone(pen) ? CFG.LIP_FRICTION_MULT : 1.0;
      const linF = Math.exp(
        -pen.linearDamp * state.tune.frictionScale * aCfg.fricMult * lipMult * subDt,
      );
      const angF = Math.exp(-pen.angularDamp * state.tune.frictionScale * aCfg.fricMult * subDt);
      pen.vx *= linF;
      pen.vy *= linF;
      pen.omega *= angF;

      if (state.eraserEnabled) {
        resolvePenToAABB(
          pen,
          ex,
          ey,
          CFG.ERASER.w,
          CFG.ERASER.h,
          CFG.ERASER.restitution,
          'eraser',
          state,
          events,
        );
      }

      for (const rail of rails) {
        resolvePenToAABB(
          pen,
          rail.x,
          rail.y,
          rail.w,
          rail.h,
          CFG.RAIL_RESTITUTION,
          'rail',
          state,
          events,
        );
      }

      tryLipEdgeSave(pen, state, events);
    }

    resolvePenToPen(state.pens[0], state.pens[1], state, events);

    for (const pen of state.pens) {
      if (pen.out || pen.falling) continue;
      if (isOffDesk(pen)) {
        triggerFallAtDeskEdge(pen, events);
      }
    }
  }

  if (state.phase === 'simulating') {
    const p0 = state.pens[0];
    const p1 = state.pens[1];
    const anyFalling = p0.falling || p1.falling;
    const allSettled =
      !anyFalling &&
      Math.hypot(p0.vx, p0.vy) < CFG.REST_LINEAR_EPS &&
      Math.abs(p0.omega) < CFG.REST_ANGULAR_EPS &&
      Math.hypot(p1.vx, p1.vy) < CFG.REST_LINEAR_EPS &&
      Math.abs(p1.omega) < CFG.REST_ANGULAR_EPS;

    if (p0.out || p1.out) {
      handleRoundOutcome(state, p0.falling || p0.out, p1.falling || p1.out, events);
    } else if (allSettled) {
      state.settleTimer += dt;
      if (state.settleTimer >= CFG.STOP_DELAY_SEC) {
        p0.vx = 0;
        p0.vy = 0;
        p0.omega = 0;
        p1.vx = 0;
        p1.vy = 0;
        p1.omega = 0;

        state.turn = state.turn === 0 ? 1 : 0;
        if (state.mode === 'ai' && state.turn === 1) {
          state.phase = 'ai_thinking';
          state.aiTimer = CFG.AI_THINK_DELAY_SEC;
          state.aiPlan = planAiShot(state);
        } else {
          state.phase = 'aim';
        }
      }
    } else {
      state.settleTimer = 0;
    }
  } else if (state.phase === 'ai_thinking') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0 && state.aiPlan) {
      const plan = state.aiPlan;
      state.aiPlan = null;
      const shotEvents = applyShot(state, plan);
      events.push(...shotEvents);
    }
  } else if (state.phase === 'round_end') {
    state.roundEndTimer -= dt;
    if (state.roundEndTimer <= 0) {
      state.round += 1;
      const first = state.firstTurn ?? 0;
      state.turn = state.round % 2 === 1 ? first : first === 0 ? 1 : 0;
      resetRoundPens(state);
      if (state.mode === 'ai' && state.turn === 1) {
        state.phase = 'ai_thinking';
        state.aiTimer = CFG.AI_ROUND_START_DELAY_SEC;
        state.aiPlan = planAiShot(state);
      } else {
        state.phase = 'aim';
      }
    }
  }

  return events;
}

export function stepWithAccumulator(
  state: MatchState,
  frameDt: number,
  accumulator: number,
): { accumulator: number; events: PhysicsEvent[]; steps: number } {
  const clampedDt = Math.min(CFG.MAX_FRAME_DT, Math.max(0, frameDt));
  let acc = accumulator + clampedDt;
  const allEvents: PhysicsEvent[] = [];
  let steps = 0;

  while (acc >= CFG.FIXED_DT) {
    const stepEvents = stepFixed(state, CFG.FIXED_DT);
    if (stepEvents.length > 0) {
      allEvents.push(...stepEvents);
    }
    acc -= CFG.FIXED_DT;
    steps += 1;
  }

  return { accumulator: acc, events: allEvents, steps };
}

/**
 * Computes a deterministic 32-bit FNV-1a hex hash of the settled Pen Fight match state
 * for server-vs-client sync verification.
 */
export function computeMatchStateHash(state: MatchState): string {
  const parts = [
    state.phase,
    state.turn,
    state.firstTurn,
    state.round,
    state.rally,
    state.scores[0],
    state.scores[1],
    state.rngState,
    ...state.pens.flatMap((p) => [
      p.owner,
      Math.round(p.x * 1000),
      Math.round(p.y * 1000),
      Math.round(p.theta * 10000),
      p.edgeSavesLeft,
      p.falling ? 1 : 0,
      p.out ? 1 : 0,
    ]),
  ];
  const str = parts.join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Authoritative single-shot simulation helper for online server play:
 * applies the shot and steps the fixed-timestep engine until the shot settles
 * (including any round transition) and returns all events + final state hash.
 */
export function simulateShotToSettle(
  state: MatchState,
  shot: ShotInput,
  maxSteps = 6000,
): { events: PhysicsEvent[]; hash: string; steps: number } {
  const events: PhysicsEvent[] = [...applyShot(state, shot)];
  let steps = 0;
  while (state.phase !== 'aim' && state.phase !== 'match_end' && steps < maxSteps) {
    const stepEvents = stepFixed(state, CFG.FIXED_DT);
    if (stepEvents.length > 0) {
      events.push(...stepEvents);
    }
    steps += 1;
  }
  return {
    events,
    hash: computeMatchStateHash(state),
    steps,
  };
}

export interface ReplayOptions {
  frameDt?: number;
  maxStepsPerShot?: number;
}

export function replayMatch(
  config: MatchConfig,
  shots: readonly ShotInput[],
  options?: ReplayOptions,
): MatchState {
  const state = createMatchState(config, false);
  const frameDt = options?.frameDt ?? CFG.FIXED_DT;
  const maxSteps = options?.maxStepsPerShot ?? 6000;
  let accumulator = 0;

  const isWaitingForNextShot = () => state.phase !== 'aim' && state.phase !== 'match_end';

  for (const shot of shots) {
    if (state.phase === 'match_end') break;

    let guard = 0;
    while (isWaitingForNextShot() && guard < maxSteps) {
      const res = stepWithAccumulator(state, frameDt, accumulator);
      accumulator = res.accumulator;
      guard += Math.max(1, res.steps);
    }

    if (state.phase !== 'aim') break;

    applyShot(state, shot);

    guard = 0;
    while (isWaitingForNextShot() && guard < maxSteps) {
      const res = stepWithAccumulator(state, frameDt, accumulator);
      accumulator = res.accumulator;
      guard += Math.max(1, res.steps);
    }
  }

  return state;
}
