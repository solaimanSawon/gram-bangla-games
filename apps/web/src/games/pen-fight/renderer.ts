import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  PEN_FIGHT_CONFIG as CFG,
  getGrabWorldPoint,
  getRailRects,
  isInLipZone,
  type MatchState,
  type PenState,
} from './physics';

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

type VisualParticle = SparkParticle | RingParticle;

export interface AimPreview {
  grabX: number;
  grabY: number;
  dirX: number;
  dirY: number;
  dragDist: number;
  pen: PenState;
}

export interface PenFightVisualEffects {
  particles: VisualParticle[];
  shake: number;
  clock: number;
}

export function createVisualEffects(): PenFightVisualEffects {
  return {
    particles: [],
    shake: 0,
    clock: 0,
  };
}

export function spawnVisualParticles(
  fx: PenFightVisualEffects,
  x: number,
  y: number,
  intensity: number,
  color = '#fef08a',
  countOverride?: number,
): void {
  const count = countOverride ?? Math.min(12, Math.max(4, Math.floor(intensity * 10)));
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 50 + Math.random() * 190 * Math.min(1.4, intensity);
    fx.particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 0.24 + Math.random() * 0.22,
      maxLife: 0.46,
      size: 2 + Math.random() * 3,
      color,
    });
  }
  fx.particles.push({
    ring: true,
    x,
    y,
    r: 6,
    maxR: 20 + intensity * 24,
    life: 0.22,
    maxLife: 0.22,
    color,
  });
}

export function updateVisualEffects(fx: PenFightVisualEffects, dt: number): void {
  fx.clock += dt;
  fx.shake *= Math.pow(0.015, dt);
  if (fx.shake < 0.05) fx.shake = 0;

  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      fx.particles.splice(i, 1);
      continue;
    }
    if (p.ring) {
      p.r += (p.maxR - p.r) * dt * 12;
    } else {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    }
  }
}

function roundRectPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

export function buildDeskTexture(): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = CFG.LOGICAL_W;
  off.height = CFG.LOGICAL_H;
  const g = off.getContext('2d');
  if (!g) return off;

  const bgGrad = g.createRadialGradient(
    CFG.LOGICAL_W / 2,
    CFG.LOGICAL_H / 2,
    160,
    CFG.LOGICAL_W / 2,
    CFG.LOGICAL_H / 2,
    650,
  );
  bgGrad.addColorStop(0, '#3a2e23');
  bgGrad.addColorStop(1, '#17110d');
  g.fillStyle = bgGrad;
  g.fillRect(0, 0, off.width, off.height);

  const d = CFG.DESK;

  // Desk drop shadow
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.68)';
  g.shadowBlur = 32;
  g.shadowOffsetY = 14;
  g.fillStyle = '#5c3b1e';
  roundRectPath(g, d.x - 4, d.y + 8, d.w + 8, d.h + 4, d.radius + 2);
  g.fill();
  g.restore();

  // Beveled wooden rim
  const rimGrad = g.createLinearGradient(0, d.y, 0, d.y + d.h + 12);
  rimGrad.addColorStop(0, '#a67445');
  rimGrad.addColorStop(0.5, '#7a5029');
  rimGrad.addColorStop(1, '#4f3217');
  g.fillStyle = rimGrad;
  roundRectPath(g, d.x - 4, d.y - 4, d.w + 8, d.h + 14, d.radius + 2);
  g.fill();

  // Laminated desk surface
  g.save();
  roundRectPath(g, d.x, d.y, d.w, d.h, d.radius);
  g.clip();

  const woodGrad = g.createLinearGradient(d.x, d.y, d.x + d.w, d.y + d.h);
  woodGrad.addColorStop(0, '#d8b482');
  woodGrad.addColorStop(0.48, '#cca26c');
  woodGrad.addColorStop(1, '#b88952');
  g.fillStyle = woodGrad;
  g.fillRect(d.x, d.y, d.w, d.h);

  // Subtle wood grain lines
  g.strokeStyle = 'rgba(110, 68, 28, 0.11)';
  for (let y = d.y; y < d.y + d.h; y += 5) {
    g.lineWidth = 0.8 + ((y * 17) % 10) * 0.15;
    g.beginPath();
    const wave = Math.sin(y * 0.09) * 3;
    g.moveTo(d.x, y);
    g.bezierCurveTo(
      d.x + d.w * 0.33,
      y + wave,
      d.x + d.w * 0.66,
      y - wave,
      d.x + d.w,
      y + Math.cos(y * 0.07) * 1.5,
    );
    g.stroke();
  }

  // Rubberized warning lip perimeter
  g.strokeStyle = 'rgba(180, 83, 9, 0.22)';
  g.lineWidth = d.lipZone * 2;
  roundRectPath(g, d.x, d.y, d.w, d.h, d.radius);
  g.stroke();

  g.strokeStyle = 'rgba(120, 53, 15, 0.36)';
  g.setLineDash([10, 8]);
  g.lineWidth = 1.6;
  roundRectPath(g, d.x + d.lipZone, d.y + d.lipZone, d.w - d.lipZone * 2, d.h - d.lipZone * 2, 10);
  g.stroke();
  g.setLineDash([]);

  // Nostalgic compass arc & center divider
  g.strokeStyle = 'rgba(55, 42, 30, 0.08)';
  g.lineWidth = 1.1;
  g.beginPath();
  g.arc(d.x + d.w * 0.26, d.y + d.h * 0.72, 88, -1.1, 0.55);
  g.stroke();

  g.strokeStyle = 'rgba(88, 52, 22, 0.19)';
  g.setLineDash([8, 8]);
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(d.x + d.w / 2, d.y + 34);
  g.lineTo(d.x + d.w / 2, d.y + d.h - 34);
  g.stroke();
  g.setLineDash([]);

  // Overhead classroom window sheen
  const sheen = g.createRadialGradient(
    d.x + d.w * 0.32,
    d.y + d.h * 0.25,
    20,
    d.x + d.w * 0.35,
    d.y + d.h * 0.35,
    d.w * 0.75,
  );
  sheen.addColorStop(0, 'rgba(255, 248, 225, 0.22)');
  sheen.addColorStop(1, 'rgba(255, 248, 225, 0)');
  g.fillStyle = sheen;
  g.fillRect(d.x, d.y, d.w, d.h);

  g.restore();
  return off;
}

function drawRails(ctx: CanvasRenderingContext2D, state: MatchState): void {
  const rails = getRailRects(state.arena);
  if (!rails.length) return;
  for (const r of rails) {
    ctx.save();
    ctx.fillStyle = 'rgba(25, 14, 6, 0.38)';
    roundRectPath(ctx, r.x + 2, r.y + 4, r.w, r.h, 4);
    ctx.fill();

    const grad = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    grad.addColorStop(0, '#f3d28c');
    grad.addColorStop(1, '#c89b4b');
    ctx.fillStyle = grad;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 4);
    ctx.fill();
    ctx.strokeStyle = '#7c5321';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(70, 42, 16, 0.55)';
    ctx.lineWidth = 1;
    for (let tx = r.x + 16; tx < r.x + r.w - 10; tx += 16) {
      const tickH = tx % 64 === 0 ? 7 : 4;
      ctx.beginPath();
      ctx.moveTo(tx, r.y + r.h - tickH);
      ctx.lineTo(tx, r.y + r.h);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawEraser(ctx: CanvasRenderingContext2D, state: MatchState): void {
  if (!state.eraserEnabled) return;
  const cx = CFG.DESK.x + CFG.DESK.w / 2;
  const cy = CFG.DESK.y + CFG.DESK.h / 2;
  const w = CFG.ERASER.w;
  const h = CFG.ERASER.h;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(35, 20, 8, 0.32)';
  roundRectPath(ctx, -w / 2 + 4, -h / 2 + 6, w, h, 5);
  ctx.fill();

  ctx.fillStyle = '#f1f5f9';
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 5);
  ctx.fill();

  ctx.save();
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 5);
  ctx.clip();
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(w / 2 - w * 0.36, -h / 2, w * 0.38, h);
  ctx.restore();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 1.5;
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 5);
  ctx.stroke();
  ctx.restore();
}

function drawPen(
  ctx: CanvasRenderingContext2D,
  pen: PenState,
  isActiveTurn: boolean,
  phase: MatchState['phase'],
  clock: number,
): void {
  if (pen.out) return;
  const halfL = pen.L / 2;
  const halfW = pen.W / 2;
  const isP1 = pen.owner === 0;
  const primary = isP1 ? '#2563eb' : '#dc2626';
  const dark = isP1 ? '#1e3a8a' : '#7f1d1d';
  const light = isP1 ? '#60a5fa' : '#f87171';
  const wobble =
    pen.wobbleTimer > 0 ? Math.sin(clock * 46) * 0.08 * (pen.wobbleTimer / 0.55) : 0;

  ctx.save();
  ctx.globalAlpha = pen.fallAlpha;
  ctx.translate(pen.x, pen.y);
  ctx.rotate(pen.theta + pen.fallTilt + wobble);
  ctx.scale(pen.fallScale, pen.fallScale);

  // Warning glow in lip zone or active turn pulse
  if (!pen.falling && isInLipZone(pen)) {
    const warn = 0.32 + 0.25 * Math.sin(clock * 8);
    ctx.save();
    ctx.strokeStyle =
      pen.edgeSavesLeft > 0 ? `rgba(16, 185, 129, ${warn})` : `rgba(239, 68, 68, ${warn})`;
    ctx.lineWidth = 5;
    roundRectPath(ctx, -halfL - 6, -halfW - 6, pen.L + 12, pen.W + 12, halfW + 6);
    ctx.stroke();
    ctx.restore();
  } else if (isActiveTurn && !pen.falling && phase === 'aim') {
    const pulse = 0.32 + 0.2 * Math.sin(clock * 5.2);
    ctx.save();
    ctx.strokeStyle = isP1 ? `rgba(59, 130, 246, ${pulse})` : `rgba(239, 68, 68, ${pulse})`;
    ctx.lineWidth = 5.5;
    roundRectPath(ctx, -halfL - 5, -halfW - 5, pen.L + 10, pen.W + 10, halfW + 5);
    ctx.stroke();
    ctx.restore();
  }

  // Soft shadow on desk
  if (!pen.falling) {
    ctx.save();
    ctx.translate(4, 6);
    ctx.fillStyle = 'rgba(38, 22, 8, 0.34)';
    roundRectPath(ctx, -halfL, -halfW, pen.L, pen.W, halfW);
    ctx.fill();
    ctx.restore();
  }

  // Cap
  const capGrad = ctx.createLinearGradient(0, -halfW, 0, halfW);
  capGrad.addColorStop(0, light);
  capGrad.addColorStop(0.35, primary);
  capGrad.addColorStop(1, dark);
  ctx.fillStyle = capGrad;
  roundRectPath(ctx, -halfL, -halfW, 35, pen.W, 5.5);
  ctx.fill();

  // Barrel
  const barrelGrad = ctx.createLinearGradient(0, -halfW, 0, halfW);
  barrelGrad.addColorStop(0, '#f8fafc');
  barrelGrad.addColorStop(0.28, '#e2e8f0');
  barrelGrad.addColorStop(0.7, '#cbd5e1');
  barrelGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = barrelGrad;
  ctx.fillRect(-halfL + 30, -halfW + 1, pen.L - 60, pen.W - 2);

  // Center stripe
  ctx.fillStyle = primary;
  ctx.fillRect(-halfL + 34, -3, pen.L - 68, 6);

  // Textured grip
  const gripStart = halfL - 44;
  ctx.fillStyle = isP1 ? '#1e40af' : '#991b1b';
  ctx.fillRect(gripStart, -halfW + 0.5, 24, pen.W - 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  for (let gx = gripStart + 4; gx < gripStart + 22; gx += 4) {
    ctx.beginPath();
    ctx.moveTo(gx, -halfW + 2);
    ctx.lineTo(gx, halfW - 2);
    ctx.stroke();
  }

  // Tapered metallic nib & tip
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(halfL - 20, -halfW + 1);
  ctx.lineTo(halfL - 2, -2.4);
  ctx.lineTo(halfL - 2, 2.4);
  ctx.lineTo(halfL - 20, halfW - 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(halfL - 2, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // Pocket clip
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-halfL + 7, -halfW - 2.3, 28, 3);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-halfL + 7, -halfW - 2.3, 28, 1.2);

  // Specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.fillRect(-halfL + 4, -halfW + 2.5, pen.L - 28, 2.4);

  ctx.restore();
}

function drawAimIndicator(ctx: CanvasRenderingContext2D, preview: AimPreview): void {
  const { grabX, grabY, dirX, dirY, dragDist, pen } = preview;
  const power = Math.min(1, dragDist / CFG.MAX_DRAG_DIST);
  const hue = Math.round((1 - power) * 120);
  const color = `hsl(${hue}, 92%, 52%)`;
  const arrowLen = 28 + dragDist * 1.1;
  const tipX = grabX + dirX * arrowLen;
  const tipY = grabY + dirY * arrowLen;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(grabX, grabY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.setLineDash([]);

  const headLen = 13;
  const ang = Math.atan2(dirY, dirX);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(tipX + Math.cos(ang) * 4, tipY + Math.sin(ang) * 4);
  ctx.lineTo(tipX - Math.cos(ang - 0.5) * headLen, tipY - Math.sin(ang - 0.5) * headLen);
  ctx.lineTo(tipX - Math.cos(ang + 0.5) * headLen, tipY - Math.sin(ang + 0.5) * headLen);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(grabX, grabY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bangla power percentage badge
  const label = `${toBanglaDigits(Math.round(power * 100))}%`;
  ctx.fillStyle = 'rgba(20, 15, 10, 0.88)';
  roundRectPath(ctx, grabX - 24, grabY - 35, 48, 21, 6);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = '700 12px "Hind Siliguri", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, grabX, grabY - 24.5);

  // Off-center spin preview arc
  const rx = grabX - pen.x;
  const ry = grabY - pen.y;
  const lever = Math.hypot(rx, ry);
  const torqueSign = Math.sign(rx * dirY - ry * dirX);
  if (lever > 16 && torqueSign !== 0) {
    ctx.strokeStyle = `hsla(${hue}, 95%, 65%, 0.78)`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    const startA = Math.atan2(ry, rx);
    ctx.arc(
      pen.x,
      pen.y,
      Math.min(32, lever * 0.56),
      startA,
      startA + torqueSign * 1.15,
      torqueSign < 0,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, fx: PenFightVisualEffects): void {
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

/**
 * Keeps the backing canvas buffer crisp on HiDPI / Retina mobile screens while
 * maintaining the logical 1040×600 coordinate space.
 */
export function syncCanvasDpr(canvas: HTMLCanvasElement): { scaleX: number; scaleY: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const rect = canvas.getBoundingClientRect();
  const displayW = Math.max(1, Math.round(rect.width * dpr));
  const displayH = Math.max(1, Math.round(rect.height * dpr));

  if (canvas.width !== displayW || canvas.height !== displayH) {
    canvas.width = displayW;
    canvas.height = displayH;
  }

  return {
    scaleX: displayW / CFG.LOGICAL_W,
    scaleY: displayH / CFG.LOGICAL_H,
  };
}

export function renderPenFightFrame(
  canvas: HTMLCanvasElement,
  deskTexture: HTMLCanvasElement,
  state: MatchState,
  fx: PenFightVisualEffects,
  dragPreview: AimPreview | null,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { scaleX, scaleY } = syncCanvasDpr(canvas);

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  if (fx.shake > 0.25) {
    ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  }

  ctx.drawImage(deskTexture, 0, 0);
  drawRails(ctx, state);
  drawEraser(ctx, state);

  state.pens.forEach((pen, idx) => {
    drawPen(ctx, pen, idx === state.turn, state.phase, fx.clock);
  });

  if (dragPreview && state.phase === 'aim') {
    drawAimIndicator(ctx, dragPreview);
  } else if (state.phase === 'ai_thinking' && state.aiPlan) {
    const aiPen = state.pens[1];
    const grab = getGrabWorldPoint(aiPen, state.aiPlan.grabLocalOffset);
    drawAimIndicator(ctx, {
      grabX: grab.x,
      grabY: grab.y,
      dirX: Math.cos(state.aiPlan.angle),
      dirY: Math.sin(state.aiPlan.angle),
      dragDist: state.aiPlan.power * CFG.MAX_DRAG_DIST,
      pen: aiPen,
    });
  }

  drawParticles(ctx, fx);
  ctx.restore();
}
