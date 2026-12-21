import { CARROM_CONFIG as CFG } from './constants.js';
import { nextCarromRandom, normalizeCarromSeed } from './rng.js';
import type {
  CarromCoin,
  CarromCoinKind,
  CarromEvent,
  CarromMatchConfig,
  CarromPlayerIndex,
  CarromShotInput,
  CarromState,
} from './types.js';

function drawRandom(state: CarromState): number {
  const res = nextCarromRandom(state.rngState);
  state.rngState = res.nextState;
  return res.value;
}

export function getPlayerCoinKind(player: CarromPlayerIndex): 'white' | 'black' {
  return player === 0 ? 'white' : 'black';
}

export function getBaselineY(player: CarromPlayerIndex): number {
  return CFG.BASELINE_Y[player];
}

/**
 * Builds the exact 19-coin Carrom center formation (1 red queen + 9 white + 9 black)
 * with zero placement jitter for 100% deterministic physics.
 */
export function buildInitialCoins(): CarromCoin[] {
  const coins: CarromCoin[] = [];
  const cx = CFG.CENTER;
  const cy = CFG.CENTER;
  const r = CFG.COIN_RADIUS;
  const d = r * 2 + CFG.RACK_GAP;

  const pushCoin = (id: string, kind: CarromCoinKind, x: number, y: number) => {
    coins.push({
      id,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: r,
      mass: CFG.COIN_MASS,
      pocketed: false,
    });
  };

  // Center Red Queen
  pushCoin('queen', 'queen', cx, cy);

  let whiteIdx = 1;
  let blackIdx = 1;

  // Inner hexagonal ring (6 coins): alternating white (0°, 120°, 240°) and black (60°, 180°, 300°)
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3;
    const x = cx + Math.cos(ang) * d;
    const y = cy + Math.sin(ang) * d;
    if (i % 2 === 0) {
      pushCoin(`w${whiteIdx++}`, 'white', x, y);
    } else {
      pushCoin(`b${blackIdx++}`, 'black', x, y);
    }
  }

  // Outer ring vertices (6 white coins -> classic Y-star formation, total 9 white)
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3;
    const x = cx + Math.cos(ang) * (d * 2);
    const y = cy + Math.sin(ang) * (d * 2);
    pushCoin(`w${whiteIdx++}`, 'white', x, y);
  }

  // Outer ring edge midpoints (6 black coins -> total 9 black)
  const midDist = Math.sqrt(3) * d;
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI) / 3 + Math.PI / 6;
    const x = cx + Math.cos(ang) * midDist;
    const y = cy + Math.sin(ang) * midDist;
    pushCoin(`b${blackIdx++}`, 'black', x, y);
  }

  return coins;
}

export function isStrikerPositionValid(
  state: Pick<CarromState, 'coins' | 'turn'>,
  strikerX: number,
  turnOverride?: CarromPlayerIndex,
): boolean {
  if (
    !Number.isFinite(strikerX) ||
    strikerX < CFG.BASELINE_X_MIN - 0.001 ||
    strikerX > CFG.BASELINE_X_MAX + 0.001
  ) {
    return false;
  }
  const by = getBaselineY(turnOverride ?? state.turn);
  const minDist = CFG.STRIKER_RADIUS + CFG.COIN_RADIUS + 1.2;
  const minDistSq = minDist * minDist;

  for (const coin of state.coins) {
    if (coin.pocketed) continue;
    const dx = coin.x - strikerX;
    const dy = coin.y - by;
    if (dx * dx + dy * dy < minDistSq) {
      return false;
    }
  }
  return true;
}

export function findNearestValidStrikerX(
  state: Pick<CarromState, 'coins' | 'turn'>,
  preferredX: number,
  turnOverride?: CarromPlayerIndex,
): number {
  const clamped = Math.max(CFG.BASELINE_X_MIN, Math.min(CFG.BASELINE_X_MAX, preferredX));
  if (isStrikerPositionValid(state, clamped, turnOverride)) {
    return clamped;
  }

  for (let delta = 4; delta <= CFG.BASELINE_X_MAX - CFG.BASELINE_X_MIN; delta += 4) {
    const right = clamped + delta;
    if (right <= CFG.BASELINE_X_MAX && isStrikerPositionValid(state, right, turnOverride)) {
      return right;
    }
    const left = clamped - delta;
    if (left >= CFG.BASELINE_X_MIN && isStrikerPositionValid(state, left, turnOverride)) {
      return left;
    }
  }

  return clamped;
}

function resetStrikerForTurn(state: CarromState, preferredX = CFG.CENTER): void {
  const x = findNearestValidStrikerX(state, preferredX);
  state.striker = {
    x,
    y: getBaselineY(state.turn),
    vx: 0,
    vy: 0,
    radius: CFG.STRIKER_RADIUS,
    mass: CFG.STRIKER_MASS,
    pocketed: false,
  };
}

function createEmptyTracker() {
  return {
    touchedAnyCoin: false,
    reachedOppositeHalf: false,
    strikerPocketed: false,
    pocketedCoinIds: [] as string[],
  };
}

function prepareTurnPhase(state: CarromState): void {
  resetStrikerForTurn(state, CFG.CENTER);
  state.settleTimer = 0;
  state.shotTracker = createEmptyTracker();

  if (state.mode === 'ai' && state.turn === 1) {
    state.phase = 'ai_thinking';
    state.aiTimer = CFG.AI_THINK_DELAY_SEC;
    state.aiPlan = planCarromAiShot(state);
  } else {
    state.phase = 'place_and_aim';
    state.aiPlan = null;
  }
}

export function createCarromMatch(config: CarromMatchConfig, startInMenu = false): CarromState {
  const seed = normalizeCarromSeed(config.seed);
  const totalBoards: 1 | 3 = config.totalBoards === 1 ? 1 : 3;
  const boardsToWin: 1 | 2 = totalBoards === 1 ? 1 : 2;
  const queenPointsEnabled = config.queenPointsEnabled ?? true;
  const firstTurn: CarromPlayerIndex = config.firstTurn ?? 0;

  const state: CarromState = {
    seed,
    rngState: seed,
    mode: config.mode,
    difficulty: config.difficulty,
    phase: startInMenu ? 'menu' : 'place_and_aim',
    boardNumber: 1,
    totalBoards,
    boardsToWin,
    queenPointsEnabled,
    turn: firstTurn,
    firstTurnOfBoard: firstTurn,
    scores: [0, 0],
    boardScores: [0, 0],
    boardsWon: [0, 0],
    pocketedOwnCount: [0, 0],
    coins: buildInitialCoins(),
    striker: {
      x: CFG.CENTER,
      y: getBaselineY(firstTurn),
      vx: 0,
      vy: 0,
      radius: CFG.STRIKER_RADIUS,
      mass: CFG.STRIKER_MASS,
      pocketed: false,
    },
    queenStatus: 'on_board',
    queenPendingBy: null,
    queenCoveredBy: null,
    shotTracker: createEmptyTracker(),
    settleTimer: 0,
    aiTimer: 0,
    aiPlan: null,
    eventCooldowns: { coin: 0, cushion: 0 },
    shotCount: 0,
    shotHistory: [],
    lastMessageBn: null,
    lastFoulBn: null,
    lastBoardWinner: null,
    matchWinner: null,
  };

  if (!startInMenu) {
    prepareTurnPhase(state);
  }
  return state;
}

export function startNextBoard(state: CarromState): void {
  if (state.phase !== 'board_end') return;
  state.boardNumber += 1;
  state.firstTurnOfBoard = state.firstTurnOfBoard === 0 ? 1 : 0;
  state.turn = state.firstTurnOfBoard;
  state.boardScores = [0, 0];
  state.pocketedOwnCount = [0, 0];
  state.coins = buildInitialCoins();
  state.queenStatus = 'on_board';
  state.queenPendingBy = null;
  state.queenCoveredBy = null;
  state.lastBoardWinner = null;
  state.lastFoulBn = null;
  state.lastMessageBn = `বোর্ড ${state.boardNumber} শুরু হয়েছে!`;
  prepareTurnPhase(state);
}

export function setStrikerX(state: CarromState, rawX: number): number {
  const clamped = Math.max(CFG.BASELINE_X_MIN, Math.min(CFG.BASELINE_X_MAX, rawX));
  if (state.phase !== 'place_and_aim') return state.striker.x;
  const validX = findNearestValidStrikerX(state, clamped);
  state.striker.x = validX;
  state.striker.y = getBaselineY(state.turn);
  return validX;
}

export function computeShotSpeed(power: number): number {
  const p = Math.max(CFG.MIN_SHOT_POWER, Math.min(CFG.MAX_SHOT_POWER, power));
  return Math.pow(p, CFG.POWER_CURVE_EXP) * CFG.MAX_SHOT_SPEED;
}

export function applyCarromShot(state: CarromState, shot: CarromShotInput): CarromEvent[] {
  if (state.phase !== 'place_and_aim' && state.phase !== 'ai_thinking') {
    return [];
  }
  if (shot.turn !== state.turn) {
    return [];
  }

  const strikerX = findNearestValidStrikerX(state, shot.strikerX);
  const clampedPower = Math.max(CFG.MIN_SHOT_POWER, Math.min(CFG.MAX_SHOT_POWER, shot.power));
  const speed = computeShotSpeed(clampedPower);

  state.striker.x = strikerX;
  state.striker.y = getBaselineY(state.turn);
  state.striker.vx = Math.cos(shot.angle) * speed;
  state.striker.vy = Math.sin(shot.angle) * speed;
  state.striker.pocketed = false;

  state.shotTracker = createEmptyTracker();
  state.settleTimer = 0;
  state.aiPlan = null;
  state.lastFoulBn = null;
  state.phase = 'simulating';
  state.shotCount += 1;

  state.shotHistory.push({
    turn: shot.turn,
    strikerX,
    angle: shot.angle,
    power: clampedPower,
  });

  return [
    {
      type: 'strike',
      owner: shot.turn,
      power: clampedPower,
      x: strikerX,
      y: state.striker.y,
    },
  ];
}

function findFreeCenterSpot(state: CarromState, radius: number): { x: number; y: number } {
  const cx = CFG.CENTER;
  const cy = CFG.CENTER;

  const isFree = (x: number, y: number): boolean => {
    for (const c of state.coins) {
      if (c.pocketed) continue;
      const minD = c.radius + radius + 1.0;
      const dx = c.x - x;
      const dy = c.y - y;
      if (dx * dx + dy * dy < minD * minD) return false;
    }
    return true;
  };

  if (isFree(cx, cy)) return { x: cx, y: cy };

  // Deterministic outward spiral search around center
  for (let ring = 1; ring <= 14; ring++) {
    const dist = ring * (radius * 1.15);
    const steps = Math.max(8, ring * 8);
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const x = cx + Math.cos(ang) * dist;
      const y = cy + Math.sin(ang) * dist;
      if (
        x >= CFG.PLAY_MIN + radius + 16 &&
        x <= CFG.PLAY_MAX - radius - 16 &&
        y >= CFG.PLAY_MIN + radius + 16 &&
        y <= CFG.PLAY_MAX - radius - 16 &&
        isFree(x, y)
      ) {
        return { x, y };
      }
    }
  }

  return { x: cx, y: cy };
}

function returnCoinToCenter(state: CarromState, coin: CarromCoin): void {
  const spot = findFreeCenterSpot(state, coin.radius);
  coin.pocketed = false;
  coin.x = spot.x;
  coin.y = spot.y;
  coin.vx = 0;
  coin.vy = 0;
}

function checkPocketCapture(
  x: number,
  y: number,
): { captured: boolean; pocketIndex: number; px: number; py: number } {
  const rSq = CFG.POCKET_CAPTURE_RADIUS * CFG.POCKET_CAPTURE_RADIUS;
  for (let i = 0; i < CFG.POCKETS.length; i++) {
    const p = CFG.POCKETS[i];
    const dx = x - p.x;
    const dy = y - p.y;
    if (dx * dx + dy * dy <= rSq) {
      return { captured: true, pocketIndex: i, px: p.x, py: p.y };
    }
  }
  return { captured: false, pocketIndex: -1, px: 0, py: 0 };
}

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  isStriker: boolean;
}

function applyDamping(body: Body, subDt: number): void {
  const spd = Math.hypot(body.vx, body.vy);
  if (spd <= 1e-6) {
    body.vx = 0;
    body.vy = 0;
    return;
  }

  const expMult = Math.exp(-CFG.LINEAR_DAMP * subDt);
  const nextSpd = Math.max(0, spd * expMult - CFG.DRY_FRICTION_DECEL * subDt);
  if (nextSpd <= 0.25) {
    body.vx = 0;
    body.vy = 0;
  } else {
    const scale = nextSpd / spd;
    body.vx *= scale;
    body.vy *= scale;
  }
}

function resolveCushionBounce(
  body: Body,
  state: CarromState,
  events: CarromEvent[],
): void {
  const minX = CFG.PLAY_MIN + body.radius;
  const maxX = CFG.PLAY_MAX - body.radius;
  const minY = CFG.PLAY_MIN + body.radius;
  const maxY = CFG.PLAY_MAX - body.radius;

  let hitSpeed = 0;
  let hitX = body.x;
  let hitY = body.y;

  if (body.x < minX) {
    body.x = minX;
    if (body.vx < 0) {
      hitSpeed = Math.max(hitSpeed, Math.abs(body.vx));
      body.vx = -body.vx * CFG.RESTITUTION_CUSHION;
      hitX = CFG.PLAY_MIN;
      hitY = body.y;
    }
  } else if (body.x > maxX) {
    body.x = maxX;
    if (body.vx > 0) {
      hitSpeed = Math.max(hitSpeed, Math.abs(body.vx));
      body.vx = -body.vx * CFG.RESTITUTION_CUSHION;
      hitX = CFG.PLAY_MAX;
      hitY = body.y;
    }
  }

  if (body.y < minY) {
    body.y = minY;
    if (body.vy < 0) {
      hitSpeed = Math.max(hitSpeed, Math.abs(body.vy));
      body.vy = -body.vy * CFG.RESTITUTION_CUSHION;
      hitX = body.x;
      hitY = CFG.PLAY_MIN;
    }
  } else if (body.y > maxY) {
    body.y = maxY;
    if (body.vy > 0) {
      hitSpeed = Math.max(hitSpeed, Math.abs(body.vy));
      body.vy = -body.vy * CFG.RESTITUTION_CUSHION;
      hitX = body.x;
      hitY = CFG.PLAY_MAX;
    }
  }

  if (hitSpeed > 28 && state.eventCooldowns.cushion <= 0) {
    events.push({
      type: 'cushion_hit',
      x: hitX,
      y: hitY,
      intensity: Math.min(1, hitSpeed / 650),
    });
    state.eventCooldowns.cushion = CFG.EVENT_COOLDOWN_CUSHION;
  }
}

function resolveCirclePair(
  a: Body,
  b: Body,
  state: CarromState,
  events: CarromEvent[],
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) return;

  if (a.isStriker || b.isStriker) {
    state.shotTracker.touchedAnyCoin = true;
  }

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-6 ? dx / dist : 1;
  const ny = dist > 1e-6 ? dy / dist : 0;

  const invMassA = 1 / a.mass;
  const invMassB = 1 / b.mass;
  const totalInvMass = invMassA + invMassB;

  // Positional separation prevents any overlapping or sticking
  const overlap = minDist - dist + CFG.POSITION_CORRECTION_SLOP;
  if (overlap > 0) {
    a.x -= nx * overlap * (invMassA / totalInvMass);
    a.y -= ny * overlap * (invMassA / totalInvMass);
    b.x += nx * overlap * (invMassB / totalInvMass);
    b.y += ny * overlap * (invMassB / totalInvMass);
  }

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const velAlongNormal = rvx * nx + rvy * ny;
  if (velAlongNormal >= 0) return;

  const e = a.isStriker || b.isStriker ? CFG.RESTITUTION_STRIKER : CFG.RESTITUTION_COIN;
  const j = (-(1 + e) * velAlongNormal) / totalInvMass;

  a.vx -= j * nx * invMassA;
  a.vy -= j * ny * invMassA;
  b.vx += j * nx * invMassB;
  b.vy += j * ny * invMassB;

  const impactSpeed = Math.abs(velAlongNormal);
  if (impactSpeed > 26 && state.eventCooldowns.coin <= 0) {
    events.push({
      type: 'coin_hit',
      x: a.x + nx * a.radius,
      y: a.y + ny * a.radius,
      intensity: Math.min(1, impactSpeed / 560),
    });
    state.eventCooldowns.coin = CFG.EVENT_COOLDOWN_COIN;
  }
}

function getCoinRemainingCounts(state: CarromState): {
  white: number;
  black: number;
  queen: number;
} {
  let white = 0;
  let black = 0;
  let queen = 0;
  for (const c of state.coins) {
    if (c.pocketed) continue;
    if (c.kind === 'white') white += 1;
    else if (c.kind === 'black') black += 1;
    else queen += 1;
  }
  return { white, black, queen };
}

function resolveShotOutcome(state: CarromState, events: CarromEvent[]): void {
  const shooter = state.turn;
  const opponent: CarromPlayerIndex = shooter === 0 ? 1 : 0;
  const ownKind = getPlayerCoinKind(shooter);
  const oppKind = getPlayerCoinKind(opponent);
  const tracker = state.shotTracker;

  const pocketedThisShot = tracker.pocketedCoinIds
    .map((id) => state.coins.find((c) => c.id === id))
    .filter((c): c is CarromCoin => Boolean(c));

  const queenCoin = state.coins.find((c) => c.kind === 'queen')!;
  const wasPendingQueenByShooter =
    state.queenStatus === 'pending_cover' && state.queenPendingBy === shooter;

  // =========================================================================
  // 1. FOUL CHECK A: Striker pocketed
  // =========================================================================
  if (tracker.strikerPocketed) {
    state.scores[shooter] -= CFG.FOUL_PENALTY;
    state.boardScores[shooter] -= CFG.FOUL_PENALTY;

    // All coins pocketed on this foul shot return to center
    for (const coin of pocketedThisShot) {
      returnCoinToCenter(state, coin);
    }

    // If shooter had a pending uncovered queen from previous shot, return it too
    if (wasPendingQueenByShooter) {
      returnCoinToCenter(state, queenCoin);
      state.queenStatus = 'returned';
      state.queenPendingBy = null;
      events.push({ type: 'queen_returned' });
    }

    // Return one previously pocketed own coin to center if the shooter has any
    let returnedOwnCoin = false;
    if (state.pocketedOwnCount[shooter] > 0) {
      const prevPocketedOwn = state.coins.find((c) => c.kind === ownKind && c.pocketed);
      if (prevPocketedOwn) {
        returnCoinToCenter(state, prevPocketedOwn);
        state.pocketedOwnCount[shooter] = Math.max(0, state.pocketedOwnCount[shooter] - 1);
        returnedOwnCoin = true;
      }
    }

    const reasonBn = returnedOwnCoin
      ? 'ফাউল! স্ট্রাইকার পকেটে পড়েছে — ১০ পয়েন্ট কাটা ও ১টি গুটি কেন্দ্রে ফিরেছে।'
      : 'ফাউল! স্ট্রাইকার পকেটে পড়েছে — ১০ পয়েন্ট কাটা গেছে।';
    state.lastFoulBn = reasonBn;
    state.lastMessageBn = reasonBn;
    events.push({ type: 'foul', owner: shooter, reasonBn });

    state.turn = opponent;
    prepareTurnPhase(state);
    return;
  }

  // =========================================================================
  // 2. FOUL CHECK B: Striker did not touch any coin and did not cross center
  // =========================================================================
  if (!tracker.touchedAnyCoin && !tracker.reachedOppositeHalf) {
    for (const coin of pocketedThisShot) {
      returnCoinToCenter(state, coin);
    }

    if (wasPendingQueenByShooter) {
      returnCoinToCenter(state, queenCoin);
      state.queenStatus = 'returned';
      state.queenPendingBy = null;
      events.push({ type: 'queen_returned' });
    }

    const reasonBn = 'ফাউল! স্ট্রাইকার কোনো গুটি ছোঁয়নি বা বিপরীত অর্ধে পৌঁছায়নি — চাল শেষ।';
    state.lastFoulBn = reasonBn;
    state.lastMessageBn = reasonBn;
    events.push({ type: 'foul', owner: shooter, reasonBn });

    state.turn = opponent;
    prepareTurnPhase(state);
    return;
  }

  // =========================================================================
  // 3. LEGAL SHOT: Score pocketed coins & resolve Queen cover
  // =========================================================================
  const ownPocketed = pocketedThisShot.filter((c) => c.kind === ownKind);
  const oppPocketed = pocketedThisShot.filter((c) => c.kind === oppKind);
  const queenPocketedNow = pocketedThisShot.some((c) => c.kind === 'queen');

  if (ownPocketed.length > 0) {
    const pts = ownPocketed.length * CFG.POINTS_OWN_COIN;
    state.scores[shooter] += pts;
    state.boardScores[shooter] += pts;
    state.pocketedOwnCount[shooter] += ownPocketed.length;
  }

  if (oppPocketed.length > 0) {
    const pts = oppPocketed.length * CFG.POINTS_OPPONENT_COIN;
    state.scores[opponent] += pts;
    state.boardScores[opponent] += pts;
    state.pocketedOwnCount[opponent] += oppPocketed.length;
  }

  const msgs: string[] = [];

  const queenPts = state.queenPointsEnabled ? CFG.POINTS_QUEEN : 0;

  // Resolve pending queen cover from previous shot
  if (wasPendingQueenByShooter) {
    if (ownPocketed.length > 0) {
      state.scores[shooter] += queenPts;
      state.boardScores[shooter] += queenPts;
      state.queenStatus = 'covered';
      state.queenCoveredBy = shooter;
      state.queenPendingBy = null;
      events.push({ type: 'queen_covered', owner: shooter });
      msgs.push(
        queenPts > 0
          ? '👑 রানি ঢাকা হয়েছে (+৫০ পয়েন্ট)!'
          : '👑 রানি ঢাকা হয়েছে (রানি পয়েন্ট বন্ধ)!',
      );
    } else {
      returnCoinToCenter(state, queenCoin);
      state.queenStatus = 'returned';
      state.queenPendingBy = null;
      events.push({ type: 'queen_returned' });
      msgs.push('👑 রানি ঢাকা যায়নি — কেন্দ্রে ফিরে গেছে!');
    }
  }

  // Resolve queen pocketed on THIS shot
  if (queenPocketedNow) {
    events.push({ type: 'queen_pocketed', owner: shooter });
    if (ownPocketed.length > 0) {
      // Pocketed queen + own coin in the same shot covers immediately
      state.scores[shooter] += queenPts;
      state.boardScores[shooter] += queenPts;
      state.queenStatus = 'covered';
      state.queenCoveredBy = shooter;
      state.queenPendingBy = null;
      events.push({ type: 'queen_covered', owner: shooter });
      msgs.push(
        queenPts > 0
          ? '👑 রানি ও নিজের গুটি একসাথে পকেটে — +৫০ পয়েন্ট!'
          : '👑 রানি ও নিজের গুটি একসাথে পকেটে!',
      );
    } else if (oppPocketed.length > 0) {
      // Opponent coin ends turn so cover cannot happen
      returnCoinToCenter(state, queenCoin);
      state.queenStatus = 'returned';
      state.queenPendingBy = null;
      events.push({ type: 'queen_returned' });
      msgs.push('প্রতিপক্ষের গুটি পড়ায় চাল শেষ — রানি কেন্দ্রে ফিরেছে।');
    } else {
      state.queenStatus = 'pending_cover';
      state.queenPendingBy = shooter;
      msgs.push(
        queenPts > 0
          ? '👑 রানি পকেটে! পরের শটে নিজের গুটি ফেলে রানি ঢাকুন (+৫০)।'
          : '👑 রানি পকেটে! পরের শটে নিজের গুটি ফেলে রানি ঢাকুন।',
      );
    }
  } else if (ownPocketed.length > 0 && oppPocketed.length === 0 && msgs.length === 0) {
    msgs.push(`দারুণ শট! +${ownPocketed.length * CFG.POINTS_OWN_COIN} পয়েন্ট — আবার শট নিন!`);
  } else if (oppPocketed.length > 0) {
    msgs.push(`প্রতিপক্ষের গুটি পকেটে (+${oppPocketed.length * CFG.POINTS_OPPONENT_COIN} প্রতিপক্ষের) — চাল শেষ।`);
  }

  state.lastMessageBn = msgs.length > 0 ? msgs.join(' ') : null;

  // =========================================================================
  // 4. BOARD END CHECK (all coins pocketed OR one color fully cleared)
  // =========================================================================
  const remaining = getCoinRemainingCounts(state);
  const boardFinished =
    remaining.white === 0 ||
    remaining.black === 0 ||
    (remaining.white === 0 && remaining.black === 0 && remaining.queen === 0);

  if (boardFinished) {
    // If queen was still pending cover when board ended, it returns un-scored
    if (state.queenStatus === 'pending_cover') {
      returnCoinToCenter(state, queenCoin);
      state.queenStatus = 'returned';
      state.queenPendingBy = null;
      events.push({ type: 'queen_returned' });
    }

    const boardWinner: CarromPlayerIndex | 'draw' =
      state.boardScores[0] > state.boardScores[1]
        ? 0
        : state.boardScores[1] > state.boardScores[0]
          ? 1
          : 'draw';

    if (boardWinner !== 'draw') {
      state.boardsWon[boardWinner] += 1;
    }
    state.lastBoardWinner = boardWinner;

    const matchFinished =
      state.boardsWon[0] >= state.boardsToWin ||
      state.boardsWon[1] >= state.boardsToWin ||
      state.boardNumber >= state.totalBoards;

    events.push({
      type: 'board_won',
      boardNumber: state.boardNumber,
      winner: boardWinner,
      boardScores: [state.boardScores[0], state.boardScores[1]],
      scores: [state.scores[0], state.scores[1]],
      boardsWon: [state.boardsWon[0], state.boardsWon[1]],
    });

    if (matchFinished) {
      const winner: CarromPlayerIndex | 'draw' =
        state.boardsWon[0] !== state.boardsWon[1]
          ? state.boardsWon[0] > state.boardsWon[1]
            ? 0
            : 1
          : state.scores[0] !== state.scores[1]
            ? state.scores[0] > state.scores[1]
              ? 0
              : 1
            : 'draw';
      state.matchWinner = winner;
      state.phase = 'match_end';
      events.push({
        type: 'match_won',
        winner,
        scores: [state.scores[0], state.scores[1]],
        boardsWon: [state.boardsWon[0], state.boardsWon[1]],
      });
    } else {
      state.phase = 'board_end';
    }
    return;
  }

  // =========================================================================
  // 5. NEXT TURN
  // =========================================================================
  const keepTurn = (ownPocketed.length > 0 || queenPocketedNow) && oppPocketed.length === 0;
  state.turn = keepTurn ? shooter : opponent;
  prepareTurnPhase(state);
}

export function stepFixed(state: CarromState, dt: number = CFG.FIXED_DT): CarromEvent[] {
  const events: CarromEvent[] = [];
  if (state.phase === 'menu' || state.phase === 'board_end' || state.phase === 'match_end') {
    return events;
  }

  if (state.phase === 'ai_thinking') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0 && state.aiPlan) {
      const plan = state.aiPlan;
      state.aiPlan = null;
      events.push(...applyCarromShot(state, plan));
    }
    return events;
  }

  if (state.phase !== 'simulating') {
    return events;
  }

  const subDt = dt / CFG.SUBSTEPS;

  for (let s = 0; s < CFG.SUBSTEPS; s++) {
    state.eventCooldowns.coin = Math.max(0, state.eventCooldowns.coin - subDt);
    state.eventCooldowns.cushion = Math.max(0, state.eventCooldowns.cushion - subDt);

    const activeBodies: Body[] = [];

    if (!state.striker.pocketed) {
      state.striker.x += state.striker.vx * subDt;
      state.striker.y += state.striker.vy * subDt;

      // Track whether striker reached the opposite half of the board
      if (
        (state.turn === 0 && state.striker.y < CFG.CENTER) ||
        (state.turn === 1 && state.striker.y > CFG.CENTER)
      ) {
        state.shotTracker.reachedOppositeHalf = true;
      }

      const cap = checkPocketCapture(state.striker.x, state.striker.y);
      if (cap.captured) {
        state.striker.pocketed = true;
        state.striker.vx = 0;
        state.striker.vy = 0;
        state.shotTracker.strikerPocketed = true;
        events.push({
          type: 'pocket',
          kind: 'striker',
          x: cap.px,
          y: cap.py,
          pocketIndex: cap.pocketIndex,
        });
      } else {
        activeBodies.push({
          x: state.striker.x,
          y: state.striker.y,
          vx: state.striker.vx,
          vy: state.striker.vy,
          radius: state.striker.radius,
          mass: state.striker.mass,
          isStriker: true,
        });
      }
    }

    const coinIndexMap: number[] = [];
    for (let i = 0; i < state.coins.length; i++) {
      const c = state.coins[i];
      if (c.pocketed) continue;

      c.x += c.vx * subDt;
      c.y += c.vy * subDt;

      const cap = checkPocketCapture(c.x, c.y);
      if (cap.captured) {
        c.pocketed = true;
        c.vx = 0;
        c.vy = 0;
        state.shotTracker.pocketedCoinIds.push(c.id);
        events.push({
          type: 'pocket',
          kind: c.kind,
          x: cap.px,
          y: cap.py,
          pocketIndex: cap.pocketIndex,
        });
      } else {
        coinIndexMap.push(i);
        activeBodies.push({
          x: c.x,
          y: c.y,
          vx: c.vx,
          vy: c.vy,
          radius: c.radius,
          mass: c.mass,
          isStriker: false,
        });
      }
    }

    // Resolve all pairwise circle-circle collisions
    for (let i = 0; i < activeBodies.length; i++) {
      for (let j = i + 1; j < activeBodies.length; j++) {
        resolveCirclePair(activeBodies[i], activeBodies[j], state, events);
      }
    }

    // Cushion bounces + surface friction
    for (let i = 0; i < activeBodies.length; i++) {
      resolveCushionBounce(activeBodies[i], state, events);
      applyDamping(activeBodies[i], subDt);
    }

    // Write back updated positions & velocities
    let bodyCursor = 0;
    if (!state.striker.pocketed && activeBodies[0]?.isStriker) {
      const b = activeBodies[0];
      state.striker.x = b.x;
      state.striker.y = b.y;
      state.striker.vx = b.vx;
      state.striker.vy = b.vy;
      bodyCursor = 1;
    }

    for (let k = 0; k < coinIndexMap.length; k++) {
      const c = state.coins[coinIndexMap[k]];
      const b = activeBodies[bodyCursor + k];
      c.x = b.x;
      c.y = b.y;
      c.vx = b.vx;
      c.vy = b.vy;
    }
  }

  // Check if all pieces have come to rest
  let allRest =
    state.striker.pocketed || Math.hypot(state.striker.vx, state.striker.vy) < CFG.REST_SPEED_EPS;
  if (allRest) {
    for (const c of state.coins) {
      if (!c.pocketed && Math.hypot(c.vx, c.vy) >= CFG.REST_SPEED_EPS) {
        allRest = false;
        break;
      }
    }
  }

  if (allRest) {
    state.settleTimer += dt;
    if (state.settleTimer >= CFG.SETTLE_DELAY_SEC) {
      state.striker.vx = 0;
      state.striker.vy = 0;
      for (const c of state.coins) {
        c.vx = 0;
        c.vy = 0;
      }
      resolveShotOutcome(state, events);
    }
  } else {
    state.settleTimer = 0;
  }

  return events;
}

export function stepWithAccumulator(
  state: CarromState,
  frameDt: number,
  accumulator: number,
): { accumulator: number; events: CarromEvent[]; steps: number } {
  const clampedDt = Math.min(CFG.MAX_FRAME_DT, Math.max(0, frameDt));
  let acc = accumulator + clampedDt;
  const allEvents: CarromEvent[] = [];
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
 * Checks whether the straight segment from (ax, ay) to (bx, by) is unobstructed
 * by any active coin other than `ignoreCoinId`.
 */
function countPathObstructions(
  state: CarromState,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  clearanceRadius: number,
  ignoreCoinId: string,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-4) return 0;

  let blockers = 0;
  for (const c of state.coins) {
    if (c.pocketed || c.id === ignoreCoinId) continue;
    const t = Math.max(0, Math.min(1, ((c.x - ax) * abx + (c.y - ay) * aby) / lenSq));
    const px = ax + abx * t;
    const py = ay + aby * t;
    const dist = Math.hypot(c.x - px, c.y - py);
    if (dist < c.radius + clearanceRadius - 2) {
      blockers += 1;
    }
  }
  return blockers;
}

/**
 * Geometric Carrom AI that computes the easiest pocketable target coin (plus Queen
 * awareness on medium/hard) and outputs a standard serializable CarromShotInput
 * that runs through the exact same deterministic physics as human shots.
 */
export function planCarromAiShot(state: CarromState): CarromShotInput {
  const aiTurn = state.turn;
  const ownKind = getPlayerCoinKind(aiTurn);
  const preset = CFG.AI_PRESETS[state.difficulty];
  const baselineY = getBaselineY(aiTurn);
  const mustCoverQueen = state.queenStatus === 'pending_cover' && state.queenPendingBy === aiTurn;

  const ownCoins = state.coins.filter((c) => !c.pocketed && c.kind === ownKind);
  const queenCoin = state.coins.find((c) => !c.pocketed && c.kind === 'queen') ?? null;

  const targets: { coin: CarromCoin; bonus: number }[] = ownCoins.map((c) => ({
    coin: c,
    bonus: mustCoverQueen ? 55 : 0,
  }));

  // Queen awareness: consider queen if not already covered, and we have own coins left to cover
  if (queenCoin && !mustCoverQueen && ownCoins.length > 0 && preset.queenAwareness > 0.2) {
    targets.push({
      coin: queenCoin,
      bonus: 42 * preset.queenAwareness,
    });
  }

  interface CandidateShot {
    strikerX: number;
    angle: number;
    power: number;
    score: number;
  }

  const candidates: CandidateShot[] = [];
  const sampleCount = 13;

  for (const { coin, bonus } of targets) {
    for (const pocket of CFG.POCKETS) {
      const cpX = pocket.x - coin.x;
      const cpY = pocket.y - coin.y;
      const coinToPocketDist = Math.hypot(cpX, cpY);
      if (coinToPocketDist < 1) continue;

      const cpDirX = cpX / coinToPocketDist;
      const cpDirY = cpY / coinToPocketDist;

      // Ghost-ball impact point behind the target coin along pocket line
      const impactDist = CFG.STRIKER_RADIUS + CFG.COIN_RADIUS;
      const impactX = coin.x - cpDirX * impactDist;
      const impactY = coin.y - cpDirY * impactDist;

      // Impact point must be safely inside the playable surface
      if (
        impactX < CFG.PLAY_MIN + CFG.STRIKER_RADIUS ||
        impactX > CFG.PLAY_MAX - CFG.STRIKER_RADIUS ||
        impactY < CFG.PLAY_MIN + CFG.STRIKER_RADIUS ||
        impactY > CFG.PLAY_MAX - CFG.STRIKER_RADIUS
      ) {
        continue;
      }

      const coinPathBlockers = countPathObstructions(
        state,
        coin.x,
        coin.y,
        pocket.x,
        pocket.y,
        CFG.COIN_RADIUS,
        coin.id,
      );

      for (let i = 0; i < sampleCount; i++) {
        const sx =
          CFG.BASELINE_X_MIN +
          ((CFG.BASELINE_X_MAX - CFG.BASELINE_X_MIN) * i) / (sampleCount - 1);
        if (!isStrikerPositionValid(state, sx, aiTurn)) continue;

        const siX = impactX - sx;
        const siY = impactY - baselineY;
        const strikerToImpactDist = Math.hypot(siX, siY);
        if (strikerToImpactDist < 24) continue;

        const siDirX = siX / strikerToImpactDist;
        const siDirY = siY / strikerToImpactDist;

        // Cut angle cosine: 1.0 = dead straight, < 0.32 = too thin
        const cutCos = siDirX * cpDirX + siDirY * cpDirY;
        if (cutCos < 0.34) continue;

        const strikerPathBlockers = countPathObstructions(
          state,
          sx,
          baselineY,
          impactX,
          impactY,
          CFG.STRIKER_RADIUS * 0.92,
          coin.id,
        );

        // Penalize shots pointing directly backward into own baseline corner
        const isForwardPocket = aiTurn === 1 ? pocket.y > CFG.CENTER : pocket.y < CFG.CENTER;
        const forwardBonus = isForwardPocket ? 22 : -8;

        // Compute ideal power based on total distance and cut angle energy transfer
        const totalDist = strikerToImpactDist + coinToPocketDist * 1.05;
        const rawPower = Math.min(
          0.9,
          Math.max(0.28, (totalDist / 760) * (1 / Math.max(0.45, cutCos)) * 0.62),
        );

        const score =
          100 * cutCos +
          forwardBonus +
          bonus -
          coinToPocketDist * 0.14 -
          strikerToImpactDist * 0.06 -
          coinPathBlockers * 65 -
          strikerPathBlockers * 75;

        candidates.push({
          strikerX: sx,
          angle: Math.atan2(siY, siX),
          power: rawPower,
          score,
        });
      }
    }
  }

  let chosen: CandidateShot;

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    const poolSize = Math.min(preset.topChoicePool, candidates.length);
    const idx = Math.floor(drawRandom(state) * poolSize);
    chosen = candidates[idx] ?? candidates[0];
  } else {
    // Fallback: break shot or hit nearest active own coin
    const fallbackCoin = ownCoins[0] ?? queenCoin ?? state.coins.find((c) => !c.pocketed);
    const sx = findNearestValidStrikerX(state, CFG.CENTER, aiTurn);
    const tx = fallbackCoin ? fallbackCoin.x : CFG.CENTER;
    const ty = fallbackCoin ? fallbackCoin.y : CFG.CENTER;
    chosen = {
      strikerX: sx,
      angle: Math.atan2(ty - baselineY, tx - sx),
      power: 0.78,
      score: 0,
    };
  }

  // Apply deterministic seeded aim & power error according to difficulty
  const angleNoise = (drawRandom(state) - 0.5) * 2 * preset.angleErrorRad;
  const powerNoise = (drawRandom(state) - 0.5) * 2 * preset.powerError;

  return {
    turn: aiTurn,
    strikerX: findNearestValidStrikerX(state, chosen.strikerX, aiTurn),
    angle: chosen.angle + angleNoise,
    power: Math.max(
      CFG.MIN_SHOT_POWER + 0.05,
      Math.min(CFG.MAX_SHOT_POWER, chosen.power * (1 + powerNoise)),
    ),
  };
}

/**
 * Simulates a single shot to settle deterministically (used in tests and future server authority).
 */
export function simulateCarromShotToSettle(
  state: CarromState,
  shot: CarromShotInput,
  maxSteps = 4500,
): { events: CarromEvent[]; steps: number; hash: string } {
  const events: CarromEvent[] = [...applyCarromShot(state, shot)];
  let steps = 0;
  while (state.phase === 'simulating' && steps < maxSteps) {
    const stepEv = stepFixed(state, CFG.FIXED_DT);
    if (stepEv.length > 0) events.push(...stepEv);
    steps += 1;
  }
  return {
    events,
    steps,
    hash: computeCarromStateHash(state),
  };
}

/**
 * Deterministic 32-bit FNV-1a hex hash of the Carrom match state.
 */
/**
 * Passes the turn cleanly on shot timer expiry (no auto-shot).
 * If the timed-out player had an uncovered pending Queen, it returns to center.
 */
export function passCarromTurnOnTimeout(state: CarromState): CarromEvent[] {
  if (state.phase !== 'place_and_aim') return [];
  const events: CarromEvent[] = [];
  const shooter = state.turn;
  const opponent: CarromPlayerIndex = shooter === 0 ? 1 : 0;

  if (state.queenStatus === 'pending_cover' && state.queenPendingBy === shooter) {
    const queenCoin = state.coins.find((c) => c.kind === 'queen');
    if (queenCoin) {
      returnCoinToCenter(state, queenCoin);
    }
    state.queenStatus = 'returned';
    state.queenPendingBy = null;
    events.push({ type: 'queen_returned' });
  }

  state.turn = opponent;
  state.lastFoulBn = null;
  prepareTurnPhase(state);
  return events;
}

export function computeCarromStateHash(state: CarromState): string {
  const parts = [
    state.phase,
    state.boardNumber,
    state.turn,
    state.scores[0],
    state.scores[1],
    state.boardScores[0],
    state.boardScores[1],
    state.boardsWon[0],
    state.boardsWon[1],
    state.queenStatus,
    state.queenPendingBy ?? -1,
    state.queenCoveredBy ?? -1,
    Math.round(state.striker.x * 100),
    Math.round(state.striker.y * 100),
    ...state.coins.flatMap((c) => [
      c.id,
      c.pocketed ? 1 : 0,
      Math.round(c.x * 100),
      Math.round(c.y * 100),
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
 * Replays a sequence of shots from a clean match config and returns the final state.
 */
export function replayCarromMatch(
  config: CarromMatchConfig,
  shots: readonly CarromShotInput[],
  maxStepsPerShot = 4500,
): CarromState {
  const state = createCarromMatch(config, false);
  for (const shot of shots) {
    if (state.phase === 'match_end') break;
    if (state.phase === 'board_end') {
      startNextBoard(state);
    }
    if (state.phase !== 'place_and_aim' && state.phase !== 'ai_thinking') break;
    simulateCarromShotToSettle(state, shot, maxStepsPerShot);
  }
  return state;
}
