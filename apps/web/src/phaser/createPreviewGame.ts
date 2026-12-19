import Phaser from 'phaser';
import { SevenStonesPreviewScene } from './SevenStonesPreviewScene';

export function createPreviewGame(parent: HTMLElement): Phaser.Game {
  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    width: 640,
    height: 360,
    backgroundColor: '#fef3c7',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [SevenStonesPreviewScene],
  };

  return new Phaser.Game(config);
}
