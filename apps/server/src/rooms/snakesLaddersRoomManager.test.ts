import assert from 'node:assert/strict';
import { computeSnakesLaddersHash } from '@gram-bangla/shared/snakes-ladders';
import { RoomRegistry } from './roomRegistry.js';
import { SnakesLaddersRoomManager } from './snakesLaddersRoomManager.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runSuite1LobbySettingsValidationAndRematch(): Promise<void> {
  const registry = new RoomRegistry();
  const mgr = new SnakesLaddersRoomManager({ registry, turnTimeoutMs: 10_000 });

  const c1 = mgr.createRoom('s1', 'মিম');
  assert.equal(c1.ok, true);
  const code = c1.data.room.code;
  assert.equal(registry.getGameType(code), 'snakes-ladders');

  const j2 = mgr.joinRoom('s2', code, 'আরিফ');
  assert.equal(j2.ok, true);

  // Ready toggle + settings reset ready
  assert.equal(mgr.toggleReady('s1', code).ok, true);
  assert.equal(mgr.toggleReady('s2', code).ok, true);

  assert.equal(mgr.updateSettings('s2', code, { fillWithAi: true }).ok, false, 'Non-host blocked');
  const upd = mgr.updateSettings('s1', code, { requireSixToStart: true });
  assert.equal(upd.ok, true);
  assert.equal(upd.data.readyReset, true);
  assert.equal(upd.data.room.players.every((p) => !p.ready), true);

  // Ready up and start
  mgr.toggleReady('s1', code);
  mgr.toggleReady('s2', code);
  const started = mgr.startMatch('s1', code, 5555);
  assert.equal(started.ok, true);
  assert.equal(started.data.state.currentTurn, 0);

  // Out-of-turn roll rejected
  const oot = mgr.rollDice('s2', code);
  assert.equal(oot.ok, false, 'Out-of-turn roll must be rejected');

  // Valid roll by P1
  const r1 = mgr.rollDice('s1', code);
  assert.equal(r1.ok, true);
  assert.ok(r1.data.roll.dice >= 1 && r1.data.roll.dice <= 6);

  // Quick chat validation
  assert.equal(mgr.validateQuickChat('s1', code, 'nice_ladder').ok, true);
  assert.equal(mgr.validateQuickChat('s1', code, 'invalid_chat').ok, false);

  mgr.disposeAll();
}

async function runSuite2TimeoutAutoRollAndFillWithAi(): Promise<void> {
  let autoRolled = false;
  const mgr = new SnakesLaddersRoomManager({
    turnTimeoutMs: 110,
    aiActionDelayMs: 40,
    callbacks: {
      onRolled: (_code, payload) => {
        if (payload.auto) autoRolled = true;
      },
    },
  });

  const c1 = mgr.createRoom('h1', 'রানা');
  assert.equal(c1.ok, true);
  const code = c1.data.room.code;
  mgr.joinRoom('g1', code, 'সুমনা');
  mgr.updateSettings('h1', code, { fillWithAi: true });
  mgr.toggleReady('h1', code);
  mgr.toggleReady('g1', code);
  const started = mgr.startMatch('h1', code, 1234);
  assert.equal(started.ok, true);
  assert.equal(started.data.state.players.length, 4, 'fillWithAi pads room to 4 players');

  await sleep(180);
  assert.equal(autoRolled, true, 'Turn timeout must auto-roll for idle player');
  mgr.disposeAll();
}

async function runSuite3ReconnectAndAiTakeover(): Promise<void> {
  let takeoverSyncFired = false;
  const mgr = new SnakesLaddersRoomManager({
    turnTimeoutMs: 10_000,
    reconnectWindowMs: 90,
    aiActionDelayMs: 40,
    callbacks: {
      onStateSync: (_code, payload) => {
        if (payload.room.players.some((p) => p.aiTakeover)) {
          takeoverSyncFired = true;
        }
      },
    },
  });

  const c1 = mgr.createRoom('p1', 'নিলয়');
  assert.equal(c1.ok, true);
  const code = c1.data.room.code;
  const j2 = mgr.joinRoom('p2', code, 'তানহা');
  assert.equal(j2.ok, true);
  const p2Token = j2.data.credentials.reconnectToken;

  mgr.toggleReady('p1', code);
  mgr.toggleReady('p2', code);
  mgr.startMatch('p1', code, 7777);

  const r1 = mgr.rollDice('p1', code);
  assert.equal(r1.ok, true);
  const hashBefore = computeSnakesLaddersHash(r1.data.state);

  // P2 disconnects & reconnects in time -> exact state restored
  mgr.leaveOrDisconnect('p2', code, false);
  const reconn = mgr.reconnectPlayer('p2-new', code, p2Token);
  assert.equal(reconn.ok, true);
  assert.equal(computeSnakesLaddersHash(reconn.data.credentials.state!), hashBefore);

  // P2 disconnects past window -> AI takes over
  mgr.leaveOrDisconnect('p2-new', code, false);
  await sleep(150);
  assert.equal(takeoverSyncFired, true, 'AI must take over after reconnect window expires');

  mgr.disposeAll();
}

async function main(): Promise<void> {
  await runSuite1LobbySettingsValidationAndRematch();
  await runSuite2TimeoutAutoRollAndFillWithAi();
  await runSuite3ReconnectAndAiTakeover();
  console.log(
    'SNAKES_LADDERS_SERVER_TESTS_PASSED (3/3 suites: lobby+settings+validation, timeout+fillWithAi, reconnect+AI takeover)',
  );
}

void main();
