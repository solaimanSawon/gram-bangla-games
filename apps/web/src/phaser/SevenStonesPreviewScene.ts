import Phaser from 'phaser';

/**
 * Phase 1 visual readiness scene for Seven Stones (Sat Chara).
 * Intentionally contains NO gameplay mechanics — verifies Phaser 3 mounting,
 * responsive scaling, and rural Bangladesh visual theme inside React + Vite.
 */
export class SevenStonesPreviewScene extends Phaser.Scene {
  private cloudLeft?: Phaser.GameObjects.Ellipse;
  private cloudRight?: Phaser.GameObjects.Ellipse;

  constructor() {
    super('SevenStonesPreviewScene');
  }

  create(): void {
    const { width, height } = this.scale;

    // Warm golden afternoon sky gradient bands
    const sky = this.add.graphics();
    sky.fillStyle(0xfef3c7, 1);
    sky.fillRect(0, 0, width, height * 0.62);
    sky.fillStyle(0xfde68a, 0.55);
    sky.fillRect(0, height * 0.34, width, height * 0.28);

    // Afternoon sun
    this.add.circle(width * 0.78, height * 0.22, 34, 0xf59e0b, 0.92);
    this.add.circle(width * 0.78, height * 0.22, 48, 0xfbbf24, 0.25);

    // Soft drifting clouds
    this.cloudLeft = this.add.ellipse(width * 0.22, height * 0.18, 92, 26, 0xffffff, 0.78);
    this.cloudRight = this.add.ellipse(width * 0.52, height * 0.13, 74, 20, 0xffffff, 0.65);

    // Distant lush green paddy fields
    const hills = this.add.graphics();
    hills.fillStyle(0x287544, 1);
    hills.fillEllipse(width * 0.24, height * 0.62, width * 0.75, 130);
    hills.fillStyle(0x1f5c35, 1);
    hills.fillEllipse(width * 0.76, height * 0.64, width * 0.8, 120);

    // Warm village mud courtyard ground
    const ground = this.add.graphics();
    ground.fillStyle(0xdcb482, 1);
    ground.fillRect(0, height * 0.62, width, height * 0.38);
    ground.fillStyle(0xc89a64, 0.45);
    ground.fillEllipse(width * 0.5, height * 0.81, 240, 38);

    // Stylized Seven Stones (Sat Chara) stacked clay tiles in center
    const centerX = width * 0.5;
    const baseY = height * 0.8;
    const stoneWidths = [68, 60, 52, 45, 38, 31, 24];
    const stoneColors = [0x9f3e20, 0xb84a27, 0xc2522d, 0xaa4423, 0xcc5b34, 0x9f3e20, 0xd86b42];

    const stones = this.add.graphics();
    stoneWidths.forEach((stoneWidth, index) => {
      const stoneHeight = 11;
      const y = baseY - index * 10;
      stones.fillStyle(stoneColors[index], 1);
      stones.fillRoundedRect(centerX - stoneWidth / 2, y - stoneHeight, stoneWidth, stoneHeight, 4);
      stones.lineStyle(1.5, 0x6e2812, 0.75);
      stones.strokeRoundedRect(centerX - stoneWidth / 2, y - stoneHeight, stoneWidth, stoneHeight, 4);
    });

    // Status label confirming Phaser 3 readiness
    this.add
      .text(width * 0.5, height * 0.37, 'সাতচাড়া • Seven Stones', {
        fontFamily: '"Baloo Da 2", "Hind Siliguri", sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#11351e',
      })
      .setOrigin(0.5);

    this.add
      .text(width * 0.5, height * 0.47, `Phaser ${Phaser.VERSION} Engine Ready — Phase 2-এ গেমপ্লে যুক্ত হবে`, {
        fontFamily: '"Hind Siliguri", sans-serif',
        fontSize: '14px',
        color: '#574536',
        backgroundColor: '#fcf9f2cc',
        padding: { x: 12, y: 5 },
      })
      .setOrigin(0.5);
  }

  update(_time: number, delta: number): void {
    const speed = delta * 0.012;
    if (this.cloudLeft) {
      this.cloudLeft.x += speed;
      if (this.cloudLeft.x > this.scale.width + 60) {
        this.cloudLeft.x = -60;
      }
    }
    if (this.cloudRight) {
      this.cloudRight.x += speed * 0.7;
      if (this.cloudRight.x > this.scale.width + 50) {
        this.cloudRight.x = -50;
      }
    }
  }
}
