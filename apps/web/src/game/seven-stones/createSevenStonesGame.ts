import Phaser from 'phaser';
import { SEVEN_STONES_CONFIG as CFG } from './constants';
import { SevenStonesScene } from './SevenStonesScene';
import type { GameHudSnapshot, JoystickVector, SevenStonesController } from './types';

export function createSevenStonesGame(
  parent: HTMLElement,
  onHudUpdate: (snapshot: GameHudSnapshot) => void,
): SevenStonesController {
  const scene = new SevenStonesScene(onHudUpdate);

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent,
    width: CFG.WORLD_WIDTH,
    height: CFG.WORLD_HEIGHT,
    backgroundColor: '#287544',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    input: {
      activePointers: 3,
    },
    scene: [scene],
  };

  const game = new Phaser.Game(config);

  return {
    setJoystickInput(vector: JoystickVector) {
      scene.setJoystickInput(vector);
    },
    restart() {
      scene.restartGame();
    },
    destroy() {
      game.destroy(true);
    },
  };
}
