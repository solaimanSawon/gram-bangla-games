import assert from 'node:assert/strict';
import {
  computeCarromStateHash,
  createCarromMatch,
  simulateCarromShotToSettle,
} from '@gram-bangla/shared/carrom';
import { CarromRoomManager } from './carromRoomManager.js';
import { RoomRegistry } from './roomRegistry.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runSuite1ValidationHashReadyResetAndRematch(): Promise<void> {
  const registry = new RoomRegistry();
  const mgr = new CarromRoomManager({ registry, shotTimeoutMs: 10_000 });

  const c1 = mgr.createRoom('sock-h', 'সাকিব');
  assert.equal(c1.ok, true);
  const code = c1.data.room.code;
  assert.equal(registry.getGameType(code), 'carrom');

  const j2 = mgr.joinRoom('sock-g', code, 'তামিম');
  assert.equal(j2.ok, true);

  // Room full rejection for 3rd player
  const j3 = mgr.joinRoom('sock-3', code, 'অতিরিক্ত');
  assert.equal(j3.ok, false);

  // Both toggle ready
  assert.equal(mgr.toggleReady('sock-h', code).ok, true);
  assert.equal(mgr.toggleReady('sock-g', code).ok, true);

  // Non-host cannot change settings
  assert.equal(mgr.updateSettings('sock-g', code, { totalBoards: 1 }).ok, false);

  // Host changes settings -> MUST reset ready states for both players!
  const upd = mgr.updateSettings('sock-h', code, {
    totalBoards: 1,
    queenPointsEnabled: false,
  });
  assert.equal(upd.ok, true);
  assert.equal(upd.data.readyReset, true);
  assert.equal(
    upd.data.room.players.every((p) => p.ready === false),
    true,
    'Settings change must reset ready states',
  );
  assert.equal(upd.data.room.settings.totalBoards, 1);
  assert.equal(upd.data.room.settings.queenPointsEnabled, false);

  // Start blocked until both ready again
  assert.equal(mgr.startMatch('sock-h', code, 12345, 0).ok, false);

  // Ready up again and start with forced seed & firstTurn=0
  assert.equal(mgr.toggleReady('sock-h', code).ok, true);
  assert.equal(mgr.toggleReady('sock-g', code).ok, true);
  const started = mgr.startMatch('sock-h', code, 12345, 0);
  assert.equal(started.ok, true);
  assert.equal(started.data.matchStart.firstPlayerNumber, 1);

  // Independent client core from exact same seed/settings
  const clientState = createCarromMatch(
    {
      seed: 12345,
      mode: 'pvp',
      difficulty: 'medium',
      totalBoards: 1,
      queenPointsEnabled: false,
      firstTurn: 0,
    },
    false,
  );
  assert.equal(
    started.data.matchStart.stateHash,
    computeCarromStateHash(clientState),
    'Initial server hash must match independent client core',
  );

  // Out-of-turn shot rejected (P2 trying to shoot on P1 turn)
  const oot = mgr.submitShot('sock-g', code, {
    strikerX: 360,
    angle: Math.PI / 2,
    power: 0.7,
  });
  assert.equal(oot.ok, false, 'Out-of-turn shot must be rejected');

  // Out-of-range strikerX rejected
  const badX = mgr.submitShot('sock-h', code, {
    strikerX: 50,
    angle: -Math.PI / 2,
    power: 0.7,
  });
  assert.equal(badX.ok, false, 'Out-of-range strikerX must be rejected');

  // Out-of-range power rejected
  const badPower = mgr.submitShot('sock-h', code, {
    strikerX: 360,
    angle: -Math.PI / 2,
    power: 1.8,
  });
  assert.equal(badPower.ok, false, 'Out-of-range power must be rejected');

  // NaN angle rejected
  const badAngle = mgr.submitShot('sock-h', code, {
    strikerX: 360,
    angle: Number.NaN,
    power: 0.5,
  });
  assert.equal(badAngle.ok, false, 'NaN angle must be rejected');

  // Valid break shot from P1 -> server hash MUST match client core bit-for-bit!
  const breakShot = { strikerX: 360, angle: -Math.PI / 2 + 0.03, power: 0.88 };
  const serverShot = mgr.submitShot('sock-h', code, breakShot);
  assert.equal(serverShot.ok, true);

  const clientSim = simulateCarromShotToSettle(clientState, { turn: 0, ...breakShot });
  assert.equal(
    serverShot.data.stateHash,
    clientSim.hash,
    'Post-shot server hash must match independent client simulation bit-for-bit',
  );

  // Quick chat validation (valid vs invalid)
  assert.equal(mgr.validateQuickChat('sock-h', code, 'great_shot').ok, true);
  assert.equal(mgr.validateQuickChat('sock-h', code, 'hacked_text').ok, false);

  // Resign & Rematch swaps break (firstTurn: 0 -> 1)
  const resigned = mgr.resign('sock-h', code);
  assert.equal(resigned.ok, true);
  assert.equal(resigned.data.room.status, 'finished');
  assert.equal(resigned.data.room.winnerIndex, 1);

  const rm1 = mgr.requestRematch('sock-h', code, 67890);
  assert.equal(rm1.ok, true);
  assert.equal(rm1.data.started, false);

  const rm2 = mgr.requestRematch('sock-g', code, 67890);
  assert.equal(rm2.ok, true);
  assert.equal(rm2.data.started, true);
  assert.equal(
    rm2.data.matchStart?.firstPlayerNumber,
    2,
    'Rematch must swap break from Player 1 to Player 2',
  );
  assert.equal(rm2.data.matchStart?.state.turn, 1);

  mgr.disposeAll();
}

async function runSuite2ShotTimeoutPassesTurn(): Promise<void> {
  let warningFired = false;
  let timeoutTurn: number | null = null;

  const mgr = new CarromRoomManager({
    shotTimeoutMs: 140,
    shotWarningRemainingMs: 60,
    callbacks: {
      onTimerWarning: () => {
        warningFired = true;
      },
      onTurnTimeout: (_code, payload) => {
        timeoutTurn = payload.state.turn;
      },
    },
  });

  const c1 = mgr.createRoom('s1', 'রহিম');
  assert.equal(c1.ok, true);
  const code = c1.data.room.code;
  assert.equal(mgr.joinRoom('s2', code, 'করিম').ok, true);
  mgr.toggleReady('s1', code);
  mgr.toggleReady('s2', code);
  const started = mgr.startMatch('s1', code, 999, 0);
  assert.equal(started.ok, true);

  await sleep(230);

  assert.equal(warningFired, true, 'Shot timer warning must fire before timeout');
  assert.equal(timeoutTurn, 1, 'Timeout must pass turn to opponent without auto-shot');
  const snap = mgr.getRoomSnapshot(code);
  assert.equal(snap?.state?.shotCount, 0, 'Timeout must NOT fire an automatic shot');

  mgr.disposeAll();
}

async function runSuite3ReconnectAndAiTakeover(): Promise<void> {
  let disconnectExpiredFired = false;
  let aiShotFired = false;

  const mgr = new CarromRoomManager({
    shotTimeoutMs: 10_000,
    reconnectWindowMs: 100,
    aiActionDelayMs: 50,
    callbacks: {
      onDisconnectExpired: () => {
        disconnectExpiredFired = true;
      },
      onShotResult: (_code, payload) => {
        if (payload.autoAi) aiShotFired = true;
      },
    },
  });

  const c1 = mgr.createRoom('p1-sock', 'নাফিস');
  assert.equal(c1.ok, true);
  const code = c1.data.room.code;
  const j2 = mgr.joinRoom('p2-sock', code, 'রাহাত');
  assert.equal(j2.ok, true);
  const p2Token = j2.data.credentials.reconnectToken;

  mgr.toggleReady('p1-sock', code);
  mgr.toggleReady('p2-sock', code);
  const started = mgr.startMatch('p1-sock', code, 31415, 0);
  assert.equal(started.ok, true);

  // P1 takes a shot
  const s1 = mgr.submitShot('p1-sock', code, {
    strikerX: 360,
    angle: -Math.PI / 2,
    power: 0.72,
  });
  assert.equal(s1.ok, true);
  const hashBeforeDrop = s1.data.stateHash;

  // P2 drops & reconnects within grace window -> exact state & hash restored!
  mgr.leaveOrDisconnect('p2-sock', code, false);
  const reconn = mgr.reconnectPlayer('p2-sock-new', code, p2Token);
  assert.equal(reconn.ok, true);
  assert.equal(reconn.data.credentials.stateHash, hashBeforeDrop, 'Reconnect restores exact hash');
  assert.equal(reconn.data.credentials.room.players[1].connected, true);

  // Now P2 drops and stays gone past reconnect window -> opponent chooses AI takeover
  mgr.leaveOrDisconnect('p2-sock-new', code, false);
  await sleep(160);
  assert.equal(disconnectExpiredFired, true, 'Disconnect expiry callback must fire');

  const snapPaused = mgr.getRoomSnapshot(code);
  assert.equal(snapPaused?.room.disconnectChoicePending, true);

  const aiChoice = mgr.resolveDisconnectChoice('p1-sock', code, 'ai_takeover');
  assert.equal(aiChoice.ok, true);
  assert.equal(aiChoice.data.room.players[1].isAi, true);

  // If it's AI's turn (turn === 1), AI will fire automatically; if P1 kept turn, fire a miss first
  if (aiChoice.data.state?.turn === 0) {
    mgr.submitShot('p1-sock', code, { strikerX: 220, angle: -Math.PI / 2, power: 0.45 });
  }
  await sleep(160);
  assert.equal(aiShotFired, true, 'AI takeover must automatically execute a legal shot');

  mgr.disposeAll();
}

async function main(): Promise<void> {
  await runSuite1ValidationHashReadyResetAndRematch();
  await runSuite2ShotTimeoutPassesTurn();
  await runSuite3ReconnectAndAiTakeover();
  console.log(
    'CARROM_SERVER_TESTS_PASSED (3/3 suites: validation+hash+readyReset+rematch, 45s timeout pass-turn, reconnect+AI takeover)',
  );
}

void main();
