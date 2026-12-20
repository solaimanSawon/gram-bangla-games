import Phaser from 'phaser';
import { SEVEN_STONES_CONFIG as CFG } from './constants';
import { toBanglaDigits } from './formatBn';
import { SevenStonesStateMachine } from './stateMachine';
import type { GameHudSnapshot, JoystickVector } from './types';

interface BotBallEntry {
  sprite: Phaser.Physics.Arcade.Image;
  elapsedMs: number;
}

interface ScatteredStoneEntry {
  index: number;
  sprite: Phaser.Physics.Arcade.Image;
  collected: boolean;
}

type HudListener = (snapshot: GameHudSnapshot) => void;

export class SevenStonesScene extends Phaser.Scene {
  private readonly stateMachine = new SevenStonesStateMachine();
  private hudListener: HudListener;

  // Dynamic graphics & visual layers
  private centerRingGraphics!: Phaser.GameObjects.Graphics;
  private stoneMarkersGraphics!: Phaser.GameObjects.Graphics;
  private stackGraphics!: Phaser.GameObjects.Graphics;
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private botTelegraphGraphics!: Phaser.GameObjects.Graphics;
  private centerHintText!: Phaser.GameObjects.Text;
  private aimPowerText!: Phaser.GameObjects.Text;

  // Core entities
  private player!: Phaser.Physics.Arcade.Image;
  private playerShadow!: Phaser.GameObjects.Ellipse;
  private carriedStoneVisual!: Phaser.GameObjects.Image;
  private playerBall!: Phaser.Physics.Arcade.Image;
  private bot!: Phaser.GameObjects.Image;
  private botShadow!: Phaser.GameObjects.Ellipse;
  private botWarningRing!: Phaser.GameObjects.Arc;

  // Physics groups & collections
  private scatteredStonesGroup!: Phaser.Physics.Arcade.Group;
  private scatteredStones: ScatteredStoneEntry[] = [];
  private botBalls: BotBallEntry[] = [];

  // Input state
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasdKeys?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private joystickVector: JoystickVector = { x: 0, y: 0 };

  // Aiming drag state
  private isDraggingAim = false;
  private dragStart = new Phaser.Math.Vector2();
  private dragCurrent = new Phaser.Math.Vector2();
  private ballFlightElapsedMs = 0;

  // Rebuilding & bot runtime timers
  private invulnerableMs = 0;
  private botDirection = 1;
  private botThrowCooldownMs: number = CFG.BOT_FIRST_THROW_DELAY_MS;
  private botWindupRemainingMs = 0;
  private botLockedTarget = new Phaser.Math.Vector2();
  private ringPulseTime = 0;

  constructor(hudListener: HudListener) {
    super('SevenStonesScene');
    this.hudListener = hudListener;
  }

  public setJoystickInput(vector: JoystickVector): void {
    const length = Math.hypot(vector.x, vector.y);
    if (length > 1) {
      this.joystickVector = { x: vector.x / length, y: vector.y / length };
    } else {
      this.joystickVector = { x: vector.x, y: vector.y };
    }
  }

  public restartGame(): void {
    this.stateMachine.reset();
    this.clearDynamicEntities();
    this.resetRoundEntities();
    this.emitHud();
  }

  create(): void {
    this.createProceduralTextures();
    this.drawVillageField();
    this.setupWorldBounds();
    this.createSceneObjects();
    this.setupInputs();
    this.resetRoundEntities();
    this.emitHud();
  }

  update(_time: number, delta: number): void {
    const dtSeconds = Math.min(delta, 50) / 1000;
    this.ringPulseTime += dtSeconds;

    if (this.stateMachine.isTerminal()) {
      this.stopAllMotion();
      return;
    }

    const timerChanged = this.stateMachine.tickTimer(dtSeconds);
    if (this.stateMachine.isTerminal()) {
      this.stopAllMotion();
      this.emitHud();
      return;
    }
    if (timerChanged) {
      this.emitHud();
    }

    const phase = this.stateMachine.getPhase();
    if (phase === 'AIMING') {
      this.updateAimingPhase(delta);
    } else if (phase === 'REBUILDING') {
      this.updateRebuildingPhase(delta, dtSeconds);
    }

    this.syncShadowsAndAttachments();
    this.drawCenterRing();
    this.drawScatteredStoneMarkers();
  }

  private createProceduralTextures(): void {
    if (!this.textures.exists('player-avatar')) {
      const g = this.add.graphics();
      // Village player top-down avatar (green shirt, warm skin, marigold headband)
      g.fillStyle(CFG.COLORS.PLAYER_SHIRT, 1);
      g.fillCircle(24, 26, 18);
      g.lineStyle(2.5, 0x11351e, 1);
      g.strokeCircle(24, 26, 18);
      // Shoulders highlight
      g.fillStyle(0x369156, 1);
      g.fillEllipse(24, 28, 24, 14);
      // Head + headband
      g.fillStyle(0xf1c29b, 1);
      g.fillCircle(24, 20, 10);
      g.fillStyle(0x2b2118, 1);
      g.fillCircle(24, 18, 8.5);
      g.lineStyle(3, CFG.COLORS.PLAYER_HEADBAND, 1);
      g.beginPath();
      g.arc(24, 19, 9.2, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(340));
      g.strokePath();
      g.generateTexture('player-avatar', 48, 48);
      g.destroy();
    }

    if (!this.textures.exists('bot-avatar')) {
      const g = this.add.graphics();
      // Defender bot avatar (terracotta red jersey)
      g.fillStyle(CFG.COLORS.BOT_SHIRT, 1);
      g.fillCircle(26, 26, 20);
      g.lineStyle(2.5, 0x7f1d1d, 1);
      g.strokeCircle(26, 26, 20);
      g.fillStyle(CFG.COLORS.BOT_ACCENT, 0.9);
      g.fillRoundedRect(16, 27, 20, 6, 3);
      // Head
      g.fillStyle(0xe5b28a, 1);
      g.fillCircle(26, 20, 10);
      g.fillStyle(0x1f2937, 1);
      g.fillCircle(26, 18, 8);
      g.generateTexture('bot-avatar', 52, 52);
      g.destroy();
    }

    if (!this.textures.exists('player-ball')) {
      const g = this.add.graphics();
      g.fillStyle(CFG.COLORS.PLAYER_BALL, 1);
      g.fillCircle(14, 14, CFG.PLAYER_BALL_RADIUS);
      g.lineStyle(2, 0xfef3c7, 0.95);
      g.strokeCircle(14, 14, CFG.PLAYER_BALL_RADIUS - 1);
      g.fillStyle(0xffffff, 0.45);
      g.fillCircle(10, 10, 3.5);
      g.generateTexture('player-ball', 28, 28);
      g.destroy();
    }

    if (!this.textures.exists('bot-ball')) {
      const g = this.add.graphics();
      g.fillStyle(CFG.COLORS.BOT_BALL, 1);
      g.fillCircle(15, 15, CFG.BOT_BALL_RADIUS);
      g.lineStyle(2, 0xfef2f2, 0.95);
      g.strokeCircle(15, 15, CFG.BOT_BALL_RADIUS - 1);
      g.fillStyle(0xfca5a5, 0.7);
      g.fillCircle(11, 11, 3.5);
      g.generateTexture('bot-ball', 30, 30);
      g.destroy();
    }

    // 7 high-contrast dark reddish-brown clay stone textures with light outline (mobile-legible)
    CFG.COLORS.STONE_PALETTE.forEach((color, idx) => {
      const key = `clay-stone-${idx}`;
      if (this.textures.exists(key)) return;
      const g = this.add.graphics();
      const w = 38 - idx * 1.8;
      const h = 24 - idx * 0.8;
      const cx = 24;
      const cy = 24;
      // Soft dark shadow baked beneath tile
      g.fillStyle(0x1f130d, 0.36);
      g.fillEllipse(cx, cy + h * 0.36, w + 4, h * 0.72);
      // Dark reddish-brown terracotta body
      g.fillStyle(color, 1);
      g.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 7);
      // Crisp light outline for strong contrast against mud courtyard
      g.lineStyle(2.5, CFG.COLORS.STONE_OUTLINE, 0.96);
      g.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 7);
      // Subtle top bevel sheen
      g.fillStyle(0xfde68a, 0.28);
      g.fillRoundedRect(cx - w / 2 + 5, cy - h / 2 + 3.5, w - 10, 3.5, 1.5);
      g.generateTexture(key, 48, 48);
      g.destroy();
    });
  }

  private drawVillageField(): void {
    const { WORLD_WIDTH: w, WORLD_HEIGHT: h, FIELD_PADDING_X: px, FIELD_PADDING_Y: py } = CFG;
    const g = this.add.graphics();

    // Outer lush green paddy field grass
    g.fillStyle(CFG.COLORS.GRASS_OUTER, 1);
    g.fillRect(0, 0, w, h);

    // Subtle diagonal mowed paddy grass bands
    g.fillStyle(CFG.COLORS.GRASS_STRIPE, 0.45);
    for (let x = -h; x < w + h; x += 64) {
      g.fillTriangle(x, 0, x + 28, 0, x - h + 28, h);
      g.fillTriangle(x, 0, x - h, h, x - h + 28, h);
    }

    // Mud village courtyard surface
    g.fillStyle(CFG.COLORS.COURTYARD_MUD, 1);
    g.fillRoundedRect(px, py, w - px * 2, h - py * 2, 26);

    // Subtle organic earthen patches
    g.fillStyle(CFG.COLORS.COURTYARD_PATCH, 0.42);
    g.fillEllipse(w * 0.25, h * 0.34, 150, 95);
    g.fillEllipse(w * 0.74, h * 0.65, 180, 105);
    g.fillEllipse(CFG.CENTER_X, CFG.CENTER_Y, 175, 145);

    // Courtyard rim border
    g.lineStyle(4, CFG.COLORS.COURTYARD_BORDER, 0.85);
    g.strokeRoundedRect(px, py, w - px * 2, h - py * 2, 26);

    // Chalk play lines
    g.lineStyle(2.5, CFG.COLORS.CHALK_LINE, 0.75);
    g.strokeRoundedRect(px + 10, py + 10, w - (px + 10) * 2, h - (py + 10) * 2, 20);

    // Throwing line at bottom
    g.lineStyle(3.5, CFG.COLORS.CHALK_LINE, 0.9);
    g.beginPath();
    g.moveTo(px + 44, CFG.THROW_LINE_Y);
    g.lineTo(w - px - 44, CFG.THROW_LINE_Y);
    g.strokePath();

    // Decorative rural bushes in corners
    const bushes = [
      [30, 32],
      [w - 30, 32],
      [30, h - 32],
      [w - 30, h - 32],
      [30, h * 0.5],
      [w - 30, h * 0.5],
    ];
    bushes.forEach(([bx, by]) => {
      g.fillStyle(0x194729, 0.9);
      g.fillCircle(bx, by, 18);
      g.fillStyle(0x369156, 0.85);
      g.fillCircle(bx - 5, by - 4, 11);
    });

    // Subtle Bangla label on throwing line
    this.add
      .text(CFG.CENTER_X, CFG.THROW_LINE_Y + 46, 'বল ছোড়ার দাগ', {
        fontFamily: '"Hind Siliguri", sans-serif',
        fontSize: '13px',
        color: '#574536',
      })
      .setOrigin(0.5)
      .setAlpha(0.8);
  }

  private setupWorldBounds(): void {
    const padX = CFG.FIELD_PADDING_X + 12;
    const padY = CFG.FIELD_PADDING_Y + 12;
    this.physics.world.setBounds(
      padX,
      padY,
      CFG.WORLD_WIDTH - padX * 2,
      CFG.WORLD_HEIGHT - padY * 2,
    );
  }

  private createSceneObjects(): void {
    this.centerRingGraphics = this.add.graphics().setDepth(2);
    this.stoneMarkersGraphics = this.add.graphics().setDepth(7);
    this.stackGraphics = this.add.graphics().setDepth(8);
    this.botTelegraphGraphics = this.add.graphics().setDepth(6);
    this.aimGraphics = this.add.graphics().setDepth(16);

    this.centerHintText = this.add
      .text(CFG.CENTER_X, CFG.CENTER_Y - CFG.CENTER_CIRCLE_RADIUS - 16, '', {
        fontFamily: '"Hind Siliguri", sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#11351e',
        backgroundColor: '#fef3c7dd',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(15)
      .setVisible(false);

    this.aimPowerText = this.add
      .text(0, 0, '', {
        fontFamily: '"Hind Siliguri", sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#194729dd',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setVisible(false);

    // Shadows
    this.playerShadow = this.add
      .ellipse(CFG.PLAYER_START_X, CFG.PLAYER_START_Y + 16, 32, 12, 0x2b2118, 0.28)
      .setDepth(9);
    this.botShadow = this.add
      .ellipse(CFG.CENTER_X, CFG.BOT_EDGE_INSET + 16, 36, 12, 0x2b2118, 0.3)
      .setDepth(9);

    // Player physics body
    this.player = this.physics.add
      .image(CFG.PLAYER_START_X, CFG.PLAYER_START_Y, 'player-avatar')
      .setDepth(11)
      .setCollideWorldBounds(true);
    this.player.setCircle(CFG.PLAYER_RADIUS, 4, 4);

    // Carried stone floating indicator above player head
    this.carriedStoneVisual = this.add
      .image(CFG.PLAYER_START_X, CFG.PLAYER_START_Y - 30, 'clay-stone-2')
      .setScale(0.95)
      .setDepth(15)
      .setVisible(false);

    // Player ball
    this.playerBall = this.physics.add
      .image(CFG.PLAYER_START_X, CFG.PLAYER_START_Y - 22, 'player-ball')
      .setDepth(12)
      .setCollideWorldBounds(true)
      .setBounce(CFG.PLAYER_BALL_BOUNCE)
      .setDrag(CFG.PLAYER_BALL_DRAG);
    this.playerBall.setCircle(CFG.PLAYER_BALL_RADIUS, 3, 3);

    // Defender bot along top field edge
    this.botWarningRing = this.add
      .circle(CFG.CENTER_X, CFG.BOT_EDGE_INSET, CFG.BOT_RADIUS + 8, 0xf59e0b, 0.25)
      .setStrokeStyle(3, 0xdc2626, 0.9)
      .setDepth(10)
      .setVisible(false);

    this.bot = this.add.image(CFG.CENTER_X, CFG.BOT_EDGE_INSET, 'bot-avatar').setDepth(11);

    // Group for scattered clay stones with explicit physics defaults so add() never wipes bounds/drag
    this.scatteredStonesGroup = this.physics.add.group({
      collideWorldBounds: true,
      bounceX: CFG.STONE_BOUNCE,
      bounceY: CFG.STONE_BOUNCE,
      dragX: CFG.STONE_DRAG,
      dragY: CFG.STONE_DRAG,
    });
    this.physics.add.collider(this.scatteredStonesGroup, this.scatteredStonesGroup);
  }

  private setupInputs(): void {
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasdKeys = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      };
      this.input.keyboard.addCapture([
        Phaser.Input.Keyboard.KeyCodes.UP,
        Phaser.Input.Keyboard.KeyCodes.DOWN,
        Phaser.Input.Keyboard.KeyCodes.LEFT,
        Phaser.Input.Keyboard.KeyCodes.RIGHT,
      ]);
    }

    const handleAimRelease = () => {
      if (!this.isDraggingAim) return;
      this.isDraggingAim = false;
      this.clearAimIndicator();

      if (this.stateMachine.getPhase() !== 'AIMING') return;

      const { dirX, dirY, dragDist, powerRatio } = this.computeAimVector();
      if (dragDist < CFG.MIN_DRAG_DISTANCE) {
        this.stateMachine.setAimPower(0);
        this.emitHud();
        return;
      }

      if (this.stateMachine.startThrow()) {
        const speed =
          CFG.MIN_THROW_SPEED + (CFG.MAX_THROW_SPEED - CFG.MIN_THROW_SPEED) * powerRatio;
        this.launchPlayerBall(dirX * speed, dirY * speed);
        this.emitHud();
      }
    };

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.stateMachine.getPhase() !== 'AIMING') return;
      if (this.stateMachine.getSnapshot().ballInFlight) return;

      this.isDraggingAim = true;
      this.dragStart.set(pointer.worldX, pointer.worldY);
      this.dragCurrent.set(pointer.worldX, pointer.worldY);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isDraggingAim || this.stateMachine.getPhase() !== 'AIMING') return;

      this.dragCurrent.set(pointer.worldX, pointer.worldY);
      const { dragDist, powerRatio } = this.computeAimVector();
      this.stateMachine.setAimPower(dragDist >= CFG.MIN_DRAG_DISTANCE ? powerRatio * 100 : 0);
      this.drawAimIndicator();
      this.emitHud();
    });

    this.input.on('pointerup', handleAimRelease);
    this.input.on('pointerupoutside', handleAimRelease);
  }

  private resetRoundEntities(): void {
    this.isDraggingAim = false;
    this.clearAimIndicator();
    this.stoneMarkersGraphics.clear();
    this.botTelegraphGraphics.clear();
    this.botWarningRing.setVisible(false);
    this.invulnerableMs = 0;
    this.botThrowCooldownMs = CFG.BOT_FIRST_THROW_DELAY_MS;
    this.botWindupRemainingMs = 0;
    this.botDirection = 1;
    this.ballFlightElapsedMs = 0;
    this.joystickVector = { x: 0, y: 0 };

    // Player at throwing line
    this.player.setPosition(CFG.PLAYER_START_X, CFG.PLAYER_START_Y);
    this.player.setVelocity(0, 0);
    this.player.setAlpha(1);
    this.carriedStoneVisual.setVisible(false);

    // Defender bot waiting at top edge
    this.bot.setPosition(CFG.CENTER_X, CFG.BOT_EDGE_INSET);

    // Player ball ready at player's hand
    this.resetPlayerBallToHand();

    // Draw full 7-stone intact stack
    this.drawStoneStack(CFG.TOTAL_STONES);
    this.drawCenterRing();
    this.syncShadowsAndAttachments();
  }

  private clearDynamicEntities(): void {
    this.scatteredStonesGroup.clear(true, true);
    this.scatteredStones = [];

    this.botBalls.forEach((entry) => entry.sprite.destroy());
    this.botBalls = [];
  }

  private resetPlayerBallToHand(): void {
    this.ballFlightElapsedMs = 0;
    this.playerBall.enableBody(true, this.player.x, this.player.y - 24, true, true);
    this.playerBall.setVelocity(0, 0);
    this.playerBall.setActive(true).setVisible(true);
  }

  private launchPlayerBall(vx: number, vy: number): void {
    this.ballFlightElapsedMs = 0;
    this.playerBall.enableBody(true, this.player.x, this.player.y - 22, true, true);
    this.playerBall.setVelocity(vx, vy);
  }

  private computeAimVector(): {
    dirX: number;
    dirY: number;
    dragDist: number;
    powerRatio: number;
  } {
    // Slingshot vector: pulling backward aims forward toward the stack
    const dx = this.dragStart.x - this.dragCurrent.x;
    const dy = this.dragStart.y - this.dragCurrent.y;
    const rawDist = Math.hypot(dx, dy);
    const clampedDist = Math.min(rawDist, CFG.MAX_DRAG_DISTANCE);
    const powerRatio =
      clampedDist <= CFG.MIN_DRAG_DISTANCE
        ? 0
        : (clampedDist - CFG.MIN_DRAG_DISTANCE) / (CFG.MAX_DRAG_DISTANCE - CFG.MIN_DRAG_DISTANCE);

    if (rawDist === 0) {
      return { dirX: 0, dirY: -1, dragDist: 0, powerRatio: 0 };
    }

    return {
      dirX: dx / rawDist,
      dirY: dy / rawDist,
      dragDist: clampedDist,
      powerRatio,
    };
  }

  private drawAimIndicator(): void {
    this.aimGraphics.clear();
    const { dirX, dirY, dragDist, powerRatio } = this.computeAimVector();

    // Drag anchor feedback ring
    this.aimGraphics.lineStyle(2, 0xffffff, 0.55);
    this.aimGraphics.strokeCircle(this.dragStart.x, this.dragStart.y, 12);

    if (dragDist < CFG.MIN_DRAG_DISTANCE) {
      this.aimPowerText.setVisible(false);
      return;
    }

    // Power-coded color: green -> marigold -> terracotta
    const color = powerRatio < 0.45 ? 0x22c55e : powerRatio < 0.78 ? 0xf59e0b : 0xdc2626;
    const startX = this.player.x;
    const startY = this.player.y - 22;
    const previewLength = 75 + powerRatio * 230;

    // Dotted trajectory preview from player ball
    const dotCount = 10;
    for (let i = 1; i <= dotCount; i++) {
      const t = i / dotCount;
      const dotX = startX + dirX * previewLength * t;
      const dotY = startY + dirY * previewLength * t;
      const radius = 5.5 - t * 2.4;
      this.aimGraphics.fillStyle(color, 0.95 - t * 0.4);
      this.aimGraphics.fillCircle(dotX, dotY, Math.max(2, radius));
    }

    // Direction arrowhead
    const tipX = startX + dirX * (previewLength + 12);
    const tipY = startY + dirY * (previewLength + 12);
    const perpX = -dirY;
    const perpY = dirX;
    this.aimGraphics.fillStyle(color, 1);
    this.aimGraphics.fillTriangle(
      tipX,
      tipY,
      tipX - dirX * 14 + perpX * 8,
      tipY - dirY * 14 + perpY * 8,
      tipX - dirX * 14 - perpX * 8,
      tipY - dirY * 14 - perpY * 8,
    );

    // Pull-back cord visualization
    this.aimGraphics.lineStyle(3, 0xfef3c7, 0.65);
    this.aimGraphics.beginPath();
    this.aimGraphics.moveTo(this.dragStart.x, this.dragStart.y);
    this.aimGraphics.lineTo(this.dragCurrent.x, this.dragCurrent.y);
    this.aimGraphics.strokePath();

    // Floating power pill
    const percent = Math.round(powerRatio * 100);
    this.aimPowerText
      .setText(`শক্তি: ${toBanglaDigits(percent)}%`)
      .setPosition(
        Phaser.Math.Clamp(startX + dirX * 72, 90, CFG.WORLD_WIDTH - 90),
        Phaser.Math.Clamp(startY + dirY * 72 - 22, 60, CFG.WORLD_HEIGHT - 40),
      )
      .setVisible(true);
  }

  private clearAimIndicator(): void {
    this.aimGraphics.clear();
    this.aimPowerText.setVisible(false);
  }

  private updateAimingPhase(delta: number): void {
    const snap = this.stateMachine.getSnapshot();
    if (!snap.ballInFlight) {
      this.playerBall.setPosition(this.player.x, this.player.y - 24);
      return;
    }

    this.ballFlightElapsedMs += delta;

    // Check hit against intact 7-stone stack
    const distToStack = Phaser.Math.Distance.Between(
      this.playerBall.x,
      this.playerBall.y,
      CFG.CENTER_X,
      CFG.CENTER_Y,
    );

    if (distToStack <= CFG.STACK_HIT_RADIUS + CFG.PLAYER_BALL_RADIUS) {
      this.handleStackBreak();
      return;
    }

    // Check if ball stopped or timed out without hitting
    const body = this.playerBall.body as Phaser.Physics.Arcade.Body;
    const speed = Math.hypot(body.velocity.x, body.velocity.y);
    if (speed <= CFG.PLAYER_BALL_STOP_SPEED || this.ballFlightElapsedMs >= CFG.PLAYER_BALL_MAX_FLIGHT_MS) {
      this.stateMachine.registerMissedThrow();
      if (this.stateMachine.getPhase() === 'AIMING') {
        this.resetPlayerBallToHand();
        this.spawnFloatingText(CFG.CENTER_X, CFG.CENTER_Y - 48, 'মিস!', '#b91c1c');
      } else {
        this.playerBall.setVelocity(0, 0);
      }
      this.emitHud();
    }
  }

  private handleStackBreak(): void {
    if (!this.stateMachine.registerStackHit()) return;

    this.clearAimIndicator();
    this.playerBall.disableBody(true, true);
    this.drawStoneStack(0);
    this.cameras.main.shake(190, 0.009);
    this.spawnBurst(CFG.CENTER_X, CFG.CENTER_Y, 0xc2522d, 14);
    this.spawnFloatingText(CFG.CENTER_X, CFG.CENTER_Y - 40, 'স্তূপ ভেঙেছে!', '#15803d');

    // Scatter all 7 stones with Arcade Physics across distinct angles
    const sectorStep = (Math.PI * 2) / CFG.TOTAL_STONES;
    const baseOffset = Phaser.Math.FloatBetween(0, Math.PI * 2);

    for (let i = 0; i < CFG.TOTAL_STONES; i++) {
      const angle = baseOffset + i * sectorStep + Phaser.Math.FloatBetween(-0.22, 0.22);
      const speed = Phaser.Math.FloatBetween(
        CFG.STONE_MIN_SCATTER_SPEED,
        CFG.STONE_MAX_SCATTER_SPEED,
      );

      const startX = CFG.CENTER_X + Math.cos(angle) * 14;
      const startY = CFG.CENTER_Y + Math.sin(angle) * 14;

      const stone = this.physics.add
        .image(startX, startY, `clay-stone-${i}`)
        .setDepth(9)
        .setActive(true)
        .setVisible(true)
        .setAlpha(1);

      // Add to PhysicsGroup FIRST so group defaults cannot overwrite per-stone velocity/drag/bounds
      this.scatteredStonesGroup.add(stone);

      stone
        .setCollideWorldBounds(true)
        .setBounce(CFG.STONE_BOUNCE)
        .setDrag(CFG.STONE_DRAG);

      stone.setCircle(CFG.STONE_RADIUS, 24 - CFG.STONE_RADIUS, 24 - CFG.STONE_RADIUS);
      stone.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
      stone.setAngularVelocity(Phaser.Math.Between(-240, 240));
      stone.setAngularDrag(220);

      this.scatteredStones.push({ index: i, sprite: stone, collected: false });
    }

    this.botThrowCooldownMs = CFG.BOT_FIRST_THROW_DELAY_MS;
    this.emitHud();
  }

  private updateRebuildingPhase(delta: number, dtSeconds: number): void {
    this.updatePlayerMovement();
    this.updateStoneInteractions();
    this.updateInvulnerability(delta);
    this.updateDefenderBot(delta, dtSeconds);
    this.updateBotBalls(delta);
  }

  private updatePlayerMovement(): void {
    let moveX = this.joystickVector.x;
    let moveY = this.joystickVector.y;

    if (this.cursors && this.wasdKeys) {
      let keyX = 0;
      let keyY = 0;

      if (this.cursors.left.isDown || this.wasdKeys.A.isDown) keyX -= 1;
      if (this.cursors.right.isDown || this.wasdKeys.D.isDown) keyX += 1;
      if (this.cursors.up.isDown || this.wasdKeys.W.isDown) keyY -= 1;
      if (this.cursors.down.isDown || this.wasdKeys.S.isDown) keyY += 1;

      if (keyX !== 0 || keyY !== 0) {
        const keyLen = Math.hypot(keyX, keyY);
        moveX = keyX / keyLen;
        moveY = keyY / keyLen;
      }
    }

    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    this.player.setVelocity(moveX * CFG.PLAYER_SPEED, moveY * CFG.PLAYER_SPEED);
  }

  private updateStoneInteractions(): void {
    const snap = this.stateMachine.getSnapshot();
    const minX = CFG.FIELD_PADDING_X + 28;
    const maxX = CFG.WORLD_WIDTH - CFG.FIELD_PADDING_X - 28;
    const minY = CFG.FIELD_PADDING_Y + 28;
    const maxY = CFG.WORLD_HEIGHT - CFG.FIELD_PADDING_Y - 28;

    // Keep all active stones strictly inside the courtyard and clear of the center circle
    for (const entry of this.scatteredStones) {
      if (entry.collected || !entry.sprite.active) continue;

      const clampedX = Phaser.Math.Clamp(entry.sprite.x, minX, maxX);
      const clampedY = Phaser.Math.Clamp(entry.sprite.y, minY, maxY);
      if (clampedX !== entry.sprite.x || clampedY !== entry.sprite.y) {
        entry.sprite.setPosition(clampedX, clampedY);
      }

      const body = entry.sprite.body as Phaser.Physics.Arcade.Body;
      const speed = Math.hypot(body.velocity.x, body.velocity.y);
      const distCenter = Phaser.Math.Distance.Between(
        entry.sprite.x,
        entry.sprite.y,
        CFG.CENTER_X,
        CFG.CENTER_Y,
      );
      if (speed < 25 && distCenter < CFG.STONE_MIN_CENTER_CLEARANCE) {
        const pushAngle = Math.atan2(
          entry.sprite.y - CFG.CENTER_Y || 1,
          entry.sprite.x - CFG.CENTER_X || 1,
        );
        entry.sprite.setVelocity(Math.cos(pushAngle) * 140, Math.sin(pushAngle) * 140);
      }
    }

    // 1. Pick up one stone at a time when walking over it
    if (!snap.carryingStone) {
      for (const entry of this.scatteredStones) {
        if (entry.collected || !entry.sprite.active) continue;
        const dist = Phaser.Math.Distance.Between(
          this.player.x,
          this.player.y,
          entry.sprite.x,
          entry.sprite.y,
        );
        if (dist <= CFG.PICKUP_RADIUS) {
          entry.collected = true;
          entry.sprite.disableBody(true, true);
          this.carriedStoneVisual.setTexture(`clay-stone-${entry.index}`).setVisible(true);
          this.stateMachine.pickUpStone();
          this.spawnBurst(entry.sprite.x, entry.sprite.y, 0xf59e0b, 7);
          this.emitHud();
          break;
        }
      }
      return;
    }

    // 2. Place carried stone when entering center circle
    const distToCenter = Phaser.Math.Distance.Between(
      this.player.x,
      this.player.y,
      CFG.CENTER_X,
      CFG.CENTER_Y,
    );

    if (distToCenter <= CFG.PLACE_STONE_RADIUS) {
      if (this.stateMachine.placeCarriedStone()) {
        this.carriedStoneVisual.setVisible(false);
        const updated = this.stateMachine.getSnapshot();
        this.drawStoneStack(updated.stonesRebuilt);
        this.spawnBurst(CFG.CENTER_X, CFG.CENTER_Y, 0x22c55e, 12);
        this.spawnFloatingText(
          CFG.CENTER_X,
          CFG.CENTER_Y - 52,
          `+${toBanglaDigits(1)} (${toBanglaDigits(updated.stonesRebuilt)}/${toBanglaDigits(CFG.TOTAL_STONES)})`,
          '#15803d',
        );

        if (updated.phase === 'WON') {
          this.stopAllMotion();
          this.spawnBurst(CFG.CENTER_X, CFG.CENTER_Y, 0xf59e0b, 22);
        }

        this.emitHud();
      }
    }
  }

  private updateInvulnerability(delta: number): void {
    if (this.invulnerableMs <= 0) {
      this.player.setAlpha(1);
      return;
    }
    this.invulnerableMs = Math.max(0, this.invulnerableMs - delta);
    const blink = Math.floor(this.invulnerableMs / 90) % 2 === 0;
    this.player.setAlpha(blink ? 0.45 : 1);
  }

  private updateDefenderBot(delta: number, dtSeconds: number): void {
    const minX = CFG.FIELD_PADDING_X + 60;
    const maxX = CFG.WORLD_WIDTH - CFG.FIELD_PADDING_X - 60;

    // Bot patrols along top field edge, pausing during windup
    if (this.botWindupRemainingMs <= 0) {
      this.bot.x += this.botDirection * CFG.BOT_PATROL_SPEED * dtSeconds;
      if (this.bot.x >= maxX) {
        this.bot.x = maxX;
        this.botDirection = -1;
      } else if (this.bot.x <= minX) {
        this.bot.x = minX;
        this.botDirection = 1;
      }
    }

    this.botTelegraphGraphics.clear();

    // Windup telegraph before throwing
    if (this.botWindupRemainingMs > 0) {
      this.botWindupRemainingMs -= delta;
      const progress = 1 - Math.max(0, this.botWindupRemainingMs) / CFG.BOT_WINDUP_MS;

      this.botWarningRing
        .setPosition(this.bot.x, this.bot.y)
        .setScale(0.85 + progress * 0.45)
        .setVisible(true);

      this.botTelegraphGraphics.lineStyle(2.5, 0xdc2626, 0.35 + progress * 0.45);
      this.botTelegraphGraphics.beginPath();
      this.botTelegraphGraphics.moveTo(this.bot.x, this.bot.y);
      this.botTelegraphGraphics.lineTo(this.botLockedTarget.x, this.botLockedTarget.y);
      this.botTelegraphGraphics.strokePath();

      if (this.botWindupRemainingMs <= 0) {
        this.botWarningRing.setVisible(false);
        this.botTelegraphGraphics.clear();
        this.fireBotBall();
        this.botThrowCooldownMs = CFG.BOT_THROW_INTERVAL_MS;
      }
      return;
    }

    this.botWarningRing.setVisible(false);
    this.botThrowCooldownMs -= delta;

    if (this.botThrowCooldownMs <= 0) {
      // Lock predictive target slightly ahead of player's current motion
      const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
      const leadX = this.player.x + playerBody.velocity.x * CFG.BOT_AIM_LEAD_FACTOR;
      const leadY = this.player.y + playerBody.velocity.y * CFG.BOT_AIM_LEAD_FACTOR;
      this.botLockedTarget.set(
        Phaser.Math.Clamp(leadX, CFG.FIELD_PADDING_X + 20, CFG.WORLD_WIDTH - CFG.FIELD_PADDING_X - 20),
        Phaser.Math.Clamp(leadY, CFG.FIELD_PADDING_Y + 20, CFG.WORLD_HEIGHT - CFG.FIELD_PADDING_Y - 20),
      );
      this.botWindupRemainingMs = CFG.BOT_WINDUP_MS;
    }
  }

  private fireBotBall(): void {
    const dx = this.botLockedTarget.x - this.bot.x;
    const dy = this.botLockedTarget.y - this.bot.y;
    const len = Math.hypot(dx, dy) || 1;

    const ball = this.physics.add
      .image(this.bot.x, this.bot.y + 18, 'bot-ball')
      .setDepth(13);
    ball.setCircle(CFG.BOT_BALL_RADIUS, 3, 3);
    ball.setVelocity((dx / len) * CFG.BOT_BALL_SPEED, (dy / len) * CFG.BOT_BALL_SPEED);

    this.botBalls.push({ sprite: ball, elapsedMs: 0 });
  }

  private updateBotBalls(delta: number): void {
    const remaining: BotBallEntry[] = [];

    for (const entry of this.botBalls) {
      entry.elapsedMs += delta;
      const { sprite } = entry;

      const outOfBounds =
        sprite.x < -30 ||
        sprite.x > CFG.WORLD_WIDTH + 30 ||
        sprite.y < -30 ||
        sprite.y > CFG.WORLD_HEIGHT + 30 ||
        entry.elapsedMs >= CFG.BOT_BALL_LIFETIME_MS;

      if (outOfBounds) {
        sprite.destroy();
        continue;
      }

      // Check collision with player
      const dist = Phaser.Math.Distance.Between(sprite.x, sprite.y, this.player.x, this.player.y);
      if (dist <= CFG.PLAYER_RADIUS + CFG.BOT_BALL_RADIUS && this.invulnerableMs <= 0) {
        sprite.destroy();
        this.invulnerableMs = CFG.INVULNERABLE_DURATION_MS;
        this.cameras.main.shake(150, 0.01);
        this.spawnBurst(this.player.x, this.player.y, 0xdc2626, 12);
        this.spawnFloatingText(this.player.x, this.player.y - 34, '-১ জীবন', '#dc2626');
        this.stateMachine.registerPlayerHit();
        if (this.stateMachine.isTerminal()) {
          this.stopAllMotion();
        }
        this.emitHud();
        continue;
      }

      remaining.push(entry);
    }

    this.botBalls = remaining;
  }

  private drawStoneStack(count: number): void {
    this.stackGraphics.clear();
    if (count <= 0) return;

    const baseY = CFG.CENTER_Y + 26;
    // Soft ground shadow beneath stacked stones
    this.stackGraphics.fillStyle(0x1f130d, 0.4);
    this.stackGraphics.fillEllipse(CFG.CENTER_X, baseY + 4, 70, 18);

    for (let i = 0; i < count; i++) {
      const stoneWidth = 60 - i * 5;
      const stoneHeight = 11.5;
      const y = baseY - i * 9.5;
      const color = CFG.COLORS.STONE_PALETTE[i] ?? 0x6d1f18;

      this.stackGraphics.fillStyle(color, 1);
      this.stackGraphics.fillRoundedRect(
        CFG.CENTER_X - stoneWidth / 2,
        y - stoneHeight,
        stoneWidth,
        stoneHeight,
        4.5,
      );
      this.stackGraphics.lineStyle(2, CFG.COLORS.STONE_OUTLINE, 0.95);
      this.stackGraphics.strokeRoundedRect(
        CFG.CENTER_X - stoneWidth / 2,
        y - stoneHeight,
        stoneWidth,
        stoneHeight,
        4.5,
      );
    }
  }

  private drawScatteredStoneMarkers(): void {
    this.stoneMarkersGraphics.clear();
    if (this.stateMachine.getPhase() !== 'REBUILDING') return;

    const pulse = (Math.sin(this.ringPulseTime * 4.5) + 1) * 0.5; // 0..1 gentle pulse
    const ringRadius = 21 + pulse * 5;
    const ringAlpha = 0.42 + (1 - pulse) * 0.43;

    for (const entry of this.scatteredStones) {
      if (entry.collected || !entry.sprite.active) continue;

      const { x, y } = entry.sprite;
      // Soft ground shadow
      this.stoneMarkersGraphics.fillStyle(0x1f130d, 0.28);
      this.stoneMarkersGraphics.fillEllipse(x, y + 11, 36, 12);

      // Gentle pulsing marker ring so uncollected stones stand out while dodging
      this.stoneMarkersGraphics.lineStyle(2.4, CFG.COLORS.STONE_MARKER_RING, ringAlpha);
      this.stoneMarkersGraphics.strokeCircle(x, y, ringRadius);

      this.stoneMarkersGraphics.lineStyle(1.4, CFG.COLORS.CENTER_RING_IDLE, ringAlpha * 0.8);
      this.stoneMarkersGraphics.strokeCircle(x, y, ringRadius - 3.5);

      // Subtle breathing scale on the stone sprite itself
      entry.sprite.setScale(1 + pulse * 0.06);
    }
  }

  private drawCenterRing(): void {
    this.centerRingGraphics.clear();
    const snap = this.stateMachine.getSnapshot();
    const isCarrying = snap.phase === 'REBUILDING' && snap.carryingStone;
    const pulse = isCarrying ? Math.sin(this.ringPulseTime * 6) * 4 : 0;

    const ringColor = isCarrying ? CFG.COLORS.CENTER_RING_ACTIVE : CFG.COLORS.CENTER_RING_IDLE;
    const fillAlpha = isCarrying ? 0.2 : 0.1;

    this.centerRingGraphics.fillStyle(ringColor, fillAlpha);
    this.centerRingGraphics.fillCircle(
      CFG.CENTER_X,
      CFG.CENTER_Y,
      CFG.CENTER_CIRCLE_RADIUS + pulse,
    );

    this.centerRingGraphics.lineStyle(isCarrying ? 4 : 2.5, ringColor, isCarrying ? 0.95 : 0.75);
    this.centerRingGraphics.strokeCircle(
      CFG.CENTER_X,
      CFG.CENTER_Y,
      CFG.CENTER_CIRCLE_RADIUS + pulse,
    );

    if (isCarrying) {
      this.centerHintText.setText('এখানে চাড়া রাখুন ↓').setVisible(true);
    } else if (snap.phase === 'AIMING' && !snap.ballInFlight) {
      this.centerHintText.setText('লক্ষ্য: ৭টি চাড়া').setVisible(true);
    } else {
      this.centerHintText.setVisible(false);
    }
  }

  private syncShadowsAndAttachments(): void {
    this.playerShadow.setPosition(this.player.x, this.player.y + 16);
    this.botShadow.setPosition(this.bot.x, this.bot.y + 18);

    if (this.carriedStoneVisual.visible) {
      const bob = Math.sin(this.ringPulseTime * 8) * 2.5;
      this.carriedStoneVisual.setPosition(this.player.x, this.player.y - 30 + bob);
    }
  }

  private stopAllMotion(): void {
    if (this.player.active && this.player.body) {
      this.player.setVelocity(0, 0);
    }
    if (this.playerBall.active && this.playerBall.body) {
      this.playerBall.setVelocity(0, 0);
    }
    this.botWarningRing.setVisible(false);
    this.botTelegraphGraphics.clear();
    this.stoneMarkersGraphics.clear();
    this.clearAimIndicator();

    for (const entry of this.botBalls) {
      if (entry.sprite.active && entry.sprite.body) {
        entry.sprite.setVelocity(0, 0);
      }
    }
  }

  private spawnBurst(x: number, y: number, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Phaser.Math.FloatBetween(-0.2, 0.2);
      const dist = Phaser.Math.FloatBetween(18, 48);
      const particle = this.add.circle(x, y, Phaser.Math.FloatBetween(3, 5.5), color, 0.9).setDepth(18);
      this.tweens.add({
        targets: particle,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        scale: 0.2,
        duration: Phaser.Math.Between(280, 460),
        ease: 'Quad.easeOut',
        onComplete: () => particle.destroy(),
      });
    }
  }

  private spawnFloatingText(x: number, y: number, label: string, color: string): void {
    const text = this.add
      .text(x, y, label, {
        fontFamily: '"Baloo Da 2", "Hind Siliguri", sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color,
        stroke: '#fcf9f2',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(22);

    this.tweens.add({
      targets: text,
      y: y - 34,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => text.destroy(),
    });
  }

  private emitHud(): void {
    this.hudListener(this.stateMachine.getSnapshot());
  }
}
