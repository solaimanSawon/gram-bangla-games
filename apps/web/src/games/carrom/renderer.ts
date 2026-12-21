import {
  CARROM_CONFIG as CFG,
  getBaselineY,
  type CarromCoin,
  type CarromState,
} from '@gram-bangla/shared/carrom';

interface SparkParticle {
  ring?: false;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface RingParticle {
  ring: true;
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
}

type CarromParticle = SparkParticle | RingParticle;

export interface CarromVisualEffects {
  particles: CarromParticle[];
  clock: number;
}

export interface CarromAimGuide {
  angle: number;
  power: number;
  dragDist: number;
}

export function createCarromEffects(): CarromVisualEffects {
  return {
    particles: [],
    clock: 0,
  };
}

export function spawnCarromParticles(
  fx: CarromVisualEffects,
  x: number,
  y: number,
  color: string,
  count = 10,
): void {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 45 + Math.random() * 165;
    fx.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.25 + Math.random() * 0.22,
      maxLife: 0.47,
      size: 2.2 + Math.random() * 2.8,
      color,
    });
  }
  fx.particles.push({
    ring: true,
    x,
    y,
    r: 8,
    maxR: 34,
    life: 0.28,
    maxLife: 0.28,
    color,
  });
}

export function updateCarromEffects(fx: CarromVisualEffects, dt: number): void {
  fx.clock += dt;
  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      fx.particles.splice(i, 1);
      continue;
    }
    if (p.ring) {
      const t = 1 - p.life / p.maxLife;
      p.r = 8 + (p.maxR - 8) * t;
    } else {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-4.5 * dt);
      p.vy *= Math.exp(-4.5 * dt);
    }
  }
}

/**
 * Pre-renders the traditional wooden Carrom board (frame, birch playing surface,
 * ornate center rose, 4 corner pockets, 4 baselines, and diagonal foul arrows).
 */
export function buildCarromBoardTexture(): HTMLCanvasElement {
  const S = CFG.BOARD_SIZE;
  const F = CFG.FRAME_WIDTH;
  const cx = CFG.CENTER;
  const cy = CFG.CENTER;

  const offscreen = document.createElement('canvas');
  offscreen.width = S;
  offscreen.height = S;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return offscreen;

  // 1. Rosewood / Teak outer wooden frame
  const frameGrad = ctx.createLinearGradient(0, 0, S, S);
  frameGrad.addColorStop(0, '#5a2d1b');
  frameGrad.addColorStop(0.5, '#3f1e11');
  frameGrad.addColorStop(1, '#2b130a');
  ctx.fillStyle = frameGrad;
  ctx.fillRect(0, 0, S, S);

  // Subtle wood grain lines on frame
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 224, 178, 0.05)';
  ctx.lineWidth = 2;
  for (let i = 6; i < S; i += 14) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(S, i + 6);
    ctx.stroke();
  }
  ctx.restore();

  // Inner brass bezel around playing surface
  ctx.strokeStyle = '#c89b54';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(F - 4, F - 4, CFG.PLAY_SIZE + 8, CFG.PLAY_SIZE + 8);

  // 2. Smooth powdered birch-ply playing surface
  const playGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, CFG.PLAY_SIZE * 0.72);
  playGrad.addColorStop(0, '#f7e9ca');
  playGrad.addColorStop(0.65, '#edd9ae');
  playGrad.addColorStop(1, '#dec38d');
  ctx.fillStyle = playGrad;
  ctx.fillRect(F, F, CFG.PLAY_SIZE, CFG.PLAY_SIZE);

  // Inner recessed wall shadow
  ctx.save();
  ctx.strokeStyle = 'rgba(43, 19, 10, 0.35)';
  ctx.lineWidth = 5;
  ctx.strokeRect(F + 2.5, F + 2.5, CFG.PLAY_SIZE - 5, CFG.PLAY_SIZE - 5);
  ctx.restore();

  // 3. Traditional ornate center circle & 8-point star mandala
  ctx.save();
  ctx.translate(cx, cy);

  // Outer center ring
  ctx.strokeStyle = '#3c2415';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, CFG.CENTER_OUTER_RADIUS, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#b43b30';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, CFG.CENTER_OUTER_RADIUS - 5, 0, Math.PI * 2);
  ctx.stroke();

  // 8-point traditional decorative star petals
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, -CFG.CENTER_INNER_RADIUS - 3);
    ctx.lineTo(9, -CFG.CENTER_OUTER_RADIUS * 0.56);
    ctx.lineTo(0, -CFG.CENTER_OUTER_RADIUS + 8);
    ctx.lineTo(-9, -CFG.CENTER_OUTER_RADIUS * 0.56);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(180, 59, 48, 0.22)' : 'rgba(60, 36, 21, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 36, 21, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Inner red queen circle
  ctx.fillStyle = 'rgba(185, 36, 56, 0.2)';
  ctx.beginPath();
  ctx.arc(0, 0, CFG.CENTER_INNER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a62234';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 4. All four baselines (double lines + terracotta end circles)
  const drawHorizontalBaseline = (y: number, activeStyle: boolean) => {
    const x1 = CFG.BASELINE_X_MIN;
    const x2 = CFG.BASELINE_X_MAX;
    const h = CFG.BASELINE_HALF_BAND;

    ctx.save();
    ctx.strokeStyle = activeStyle ? '#3e2315' : 'rgba(62, 35, 21, 0.45)';
    ctx.lineWidth = activeStyle ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y - h);
    ctx.lineTo(x2, y - h);
    ctx.moveTo(x1, y + h);
    ctx.lineTo(x2, y + h);
    ctx.stroke();

    for (const ex of [x1, x2]) {
      ctx.beginPath();
      ctx.arc(ex, y, CFG.BASELINE_END_CIRCLE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = activeStyle ? '#c0392b' : 'rgba(192, 57, 43, 0.48)';
      ctx.fill();
      ctx.strokeStyle = '#3e2315';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#f5e2ba';
      ctx.fill();
    }
    ctx.restore();
  };

  const drawVerticalBaseline = (x: number) => {
    const y1 = CFG.BASELINE_X_MIN;
    const y2 = CFG.BASELINE_X_MAX;
    const h = CFG.BASELINE_HALF_BAND;
    ctx.save();
    ctx.strokeStyle = 'rgba(62, 35, 21, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - h, y1);
    ctx.lineTo(x - h, y2);
    ctx.moveTo(x + h, y1);
    ctx.lineTo(x + h, y2);
    ctx.stroke();

    for (const ey of [y1, y2]) {
      ctx.beginPath();
      ctx.arc(x, ey, CFG.BASELINE_END_CIRCLE_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(192, 57, 43, 0.36)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(62, 35, 21, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  };

  // Player 0 (bottom) & Player 1 (top) active baselines + side decorative baselines
  drawHorizontalBaseline(CFG.BASELINE_Y[0], true);
  drawHorizontalBaseline(CFG.BASELINE_Y[1], true);
  drawVerticalBaseline(CFG.PLAY_MIN + CFG.BASELINE_OFFSET_FROM_WALL);
  drawVerticalBaseline(CFG.PLAY_MAX - CFG.BASELINE_OFFSET_FROM_WALL);

  // Subtle center divider line indicating the opposite half rule
  ctx.save();
  ctx.strokeStyle = 'rgba(62, 35, 21, 0.14)';
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(CFG.PLAY_MIN + 18, cy);
  ctx.lineTo(cx - CFG.CENTER_OUTER_RADIUS - 8, cy);
  ctx.moveTo(cx + CFG.CENTER_OUTER_RADIUS + 8, cy);
  ctx.lineTo(CFG.PLAY_MAX - 18, cy);
  ctx.stroke();
  ctx.restore();

  // 5. Four diagonal foul arrows pointing toward the corner pockets
  for (const pocket of CFG.POCKETS) {
    const dirX = Math.sign(cx - pocket.x);
    const dirY = Math.sign(cy - pocket.y);
    const startX = pocket.x + dirX * 42;
    const startY = pocket.y + dirY * 42;
    const endX = cx - dirX * 116;
    const endY = cy - dirY * 116;

    ctx.save();
    ctx.strokeStyle = 'rgba(62, 35, 21, 0.52)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Small arrowhead pointing toward pocket
    const ang = Math.atan2(pocket.y - endY, pocket.x - endX);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX - Math.cos(ang - 0.45) * 11, startY - Math.sin(ang - 0.45) * 11);
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX - Math.cos(ang + 0.45) * 11, startY - Math.sin(ang + 0.45) * 11);
    ctx.stroke();

    // Decorative curved arc near the inner end
    ctx.beginPath();
    ctx.arc(endX, endY, 16, ang - 0.9, ang + 0.9);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Four deep recessed corner pockets
  for (const p of CFG.POCKETS) {
    ctx.save();
    // Pocket rim
    ctx.beginPath();
    ctx.arc(p.x, p.y, CFG.POCKET_VISUAL_RADIUS + 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#5c331c';
    ctx.fill();

    // Deep dark well
    const pGrad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, CFG.POCKET_VISUAL_RADIUS);
    pGrad.addColorStop(0, '#070504');
    pGrad.addColorStop(0.75, '#19110c');
    pGrad.addColorStop(1, '#2f1e14');
    ctx.beginPath();
    ctx.arc(p.x, p.y, CFG.POCKET_VISUAL_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = pGrad;
    ctx.fill();

    // Subtle net ring
    ctx.strokeStyle = 'rgba(200, 155, 84, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, CFG.POCKET_VISUAL_RADIUS - 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Corner brass rivets on wooden frame
  const rivets = [
    [20, 20],
    [S - 20, 20],
    [20, S - 20],
    [S - 20, S - 20],
  ];
  for (const [rx, ry] of rivets) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#d4a659';
    ctx.fill();
    ctx.strokeStyle = '#6c4916';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  return offscreen;
}

function drawCoin(ctx: CanvasRenderingContext2D, coin: CarromCoin): void {
  const { x, y, radius: r, kind } = coin;
  ctx.save();

  // Contact shadow
  ctx.beginPath();
  ctx.arc(x + 2, y + 3, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(28, 15, 7, 0.3)';
  ctx.fill();

  const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  if (kind === 'white') {
    grad.addColorStop(0, '#fffdf7');
    grad.addColorStop(0.7, '#f2e6c9');
    grad.addColorStop(1, '#d3be94');
  } else if (kind === 'black') {
    grad.addColorStop(0, '#4b515c');
    grad.addColorStop(0.65, '#252930');
    grad.addColorStop(1, '#111317');
  } else {
    // Red Queen
    grad.addColorStop(0, '#fb7185');
    grad.addColorStop(0.55, '#d11a47');
    grad.addColorStop(1, '#881337');
  }

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Outer bevel ring
  ctx.lineWidth = 1.6;
  ctx.strokeStyle =
    kind === 'white' ? '#a68c5e' : kind === 'black' ? '#090b0e' : '#650d26';
  ctx.stroke();

  // Traditional turned-wood concentric grooves
  ctx.beginPath();
  ctx.arc(x, y, r * 0.68, 0, Math.PI * 2);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle =
    kind === 'white'
      ? 'rgba(145, 114, 65, 0.45)'
      : kind === 'black'
        ? 'rgba(226, 232, 240, 0.28)'
        : 'rgba(254, 240, 138, 0.6)';
  ctx.stroke();

  if (kind === 'queen') {
    // Subtle gold 6-point star on the Queen
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = (i * Math.PI) / 5 - Math.PI / 2;
      const rr = i % 2 === 0 ? r * 0.42 : r * 0.18;
      const px = x + Math.cos(ang) * rr;
      const py = y + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStriker(
  ctx: CanvasRenderingContext2D,
  state: CarromState,
  clock: number,
  isAiming: boolean,
): void {
  const s = state.striker;
  if (s.pocketed) return;
  const r = s.radius;

  ctx.save();

  // Soft pulse highlight during placement/aiming
  if (state.phase === 'place_and_aim' && !isAiming) {
    const pulse = 0.5 + 0.5 * Math.sin(clock * 5.2);
    ctx.beginPath();
    ctx.arc(s.x, s.y, r + 4 + pulse * 4, 0, Math.PI * 2);
    ctx.strokeStyle =
      state.turn === 0
        ? `rgba(22, 101, 52, ${0.35 + pulse * 0.4})`
        : `rgba(180, 83, 9, ${0.35 + pulse * 0.4})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  // Contact shadow
  ctx.beginPath();
  ctx.arc(s.x + 2.5, s.y + 3.5, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 10, 4, 0.34)';
  ctx.fill();

  // Pearl-acrylic striker body
  const grad = ctx.createRadialGradient(s.x - r * 0.32, s.y - r * 0.32, r * 0.1, s.x, s.y, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.65, '#eef2ff');
  grad.addColorStop(1, '#cbd5e1');

  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = state.turn === 0 ? '#14532d' : '#7c2d12';
  ctx.stroke();

  // Decorative sunburst ring inside striker
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.68, 0, Math.PI * 2);
  ctx.strokeStyle = state.turn === 0 ? '#15803d' : '#c2410c';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = state.turn === 0 ? '#15803d' : '#c2410c';
  ctx.fill();

  ctx.restore();
}

function drawAimGuide(
  ctx: CanvasRenderingContext2D,
  state: CarromState,
  aim: CarromAimGuide,
): void {
  const s = state.striker;
  const dirX = Math.cos(aim.angle);
  const dirY = Math.sin(aim.angle);

  // Raycast to find first coin or wall impact along striker path
  let bestT = 460;
  let hitCoin: CarromCoin | null = null;

  // Wall distance
  if (dirX < -1e-4) {
    bestT = Math.min(bestT, (CFG.PLAY_MIN + s.radius - s.x) / dirX);
  } else if (dirX > 1e-4) {
    bestT = Math.min(bestT, (CFG.PLAY_MAX - s.radius - s.x) / dirX);
  }
  if (dirY < -1e-4) {
    bestT = Math.min(bestT, (CFG.PLAY_MIN + s.radius - s.y) / dirY);
  } else if (dirY > 1e-4) {
    bestT = Math.min(bestT, (CFG.PLAY_MAX - s.radius - s.y) / dirY);
  }

  for (const c of state.coins) {
    if (c.pocketed) continue;
    const ocX = c.x - s.x;
    const ocY = c.y - s.y;
    const proj = ocX * dirX + ocY * dirY;
    if (proj <= 0) continue;
    const perpSq = ocX * ocX + ocY * ocY - proj * proj;
    const sumR = s.radius + c.radius;
    if (perpSq < sumR * sumR) {
      const t = proj - Math.sqrt(sumR * sumR - perpSq);
      if (t > 0 && t < bestT) {
        bestT = t;
        hitCoin = c;
      }
    }
  }

  const endX = s.x + dirX * bestT;
  const endY = s.y + dirY * bestT;

  // Color shifts smoothly green -> amber -> red with power
  const hue = Math.round(135 - aim.power * 130);
  const powerColor = `hsl(${hue}, 82%, 44%)`;

  ctx.save();

  // Power ring around striker
  const ringR = s.radius + 10 + aim.power * 34;
  ctx.beginPath();
  ctx.arc(s.x, s.y, ringR, 0, Math.PI * 2);
  ctx.fillStyle = `hsla(${hue}, 85%, 52%, 0.12)`;
  ctx.fill();
  ctx.strokeStyle = powerColor;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Pull-back sling handle line
  const pullX = s.x - dirX * aim.dragDist;
  const pullY = s.y - dirY * aim.dragDist;
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(pullX, pullY);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(pullX, pullY, 7, 0, Math.PI * 2);
  ctx.fillStyle = powerColor;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Forward dotted trajectory line
  ctx.beginPath();
  ctx.setLineDash([7, 6]);
  ctx.moveTo(s.x + dirX * (s.radius + 4), s.y + dirY * (s.radius + 4));
  ctx.lineTo(endX, endY);
  ctx.strokeStyle = powerColor;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.setLineDash([]);

  // Ghost striker circle at impact point
  ctx.beginPath();
  ctx.arc(endX, endY, s.radius * 0.85, 0, Math.PI * 2);
  ctx.strokeStyle = `hsla(${hue}, 85%, 44%, 0.65)`;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Short target-coin deflection preview arrow
  if (hitCoin) {
    const nx = hitCoin.x - endX;
    const ny = hitCoin.y - endY;
    const len = Math.hypot(nx, ny) || 1;
    const tx = hitCoin.x + (nx / len) * 62;
    const ty = hitCoin.y + (ny / len) * 62;
    ctx.beginPath();
    ctx.moveTo(hitCoin.x, hitCoin.y);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = 'rgba(22, 101, 52, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, fx: CarromVisualEffects): void {
  for (const p of fx.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (p.ring) {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3 * alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function syncCarromCanvasDpr(canvas: HTMLCanvasElement): { scaleX: number; scaleY: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const rect = canvas.getBoundingClientRect();
  const displayW = Math.max(1, Math.round(rect.width * dpr));
  const displayH = Math.max(1, Math.round(rect.height * dpr));

  if (canvas.width !== displayW || canvas.height !== displayH) {
    canvas.width = displayW;
    canvas.height = displayH;
  }

  return {
    scaleX: displayW / CFG.BOARD_SIZE,
    scaleY: displayH / CFG.BOARD_SIZE,
  };
}

export function renderCarromFrame(
  canvas: HTMLCanvasElement,
  boardTexture: HTMLCanvasElement,
  state: CarromState,
  fx: CarromVisualEffects,
  aimGuide: CarromAimGuide | null,
  rotated = false,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { scaleX, scaleY } = syncCarromCanvasDpr(canvas);

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  // Rotate 180° for Player 2 so their top baseline appears cleanly at the bottom of their screen
  if (rotated) {
    ctx.translate(CFG.BOARD_SIZE, CFG.BOARD_SIZE);
    ctx.rotate(Math.PI);
  }

  // Static board texture
  ctx.drawImage(boardTexture, 0, 0);

  // Active player baseline highlight band
  if (state.phase === 'place_and_aim' || state.phase === 'ai_thinking') {
    const by = getBaselineY(state.turn);
    ctx.save();
    ctx.fillStyle =
      state.turn === 0 ? 'rgba(22, 163, 74, 0.14)' : 'rgba(234, 88, 12, 0.14)';
    ctx.beginPath();
    ctx.roundRect(
      CFG.BASELINE_X_MIN - 12,
      by - CFG.BASELINE_HALF_BAND,
      CFG.BASELINE_X_MAX - CFG.BASELINE_X_MIN + 24,
      CFG.BASELINE_HALF_BAND * 2,
      12,
    );
    ctx.fill();
    ctx.restore();
  }

  // Draw all active coins
  for (const coin of state.coins) {
    if (!coin.pocketed) {
      drawCoin(ctx, coin);
    }
  }

  // Draw aim guide before striker so striker stays crisp on top
  if (aimGuide && state.phase === 'place_and_aim') {
    drawAimGuide(ctx, state, aimGuide);
  } else if (state.phase === 'ai_thinking' && state.aiPlan) {
    // Show subtle AI aiming indicator
    drawAimGuide(ctx, state, {
      angle: state.aiPlan.angle,
      power: state.aiPlan.power,
      dragDist: state.aiPlan.power * CFG.MAX_DRAG_DIST * 0.7,
    });
  }

  // Draw striker
  drawStriker(ctx, state, fx.clock, Boolean(aimGuide));

  // Visual pocket/hit particles
  drawParticles(ctx, fx);

  ctx.restore();
}
