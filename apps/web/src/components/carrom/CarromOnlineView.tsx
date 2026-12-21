import {
  CARROM_QUICK_CHAT_PRESETS,
  type CarromDisconnectDecision,
  type CarromMatchStartPayload,
  type CarromOnlineSettings,
  type CarromQuickChatMessage,
  type CarromQuickChatPresetId,
  type CarromRoomState,
  type CarromSessionCredentials,
  type CarromShotResultPayload,
  type CarromStateSyncPayload,
  type CarromTotalBoardsOption,
  type CarromTurnTimeoutPayload,
} from '@gram-bangla/shared';
import {
  CARROM_CONFIG as CFG,
  CARROM_QUEEN_STATUS_LABELS_BN,
  applyCarromShot,
  computeCarromStateHash,
  getBaselineY,
  setStrikerX,
  stepWithAccumulator,
  type CarromEvent,
  type CarromPhase,
  type CarromPlayerIndex,
  type CarromQueenStatus,
  type CarromState,
} from '@gram-bangla/shared/carrom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { CarromAudio } from '../../games/carrom/audio';
import {
  createCarromSocket,
  emitWithAck,
  type CarromSocket,
} from '../../games/carrom/online/socketClient';
import {
  buildCarromBoardTexture,
  createCarromEffects,
  renderCarromFrame,
  spawnCarromParticles,
  updateCarromEffects,
  type CarromAimGuide,
} from '../../games/carrom/renderer';

interface CarromOnlineViewProps {
  initialRoomCode?: string;
  onBackToOffline: () => void;
  onBackHome: () => void;
}

interface StoredCarromSession {
  code: string;
  selfId: string;
  reconnectToken: string;
  displayName: string;
}

interface PendingShotSync {
  finalState: CarromState;
  stateHash: string;
  room: CarromRoomState;
}

interface PointerInteraction {
  mode: 'none' | 'slide' | 'aim';
  pointerId: number | null;
  aim: CarromAimGuide | null;
}

interface CarromOnlineHud {
  phase: CarromPhase;
  boardNumber: number;
  totalBoards: 1 | 3;
  turn: CarromPlayerIndex;
  scores: [number, number];
  boardScores: [number, number];
  boardsWon: [number, number];
  whiteLeft: number;
  blackLeft: number;
  queenStatus: CarromQueenStatus;
  strikerX: number;
  shotCount: number;
  hash: string;
  animating: boolean;
  lastMessageBn: string | null;
  lastFoulBn: string | null;
  lastBoardWinner: CarromPlayerIndex | 'draw' | null;
}

const SESSION_KEY = 'gram_bangla_carrom_session';
const NAME_STORAGE_KEY = 'gram_bangla_guest_name';

export function loadStoredCarromSession(): StoredCarromSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<StoredCarromSession>;
    if (
      typeof p.code === 'string' &&
      typeof p.selfId === 'string' &&
      typeof p.reconnectToken === 'string' &&
      p.code.length === 6 &&
      p.reconnectToken.length >= 16
    ) {
      return {
        code: p.code,
        selfId: p.selfId,
        reconnectToken: p.reconnectToken,
        displayName: typeof p.displayName === 'string' ? p.displayName : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(s: StoredCarromSession): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    window.sessionStorage.setItem(NAME_STORAGE_KEY, s.displayName);
  } catch {
    // ignore
  }
}

function clearSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

function loadSavedGuestName(): string {
  try {
    return window.sessionStorage.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function syncRoomUrl(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('game', 'carrom');
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('game');
      url.searchParams.delete('room');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // ignore
  }
}

function formatSignedBangla(n: number): string {
  if (n < 0) return `-${toBanglaDigits(Math.abs(n))}`;
  return toBanglaDigits(n);
}

function extractOnlineHud(m: CarromState, hashOverride?: string): CarromOnlineHud {
  let whiteLeft = 0;
  let blackLeft = 0;
  for (const c of m.coins) {
    if (c.pocketed) continue;
    if (c.kind === 'white') whiteLeft += 1;
    else if (c.kind === 'black') blackLeft += 1;
  }
  return {
    phase: m.phase,
    boardNumber: m.boardNumber,
    totalBoards: m.totalBoards,
    turn: m.turn,
    scores: [m.scores[0], m.scores[1]],
    boardScores: [m.boardScores[0], m.boardScores[1]],
    boardsWon: [m.boardsWon[0], m.boardsWon[1]],
    whiteLeft,
    blackLeft,
    queenStatus: m.queenStatus,
    strikerX: Math.round(m.striker.x),
    shotCount: m.shotCount,
    hash: hashOverride ?? computeCarromStateHash(m),
    animating: m.phase === 'simulating',
    lastMessageBn: m.lastMessageBn,
    lastFoulBn: m.lastFoulBn,
    lastBoardWinner: m.lastBoardWinner,
  };
}

export function CarromOnlineView({
  initialRoomCode,
  onBackToOffline,
  onBackHome,
}: CarromOnlineViewProps) {
  const normalizedInitialCode = (initialRoomCode ?? '').trim().toUpperCase().slice(0, 6);

  const socketRef = useRef<CarromSocket | null>(null);
  const sessionRef = useRef<StoredCarromSession | null>(loadStoredCarromSession());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardTexRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<CarromAudio>(new CarromAudio());
  const fxRef = useRef(createCarromEffects());
  const accumulatorRef = useRef(0);
  const matchRef = useRef<CarromState | null>(null);
  const pendingShotRef = useRef<PendingShotSync | null>(null);
  const shotStartedAtRef = useRef<number>(0);
  const lastPhysicsWallMsRef = useRef<number>(0);
  const chatTimerRef = useRef<number | null>(null);

  const pointerRef = useRef<PointerInteraction>({
    mode: 'none',
    pointerId: null,
    aim: null,
  });

  const [connState, setConnState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [entryTab, setEntryTab] = useState<'create' | 'join'>(
    normalizedInitialCode.length > 0 ? 'join' : 'create',
  );
  const [displayName, setDisplayName] = useState<string>(() => loadSavedGuestName());
  const [joinCode, setJoinCode] = useState<string>(normalizedInitialCode);

  const [selfId, setSelfId] = useState<string>('');
  const [room, setRoom] = useState<CarromRoomState | null>(null);
  const [hud, setHud] = useState<CarromOnlineHud | null>(null);
  const [livePowerPct, setLivePowerPct] = useState<number>(0);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [confirmResign, setConfirmResign] = useState<boolean>(false);
  const [shotSecondsLeft, setShotSecondsLeft] = useState<number | null>(null);
  const [activeChatBubble, setActiveChatBubble] = useState<CarromQuickChatMessage | null>(null);
  const [recentChats, setRecentChats] = useState<CarromQuickChatMessage[]>([]);
  const [resyncCount, setResyncCount] = useState<number>(0);

  const [errorBn, setErrorBn] = useState<string | null>(null);
  const [noticeBn, setNoticeBn] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  const selfPlayer = useMemo(
    () => room?.players.find((p) => p.id === selfId) ?? null,
    [room, selfId],
  );
  const opponentPlayer = useMemo(
    () => room?.players.find((p) => p.id !== selfId) ?? null,
    [room, selfId],
  );
  const isHost = Boolean(room && selfId && room.hostId === selfId);
  const selfTurnIndex: CarromPlayerIndex | null = selfPlayer
    ? selfPlayer.playerNumber === 1
      ? 0
      : 1
    : null;
  // Player 2 (black / top baseline) gets 180° rotated view so their baseline sits at bottom!
  const isRotated = selfTurnIndex === 1;
  const isRotatedRef = useRef(isRotated);
  isRotatedRef.current = isRotated;

  const syncHudFromMatch = useCallback((m: CarromState | null, hashOverride?: string) => {
    if (!m) {
      setHud(null);
      return;
    }
    setHud(extractOnlineHud(m, hashOverride));
  }, []);

  const handleEvents = useCallback((events: CarromEvent[]) => {
    const audio = audioRef.current;
    const fx = fxRef.current;
    for (const ev of events) {
      switch (ev.type) {
        case 'strike':
          audio.playStrike(ev.power);
          spawnCarromParticles(fx, ev.x, ev.y, '#fde68a', 6);
          break;
        case 'coin_hit':
          audio.playCoinHit(ev.intensity);
          spawnCarromParticles(fx, ev.x, ev.y, '#fef3c7', 5);
          break;
        case 'cushion_hit':
          audio.playCushionHit(ev.intensity);
          break;
        case 'pocket':
          if (ev.kind === 'striker') {
            audio.playFoul();
            spawnCarromParticles(fx, ev.x, ev.y, '#ef4444', 12);
          } else if (ev.kind === 'queen') {
            audio.playPocket(true);
            spawnCarromParticles(fx, ev.x, ev.y, '#fb7185', 16);
          } else {
            audio.playPocket(false);
            spawnCarromParticles(
              fx,
              ev.x,
              ev.y,
              ev.kind === 'white' ? '#fef9c3' : '#94a3b8',
              10,
            );
          }
          break;
        case 'foul':
        case 'queen_returned':
          audio.playFoul();
          break;
        case 'queen_covered':
        case 'board_won':
        case 'match_won':
          audio.playWinChord();
          break;
        case 'queen_pocketed':
          break;
      }
    }
  }, []);

  const applyCredentials = useCallback(
    (creds: CarromSessionCredentials, nameHint: string) => {
      const stored: StoredCarromSession = {
        code: creds.room.code,
        selfId: creds.selfId,
        reconnectToken: creds.reconnectToken,
        displayName:
          nameHint || creds.room.players.find((p) => p.id === creds.selfId)?.name || '',
      };
      sessionRef.current = stored;
      saveSession(stored);
      syncRoomUrl(creds.room.code);

      setSelfId(creds.selfId);
      setRoom(creds.room);
      pendingShotRef.current = null;
      accumulatorRef.current = 0;
      pointerRef.current = { mode: 'none', pointerId: null, aim: null };
      setLivePowerPct(0);
      setConfirmResign(false);
      setErrorBn(null);

      if (creds.state) {
        matchRef.current = structuredClone(creds.state);
        syncHudFromMatch(matchRef.current, creds.stateHash ?? undefined);
      } else {
        matchRef.current = null;
        syncHudFromMatch(null);
      }
    },
    [syncHudFromMatch],
  );

  // Socket lifecycle + auto-reconnect
  useEffect(() => {
    let disposed = false;
    const socket = createCarromSocket();
    socketRef.current = socket;

    const attemptReconnect = async () => {
      const saved = sessionRef.current;
      if (!saved || disposed) return;
      if (normalizedInitialCode && normalizedInitialCode !== saved.code) return;

      const res = await emitWithAck<CarromSessionCredentials>((ack) =>
        socket.emit('cr:reconnect', { code: saved.code, reconnectToken: saved.reconnectToken }, ack),
      );
      if (disposed) return;
      if (res.ok) {
        applyCredentials(res.data, saved.displayName);
        setNoticeBn('🔄 আপনার আগের আসনে পুনরায় সংযুক্ত হয়েছে!');
      } else if (!res.error.includes('সময়মতো সাড়া')) {
        sessionRef.current = null;
        clearSession();
      }
    };

    socket.on('connect', () => {
      if (disposed) return;
      setConnState('connected');
      setErrorBn((prev) => (prev && prev.includes('সার্ভারের সাথে সংযোগ') ? null : prev));
      void attemptReconnect();
    });

    socket.on('connect_error', () => {
      if (disposed) return;
      setConnState('error');
      setErrorBn('সার্ভারের সাথে সংযোগ করা যাচ্ছে না। সার্ভার চালু আছে কিনা যাচাই করুন।');
    });

    socket.on('disconnect', () => {
      if (disposed) return;
      setConnState('connecting');
      setNoticeBn('⚠️ সংযোগ বিচ্ছিন্ন হয়েছে — পুনরায় সংযুক্ত হওয়ার চেষ্টা চলছে...');
    });

    socket.on('cr:room_updated', ({ room: updated, noticeBn: msg }) => {
      if (disposed) return;
      setRoom(updated);
      if (msg) setNoticeBn(msg);
    });

    socket.on('cr:match_started', (payload: CarromMatchStartPayload) => {
      if (disposed) return;
      pendingShotRef.current = null;
      accumulatorRef.current = 0;
      pointerRef.current = { mode: 'none', pointerId: null, aim: null };
      setLivePowerPct(0);
      setConfirmResign(false);
      setErrorBn(null);
      setRoom(payload.room);
      matchRef.current = structuredClone(payload.state);
      syncHudFromMatch(matchRef.current, payload.stateHash);
      setNoticeBn(`🎯 ক্যারাম শুরু হয়েছে! প্রথম ব্রেক ${payload.firstPlayerName}-এর।`);
    });

    socket.on('cr:shot_result', (payload: CarromShotResultPayload) => {
      if (disposed) return;
      if (pendingShotRef.current) {
        matchRef.current = structuredClone(pendingShotRef.current.finalState);
        pendingShotRef.current = null;
      }

      if (!matchRef.current || matchRef.current.phase !== 'place_and_aim') {
        matchRef.current = structuredClone(payload.finalState);
        setRoom(payload.room);
        syncHudFromMatch(matchRef.current, payload.stateHash);
        if (payload.noticeBn) setNoticeBn(payload.noticeBn);
        return;
      }

      const now = Date.now();
      accumulatorRef.current = 0;
      shotStartedAtRef.current = now;
      lastPhysicsWallMsRef.current = now;
      pointerRef.current = { mode: 'none', pointerId: null, aim: null };
      setLivePowerPct(0);

      pendingShotRef.current = {
        finalState: structuredClone(payload.finalState),
        stateHash: payload.stateHash,
        room: payload.room,
      };
      const strikeEvents = applyCarromShot(matchRef.current, payload.shot);
      handleEvents(strikeEvents);
      syncHudFromMatch(matchRef.current);
      if (payload.noticeBn) setNoticeBn(payload.noticeBn);
    });

    socket.on('cr:turn_timeout', (payload: CarromTurnTimeoutPayload) => {
      if (disposed) return;
      pendingShotRef.current = null;
      accumulatorRef.current = 0;
      pointerRef.current = { mode: 'none', pointerId: null, aim: null };
      setLivePowerPct(0);
      setRoom(payload.room);
      matchRef.current = structuredClone(payload.state);
      syncHudFromMatch(matchRef.current, payload.stateHash);
      setNoticeBn(payload.noticeBn);
    });

    socket.on('cr:timer_warning', ({ room: updated, noticeBn: msg }) => {
      if (disposed) return;
      setRoom(updated);
      setNoticeBn(msg);
    });

    socket.on('cr:disconnect_expired', ({ room: updated, noticeBn: msg }) => {
      if (disposed) return;
      setRoom(updated);
      setNoticeBn(msg);
    });

    socket.on('cr:state_sync', (payload: CarromStateSyncPayload) => {
      if (disposed) return;
      pendingShotRef.current = null;
      accumulatorRef.current = 0;
      pointerRef.current = { mode: 'none', pointerId: null, aim: null };
      setLivePowerPct(0);
      setRoom(payload.room);
      if (payload.state) {
        matchRef.current = structuredClone(payload.state);
        syncHudFromMatch(matchRef.current, payload.stateHash ?? undefined);
      }
      if (payload.noticeBn) setNoticeBn(payload.noticeBn);
    });

    socket.on('cr:quick_chat', (msg) => {
      if (disposed) return;
      setActiveChatBubble(msg);
      setRecentChats((prev) => [msg, ...prev].slice(0, 3));
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      chatTimerRef.current = window.setTimeout(() => {
        chatTimerRef.current = null;
        setActiveChatBubble((cur) => (cur?.id === msg.id ? null : cur));
      }, 3600);
    });

    socket.on('cr:closed', ({ reasonBn }) => {
      if (disposed) return;
      pendingShotRef.current = null;
      sessionRef.current = null;
      clearSession();
      syncRoomUrl(null);
      setRoom(null);
      matchRef.current = null;
      syncHudFromMatch(null);
      setErrorBn(reasonBn);
    });

    socket.connect();

    return () => {
      disposed = true;
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyCredentials, handleEvents, normalizedInitialCode, syncHudFromMatch]);

  // Deterministic animation & rendering loop (rAF + wall-clock background pump so inactive tabs never stall)
  const inMatch = Boolean(room && (room.status === 'started' || room.status === 'finished'));
  useEffect(() => {
    if (!inMatch) return;
    if (!boardTexRef.current) {
      boardTexRef.current = buildCarromBoardTexture();
    }

    const finalizePendingShot = (match: CarromState, forceSnap: boolean) => {
      const pending = pendingShotRef.current;
      if (pending) {
        const localHash = computeCarromStateHash(match);
        if (forceSnap || localHash !== pending.stateHash) {
          matchRef.current = structuredClone(pending.finalState);
          if (!forceSnap) {
            setResyncCount((c) => c + 1);
          }
        }
        setRoom(pending.room);
        pendingShotRef.current = null;
        accumulatorRef.current = 0;
        syncHudFromMatch(matchRef.current, pending.stateHash);
      } else {
        syncHudFromMatch(match);
      }
    };

    const advanceSimulationByWallClock = (nowMs: number) => {
      const match = matchRef.current;
      if (!match) return;
      if (match.phase !== 'simulating') {
        lastPhysicsWallMsRef.current = nowMs;
        return;
      }

      if (!lastPhysicsWallMsRef.current) {
        lastPhysicsWallMsRef.current = nowMs;
        return;
      }

      let remaining = Math.min(0.45, Math.max(0, (nowMs - lastPhysicsWallMsRef.current) / 1000));
      lastPhysicsWallMsRef.current = nowMs;

      while (remaining > 1e-6 && match.phase === 'simulating') {
        const slice = Math.min(CFG.MAX_FRAME_DT, remaining);
        remaining -= slice;
        const res = stepWithAccumulator(match, slice, accumulatorRef.current);
        accumulatorRef.current = res.accumulator;
        if (res.events.length > 0) {
          handleEvents(res.events);
        }
      }

      if (match.phase !== 'simulating') {
        finalizePendingShot(match, false);
        return;
      }

      // Hard wall-clock safety ceiling (5.5s) so no client can ever stay stuck animating
      if (
        pendingShotRef.current &&
        shotStartedAtRef.current > 0 &&
        nowMs - shotStartedAtRef.current >= 5500
      ) {
        finalizePendingShot(match, true);
      }
    };

    const renderCurrentFrame = () => {
      const canvas = canvasRef.current;
      const tex = boardTexRef.current;
      const match = matchRef.current;
      if (!canvas || !tex || !match) return;
      renderCarromFrame(
        canvas,
        tex,
        match,
        fxRef.current,
        pointerRef.current.aim,
        isRotatedRef.current,
      );
    };

    let rafId = 0;
    let lastRenderTs = 0;

    const tick = (ts: number) => {
      if (!lastRenderTs) lastRenderTs = ts;
      const visualDt = Math.min(CFG.MAX_FRAME_DT, Math.max(0, (ts - lastRenderTs) / 1000));
      lastRenderTs = ts;

      advanceSimulationByWallClock(Date.now());
      updateCarromEffects(fxRef.current, visualDt);
      renderCurrentFrame();

      rafId = window.requestAnimationFrame(tick);
    };

    const bgPumpId = window.setInterval(() => {
      const match = matchRef.current;
      if (!match || match.phase !== 'simulating') return;
      const now = Date.now();
      if (now - lastPhysicsWallMsRef.current >= 45) {
        advanceSimulationByWallClock(now);
        renderCurrentFrame();
      }
    }, 60);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        advanceSimulationByWallClock(Date.now());
        renderCurrentFrame();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(bgPumpId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [handleEvents, inMatch, syncHudFromMatch]);

  // 45-second shot countdown display
  useEffect(() => {
    if (!room || room.status !== 'started' || !room.shotDeadlineMs || room.disconnectChoicePending) {
      setShotSecondsLeft(null);
      return;
    }
    const update = () => {
      setShotSecondsLeft(Math.max(0, Math.ceil((room.shotDeadlineMs! - Date.now()) / 1000)));
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [room]);

  const isYourTurn = Boolean(
    room &&
      room.status === 'started' &&
      !room.disconnectChoicePending &&
      hud &&
      hud.phase === 'place_and_aim' &&
      !hud.animating &&
      selfTurnIndex !== null &&
      hud.turn === selfTurnIndex &&
      !selfPlayer?.isAi,
  );

  // Convert screen pointer coordinates into logical 720x720 board space (accounting for P2 180° rotation!)
  const toBoardPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: CFG.CENTER, y: CFG.CENTER };
    const rect = canvas.getBoundingClientRect();
    const screenX = ((clientX - rect.left) / rect.width) * CFG.BOARD_SIZE;
    const screenY = ((clientY - rect.top) / rect.height) * CFG.BOARD_SIZE;
    if (isRotatedRef.current) {
      return {
        x: CFG.BOARD_SIZE - screenX,
        y: CFG.BOARD_SIZE - screenY,
      };
    }
    return { x: screenX, y: screenY };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    audioRef.current.unlock();
    const match = matchRef.current;
    if (!isYourTurn || !match || match.phase !== 'place_and_aim') return;

    const pt = toBoardPoint(e.clientX, e.clientY);
    const s = match.striker;
    const distToStriker = Math.hypot(pt.x - s.x, pt.y - s.y);
    const baselineY = getBaselineY(match.turn);

    if (distToStriker <= CFG.STRIKER_RADIUS + 34) {
      pointerRef.current = { mode: 'aim', pointerId: e.pointerId, aim: null };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (
      Math.abs(pt.y - baselineY) <= 44 &&
      pt.x >= CFG.BASELINE_X_MIN - 28 &&
      pt.x <= CFG.BASELINE_X_MAX + 28
    ) {
      setStrikerX(match, pt.x);
      syncHudFromMatch(match);
      pointerRef.current = { mode: 'slide', pointerId: e.pointerId, aim: null };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = pointerRef.current;
    if (inter.mode === 'none' || inter.pointerId !== e.pointerId) return;
    const match = matchRef.current;
    if (!match || match.phase !== 'place_and_aim') return;

    const pt = toBoardPoint(e.clientX, e.clientY);

    if (inter.mode === 'slide') {
      setStrikerX(match, pt.x);
      syncHudFromMatch(match);
      return;
    }

    if (inter.mode === 'aim') {
      const s = match.striker;
      const dx = s.x - pt.x;
      const dy = s.y - pt.y;
      const dist = Math.hypot(dx, dy);

      if (dist < CFG.MIN_DRAG_DIST) {
        inter.aim = null;
        setLivePowerPct(0);
      } else {
        const clampedDist = Math.min(CFG.MAX_DRAG_DIST, dist);
        const power = Math.max(
          CFG.MIN_SHOT_POWER,
          Math.min(CFG.MAX_SHOT_POWER, clampedDist / CFG.MAX_DRAG_DIST),
        );
        inter.aim = {
          angle: Math.atan2(dy, dx),
          power,
          dragDist: clampedDist,
        };
        setLivePowerPct(Math.round(power * 100));
      }
    }
  };

  const handlePointerUp = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = pointerRef.current;
    if (inter.mode === 'none' || inter.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const aim = inter.aim;
    pointerRef.current = { mode: 'none', pointerId: null, aim: null };
    setLivePowerPct(0);

    if (inter.mode !== 'aim' || !aim) return;
    const socket = socketRef.current;
    const match = matchRef.current;
    if (!socket || !room || !match || match.phase !== 'place_and_aim') return;

    setErrorBn(null);
    const res = await emitWithAck<{ stateHash: string }>((ack) =>
      socket.emit(
        'cr:shoot',
        {
          code: room.code,
          shot: {
            strikerX: match.striker.x,
            angle: aim.angle,
            power: aim.power,
          },
        },
        ack,
      ),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const match = matchRef.current;
    if (!isYourTurn || !match) return;
    const visualVal = Number(e.target.value);
    // Invert slider for Player 2 so dragging right always moves striker right on their rotated screen!
    const logicalX = isRotated
      ? CFG.BASELINE_X_MIN + CFG.BASELINE_X_MAX - visualVal
      : visualVal;
    setStrikerX(match, logicalX);
    syncHudFromMatch(match);
  };

  const handleCreateRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<CarromSessionCredentials>((ack) =>
      socket.emit('cr:create', { displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('ক্যারাম রুম তৈরি হয়েছে! কোড বা লিংক বন্ধুকে পাঠান।');
  };

  const handleJoinRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<CarromSessionCredentials>((ack) =>
      socket.emit('cr:join', { code: joinCode.trim().toUpperCase(), displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('রুমে সফলভাবে যোগ দিয়েছেন!');
  };

  const handleToggleReady = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ room: CarromRoomState }>((ack) =>
      socket.emit('cr:toggle_ready', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleUpdateSettings = async (patch: Partial<CarromOnlineSettings>) => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setErrorBn(null);
    const res = await emitWithAck<{ room: CarromRoomState }>((ack) =>
      socket.emit('cr:update_settings', { code: room.code, settings: patch }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleStartMatch = async () => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ matchStart: CarromMatchStartPayload }>((ack) =>
      socket.emit('cr:start', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleNextBoard = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    const res = await emitWithAck<{ room: CarromRoomState }>((ack) =>
      socket.emit('cr:next_board', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleResign = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setConfirmResign(false);
    setBusyAction(true);
    const res = await emitWithAck<{ room: CarromRoomState }>((ack) =>
      socket.emit('cr:resign', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleRequestRematch = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ room: CarromRoomState; started: boolean }>((ack) =>
      socket.emit('cr:request_rematch', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleDisconnectDecision = async (decision: CarromDisconnectDecision) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ room: CarromRoomState }>((ack) =>
      socket.emit('cr:resolve_disconnect', { code: room.code, decision }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleQuickChat = async (presetId: CarromQuickChatPresetId) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    const res = await emitWithAck<{ sent: true }>((ack) =>
      socket.emit('cr:quick_chat', { code: room.code, presetId }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleLeaveRoom = async () => {
    const socket = socketRef.current;
    const code = room?.code;
    pendingShotRef.current = null;
    sessionRef.current = null;
    clearSession();
    syncRoomUrl(null);
    if (socket && code) {
      await emitWithAck<{ left: true }>((ack) => socket.emit('cr:leave', { code }, ack));
    }
    setRoom(null);
    matchRef.current = null;
    syncHudFromMatch(null);
    setNoticeBn(null);
    setErrorBn(null);
  };

  const handleCopy = async (kind: 'code' | 'link') => {
    if (!room) return;
    const url = new URL(window.location.href);
    url.search = `?room=${room.code}`;
    const value = kind === 'code' ? room.code : url.toString();
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 1600);
    } catch {
      setErrorBn('কপি করা যায়নি, হাতে লিখে শেয়ার করুন।');
    }
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      audioRef.current.enabled = next;
      return next;
    });
  };

  // =========================================================================
  // VIEW 1: Live Authoritative Online Carrom Match
  // =========================================================================
  if (room && hud && (room.status === 'started' || room.status === 'finished')) {
    const p1 = room.players[0];
    const p2 = room.players[1];
    const selfRequestedRematch = room.rematchRequestedBy.includes(selfId);
    const oppRequestedRematch = Boolean(
      opponentPlayer && room.rematchRequestedBy.includes(opponentPlayer.id),
    );
    const winnerPlayer =
      room.winnerIndex === 0 ? p1 : room.winnerIndex === 1 ? p2 : null;

    const sliderValue = isRotated
      ? CFG.BASELINE_X_MIN + CFG.BASELINE_X_MAX - hud.strikerX
      : hud.strikerX;

    const queenPillColor =
      hud.queenStatus === 'covered'
        ? 'bg-paddy-100 text-paddy-900 border-paddy-400'
        : hud.queenStatus === 'pending_cover'
          ? 'bg-rose-100 text-rose-800 border-rose-400 animate-pulse'
          : hud.queenStatus === 'returned'
            ? 'bg-marigold-100 text-soil-900 border-marigold-400'
            : 'bg-cream-100 text-soil-800 border-cream-200';

    return (
      <div
        data-testid="cr-online-stage"
        data-scores={`${hud.scores[0]}-${hud.scores[1]}`}
        data-boards-won={`${hud.boardsWon[0]}-${hud.boardsWon[1]}`}
        data-board={hud.boardNumber}
        data-turn={hud.turn}
        data-phase={hud.phase}
        data-coins-left={`${hud.whiteLeft}-${hud.blackLeft}`}
        data-queen={hud.queenStatus}
        data-hash={hud.hash}
        data-shots={hud.shotCount}
        data-striker-x={hud.strikerX}
        data-rotated={isRotated ? 'true' : 'false'}
        data-animating={hud.animating ? 'true' : 'false'}
        data-resyncs={resyncCount}
        className="space-y-2.5 p-2.5 sm:p-4"
      >
        {/* Top Online Match Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paddy-200 bg-paddy-50/70 px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-paddy-800 px-2 py-0.5 font-mono font-extrabold text-white">
              রুম: {room.code}
            </span>
            <span className="font-bold text-paddy-900">
              বোর্ড {toBanglaDigits(hud.boardNumber)}/{toBanglaDigits(hud.totalBoards)}
            </span>
            <span
              data-testid="cr-online-queen-status"
              className={`rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${queenPillColor}`}
            >
              👑 রানি: {CARROM_QUEEN_STATUS_LABELS_BN[hud.queenStatus]}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {shotSecondsLeft !== null && room.status === 'started' && (
              <span
                data-testid="cr-online-timer"
                className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                  room.shotWarningActive || shotSecondsLeft <= 15
                    ? 'animate-pulse bg-terracotta-600 text-white'
                    : 'bg-white text-paddy-900'
                }`}
              >
                ⏱ {toBanglaDigits(shotSecondsLeft)} সে.
              </span>
            )}
            <button
              type="button"
              onClick={toggleSound}
              className="cursor-pointer rounded-lg border border-cream-200 bg-white px-2 py-1 text-[11px] font-bold text-soil-700"
            >
              {soundEnabled ? '🔊 শব্দ' : '🔇 মিউট'}
            </button>
            <button
              type="button"
              data-testid="cr-online-leave-btn"
              onClick={() => void handleLeaveRoom()}
              className="cursor-pointer rounded-lg border border-terracotta-500/30 bg-white px-2.5 py-1 text-[11px] font-bold text-terracotta-700 hover:bg-terracotta-100"
            >
              রুম ছাড়ুন
            </button>
          </div>
        </div>

        {/* 2 Player Scoreboard */}
        <div className="grid grid-cols-2 gap-2">
          {[
            {
              idx: 0 as const,
              player: p1,
              score: hud.scores[0],
              boards: hud.boardsWon[0],
              left: hud.whiteLeft,
              dotClass: 'border-[#a68c5e] bg-[#fbf6e8]',
              colorLabel: 'সাদা',
            },
            {
              idx: 1 as const,
              player: p2,
              score: hud.scores[1],
              boards: hud.boardsWon[1],
              left: hud.blackLeft,
              dotClass: 'border-soil-900 bg-[#252930]',
              colorLabel: 'কালো',
            },
          ].map((c) => {
            const isTurn = room.status === 'started' && hud.turn === c.idx;
            const isSelf = c.player?.id === selfId;
            return (
              <div
                key={c.idx}
                className={`rounded-2xl border px-3 py-2 transition ${
                  isTurn
                    ? 'border-paddy-700 bg-white ring-2 ring-paddy-500/30'
                    : 'border-cream-200 bg-white/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${c.dotClass}`} />
                    <span className="truncate text-xs font-extrabold text-soil-900">
                      {c.player?.name ?? ''} ({c.colorLabel}) {isSelf ? '• আপনি' : ''}
                      {c.player?.aiTakeover ? ' 🤖' : ''}
                    </span>
                  </div>
                  {isTurn && (
                    <span
                      data-testid={isSelf ? 'cr-your-turn-badge' : 'cr-opp-turn-badge'}
                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold text-white ${
                        isSelf ? 'animate-pulse bg-paddy-800' : 'bg-soil-700'
                      }`}
                    >
                      {isSelf ? 'আপনার শট!' : 'শট'}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between text-xs font-semibold text-soil-600">
                  <span>
                    স্কোর:{' '}
                    <strong className="font-display text-sm text-paddy-950">
                      {formatSignedBangla(c.score)}
                    </strong>
                  </span>
                  <span>
                    বাকি: {toBanglaDigits(c.left)}/৯ • বোর্ড: {toBanglaDigits(c.boards)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {errorBn && (
          <div className="rounded-xl border border-terracotta-500/40 bg-terracotta-100 px-3 py-1.5 text-xs font-bold text-terracotta-700">
            ⚠️ {errorBn}
          </div>
        )}
        {(hud.lastFoulBn || noticeBn) && (
          <div
            data-testid="cr-online-notice"
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
              hud.lastFoulBn
                ? 'border-terracotta-500/50 bg-terracotta-100 text-terracotta-700'
                : 'border-marigold-400/50 bg-marigold-100/80 text-soil-900'
            }`}
          >
            {hud.lastFoulBn ? `⚠️ ${hud.lastFoulBn}` : noticeBn}
          </div>
        )}

        {/* Square HiDPI Carrom Canvas (auto-rotated 180° for Player 2!) */}
        <div className="relative mx-auto min-h-[260px] w-full max-w-[520px] overflow-hidden rounded-2xl border-2 border-[#3b1c10] bg-[#2b130a] shadow-xl">
          <canvas
            ref={canvasRef}
            width={CFG.BOARD_SIZE}
            height={CFG.BOARD_SIZE}
            data-testid="cr-online-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => void handlePointerUp(e)}
            onPointerCancel={(e) => void handlePointerUp(e)}
            className={`block aspect-square w-full touch-none select-none ${
              isYourTurn ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
            }`}
          />

          {activeChatBubble && (
            <div
              key={activeChatBubble.id}
              data-testid="cr-chat-bubble"
              className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-cream-200 bg-white/95 px-3.5 py-1.5 text-xs font-extrabold text-soil-900 shadow-lg"
            >
              <span>{activeChatBubble.playerName}:</span>
              <span className="text-paddy-900">{activeChatBubble.textBn}</span>
            </div>
          )}

          {/* Board End Overlay */}
          {hud.phase === 'board_end' && room.status === 'started' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-paddy-950/85 p-4 backdrop-blur-xs">
              <div className="w-full max-w-sm rounded-3xl border border-marigold-400/50 bg-cream-50 p-5 text-center shadow-2xl">
                <div className="text-3xl">🎯</div>
                <h4 className="mt-1 font-display text-xl font-extrabold text-paddy-950">
                  বোর্ড {toBanglaDigits(hud.boardNumber)} সমাপ্ত!
                </h4>
                <p className="mt-1 text-xs font-bold text-terracotta-700">
                  {hud.lastBoardWinner === 0
                    ? `${p1?.name ?? 'খেলোয়াড় ১'} এই বোর্ড জিতেছে!`
                    : hud.lastBoardWinner === 1
                      ? `${p2?.name ?? 'খেলোয়াড় ২'} এই বোর্ড জিতেছে!`
                      : 'এই বোর্ড ড্র হয়েছে!'}
                </p>
                <button
                  type="button"
                  data-testid="cr-online-next-board-btn"
                  disabled={busyAction}
                  onClick={() => void handleNextBoard()}
                  className="mt-4 w-full cursor-pointer rounded-2xl bg-paddy-800 py-2.5 text-sm font-extrabold text-white hover:bg-paddy-900"
                >
                  ▶ বোর্ড {toBanglaDigits(hud.boardNumber + 1)} শুরু করুন
                </button>
              </div>
            </div>
          )}

          {/* Disconnect Expired Choice Overlay (Walkover Win OR AI Takeover) */}
          {room.disconnectChoicePending && room.status === 'started' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-soil-900/80 p-4 backdrop-blur-xs">
              <div className="w-full max-w-md rounded-3xl border border-marigold-400/50 bg-cream-50 p-5 text-center shadow-2xl">
                <div className="text-3xl">⚠️</div>
                <h4 className="mt-2 font-display text-xl font-extrabold text-paddy-950">
                  {room.disconnectedPlayerName ?? 'প্রতিপক্ষ'} ফিরে আসেননি
                </h4>
                <p className="mt-1 text-xs text-soil-700">
                  ২ মিনিটের মধ্যে পুনরায় যুক্ত হননি। আপনি ওয়াকওভার জয় নিতে পারেন অথবা এআই-এর সাথে খেলা চালিয়ে যেতে পারেন।
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    data-testid="cr-forfeit-win-btn"
                    disabled={busyAction}
                    onClick={() => void handleDisconnectDecision('forfeit_win')}
                    className="flex-1 cursor-pointer rounded-2xl bg-paddy-800 py-2.5 text-sm font-extrabold text-white hover:bg-paddy-900"
                  >
                    🏆 ওয়াকওভার জয় নিন
                  </button>
                  <button
                    type="button"
                    data-testid="cr-ai-takeover-btn"
                    disabled={busyAction}
                    onClick={() => void handleDisconnectDecision('ai_takeover')}
                    className="flex-1 cursor-pointer rounded-2xl border border-marigold-600 bg-marigold-400 py-2.5 text-sm font-extrabold text-paddy-950 hover:bg-marigold-300"
                  >
                    🤖 এআই-এর সাথে খেলুন
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Match Victory & Rematch Overlay */}
          {room.status === 'finished' && (
            <div
              className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-paddy-950/88 p-3 backdrop-blur-xs sm:p-4"
              role="status"
            >
              <div className="w-full max-w-md rounded-3xl border border-marigold-400/45 bg-cream-50 p-6 text-center shadow-2xl">
                <div className="text-4xl">🏆</div>
                <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                  {winnerPlayer ? `${winnerPlayer.name} জিতেছে!` : 'ম্যাচ ড্র হয়েছে!'}
                </h4>
                <p className="mt-1 text-xs font-semibold text-soil-700">
                  স্কোর: {formatSignedBangla(hud.scores[0])} – {formatSignedBangla(hud.scores[1])} •{' '}
                  {room.winReason === 'resignation'
                    ? 'প্রতিপক্ষ হার মেনেছেন'
                    : room.winReason === 'forfeit'
                      ? 'প্রতিপক্ষের অনুপস্থিতিতে ওয়াকওভার জয়'
                      : `বোর্ড জয়: ${toBanglaDigits(hud.boardsWon[0])} – ${toBanglaDigits(hud.boardsWon[1])}`}
                </p>

                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    data-testid="cr-online-rematch-btn"
                    disabled={selfRequestedRematch || busyAction}
                    onClick={() => void handleRequestRematch()}
                    className={`w-full rounded-2xl py-3 font-display text-base font-extrabold text-white shadow-md ${
                      selfRequestedRematch
                        ? 'cursor-not-allowed bg-soil-500/70'
                        : 'cursor-pointer bg-gradient-to-r from-paddy-800 to-paddy-700 hover:from-paddy-900 hover:to-paddy-800'
                    }`}
                  >
                    {selfRequestedRematch
                      ? '⏳ প্রতিপক্ষের সম্মতির অপেক্ষায়...'
                      : oppRequestedRematch
                        ? '🔄 প্রতিপক্ষ রিম্যাচ চাইছে — সম্মতি দিন (ব্রেক বদলে)'
                        : '🔄 রিম্যাচ খেলুন (ব্রেক বদলে)'}
                  </button>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLeaveRoom()}
                      className="flex-1 cursor-pointer rounded-2xl border border-cream-200 bg-white py-2 text-xs font-bold text-soil-700"
                    >
                      নতুন রুম
                    </button>
                    <button
                      type="button"
                      onClick={onBackHome}
                      className="flex-1 cursor-pointer rounded-2xl border border-cream-200 bg-white py-2 text-xs font-bold text-soil-700"
                    >
                      হোমপেজ
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Striker Position Slider + Power Meter */}
        <div className="mx-auto w-full max-w-[520px] space-y-1.5 rounded-2xl border border-cream-200 bg-white p-2.5">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-soil-700">
            <label htmlFor="cr-online-striker-range">
              🎯 স্ট্রাইকারের অবস্থান {isRotated ? '(আপনার দিক নিচে)' : ''}
            </label>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-soil-500">শক্তি:</span>
              <div className="h-2.5 w-20 overflow-hidden rounded-full bg-cream-200">
                <div
                  className={`h-full transition-all duration-75 ${
                    livePowerPct > 75
                      ? 'bg-terracotta-600'
                      : livePowerPct > 40
                        ? 'bg-marigold-500'
                        : 'bg-paddy-600'
                  }`}
                  style={{ width: `${livePowerPct}%` }}
                />
              </div>
              <span className="w-8 text-right font-mono text-[11px] font-extrabold text-paddy-950">
                {toBanglaDigits(livePowerPct)}%
              </span>
            </div>
          </div>

          <input
            id="cr-online-striker-range"
            data-testid="cr-online-striker-slider"
            type="range"
            min={CFG.BASELINE_X_MIN}
            max={CFG.BASELINE_X_MAX}
            step={1}
            value={sliderValue}
            disabled={!isYourTurn}
            onChange={handleSliderChange}
            className="h-3 w-full touch-none accent-paddy-800 disabled:opacity-45"
          />
        </div>

        {/* Quick Chat + Resign */}
        <div className="flex flex-col gap-2 rounded-2xl border border-cream-200 bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-soil-600">💬 চ্যাট:</span>
            {CARROM_QUICK_CHAT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`cr-chat-preset-${preset.id}`}
                onClick={() => void handleQuickChat(preset.id)}
                className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2 py-1 text-xs font-bold text-soil-900 hover:border-paddy-500 hover:bg-paddy-50"
              >
                {preset.textBn}
              </button>
            ))}
          </div>

          {room.status === 'started' && (
            <div className="shrink-0">
              {!confirmResign ? (
                <button
                  type="button"
                  data-testid="cr-online-resign-btn"
                  onClick={() => setConfirmResign(true)}
                  className="cursor-pointer rounded-xl border border-terracotta-500/40 bg-terracotta-100/50 px-3 py-1.5 text-xs font-extrabold text-terracotta-700 hover:bg-terracotta-100"
                >
                  🏳️ হার মানুন
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-terracotta-700">নিশ্চিত?</span>
                  <button
                    type="button"
                    data-testid="cr-online-resign-confirm"
                    onClick={() => void handleResign()}
                    className="cursor-pointer rounded-lg bg-terracotta-700 px-2.5 py-1 text-xs font-bold text-white"
                  >
                    হ্যাঁ
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResign(false)}
                    className="cursor-pointer rounded-lg border border-cream-200 bg-white px-2.5 py-1 text-xs font-bold text-soil-700"
                  >
                    না
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {recentChats.length > 0 && (
          <div className="flex flex-wrap gap-3 px-1 text-[11px] text-soil-600">
            {recentChats.map((c) => (
              <span key={c.id}>
                <strong className="text-soil-900">{c.playerName}:</strong> {c.textBn}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: Lobby
  // =========================================================================
  if (room && room.status === 'lobby') {
    const bothReady = room.players.length === 2 && room.players.every((p) => p.ready);
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
        <div className="rounded-3xl border border-marigold-400/50 bg-gradient-to-br from-marigold-100/70 to-cream-50 p-5 text-center">
          <p className="text-xs font-bold text-soil-600">ক্যারাম অনলাইন রুম কোড (২ জন)</p>
          <div
            data-testid="cr-online-room-code"
            className="mt-1 font-mono text-4xl font-black tracking-[0.22em] text-paddy-950"
          >
            {room.code}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('code')}
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-3.5 py-2 text-xs font-bold text-paddy-900"
            >
              {copiedKind === 'code' ? '✓ কোড কপি হয়েছে!' : '📋 কোড কপি'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('link')}
              className="cursor-pointer rounded-xl bg-paddy-800 px-3.5 py-2 text-xs font-bold text-white"
            >
              {copiedKind === 'link' ? '✓ লিংক কপি হয়েছে!' : '🔗 শেয়ার লিংক কপি (?room=...)'}
            </button>
          </div>
        </div>

        {errorBn && (
          <div className="rounded-2xl border border-terracotta-500/40 bg-terracotta-100 px-4 py-2 text-xs font-bold text-terracotta-700">
            ⚠️ {errorBn}
          </div>
        )}
        {noticeBn && (
          <div className="rounded-2xl border border-paddy-200 bg-paddy-50 px-4 py-2 text-xs font-bold text-paddy-900">
            {noticeBn}
          </div>
        )}

        {/* Players */}
        <div className="rounded-3xl border border-cream-200 bg-white p-4">
          <h4 className="mb-2.5 font-display text-base font-extrabold text-paddy-950">
            খেলোয়াড় ({toBanglaDigits(room.players.length)}/২)
          </h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {room.players.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-cream-200 bg-cream-50/70 px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-extrabold text-soil-900">
                    {p.name} {p.id === selfId ? '(আপনি)' : ''}
                  </p>
                  <p className="text-[11px] font-semibold text-soil-500">
                    {p.playerNumber === 1 ? 'খেলোয়াড় ১ (সাদা)' : 'খেলোয়াড় ২ (কালো)'}{' '}
                    {p.isHost ? '• হোস্ট' : ''}
                  </p>
                </div>
                <span
                  className={`rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                    p.ready ? 'bg-paddy-100 text-paddy-900' : 'bg-cream-200 text-soil-600'
                  }`}
                >
                  {p.ready ? '✓ প্রস্তুত' : 'অপেক্ষায়'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Host Match Settings (changing resets ready!) */}
        <div className="grid grid-cols-1 gap-3 rounded-3xl border border-cream-200 bg-white p-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-bold text-soil-600">ম্যাচের ধরন (বোর্ড)</p>
            <div className="grid grid-cols-2 gap-1.5">
              {([1, 3] as CarromTotalBoardsOption[]).map((boardsOpt) => (
                <button
                  key={boardsOpt}
                  type="button"
                  data-testid={`cr-setting-boards-${boardsOpt}`}
                  disabled={!isHost}
                  onClick={() => void handleUpdateSettings({ totalBoards: boardsOpt })}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    room.settings.totalBoards === boardsOpt
                      ? 'border-paddy-700 bg-paddy-800 text-white'
                      : 'border-cream-200 bg-cream-50 text-soil-700'
                  } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
                >
                  {boardsOpt === 1 ? '১ বোর্ড' : 'বেস্ট-অব-৩'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold text-soil-600">রানি পয়েন্ট (+৫০)</p>
            <button
              type="button"
              data-testid="cr-setting-queen-toggle"
              disabled={!isHost}
              onClick={() =>
                void handleUpdateSettings({ queenPointsEnabled: !room.settings.queenPointsEnabled })
              }
              className={`w-full rounded-xl border py-2 text-xs font-bold ${
                room.settings.queenPointsEnabled
                  ? 'border-paddy-700 bg-paddy-100 text-paddy-900'
                  : 'border-cream-200 bg-cream-50 text-soil-600'
              } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
            >
              {room.settings.queenPointsEnabled ? '👑 চালু আছে (+৫০)' : 'বন্ধ আছে'}
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-testid="cr-online-ready-btn"
            disabled={busyAction}
            onClick={() => void handleToggleReady()}
            className={`flex-1 cursor-pointer rounded-2xl py-3 font-display text-base font-extrabold ${
              selfPlayer?.ready
                ? 'border border-paddy-600 bg-paddy-100 text-paddy-900'
                : 'bg-marigold-500 text-paddy-950'
            }`}
          >
            {selfPlayer?.ready ? '✓ প্রস্তুত আছি (বাতিল)' : '✋ প্রস্তুত হোন'}
          </button>

          {isHost && (
            <button
              type="button"
              data-testid="cr-online-start-btn"
              disabled={!bothReady || busyAction}
              onClick={() => void handleStartMatch()}
              className={`flex-1 rounded-2xl py-3 font-display text-base font-extrabold text-white ${
                bothReady
                  ? 'cursor-pointer bg-paddy-800 hover:bg-paddy-900'
                  : 'cursor-not-allowed bg-soil-500/60'
              }`}
            >
              ▶ খেলা শুরু করুন
            </button>
          )}

          <button
            type="button"
            data-testid="cr-online-leave-btn"
            onClick={() => void handleLeaveRoom()}
            className="cursor-pointer rounded-2xl border border-terracotta-500/40 bg-white px-4 py-3 text-sm font-bold text-terracotta-700"
          >
            রুম ছাড়ুন
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: Create / Join Form
  // =========================================================================
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-paddy-100 px-3 py-1 text-xs font-bold text-paddy-900">
            🌐 অনলাইন ২ জন • লাইভ শট সিঙ্ক
          </span>
          <h4 className="mt-1.5 font-display text-2xl font-extrabold text-paddy-950">
            অনলাইন ক্যারাম রুম
          </h4>
        </div>
        <button
          type="button"
          onClick={onBackToOffline}
          className="cursor-pointer rounded-xl border border-cream-200 bg-white px-3 py-1.5 text-xs font-bold text-soil-700"
        >
          ← অফলাইনে খেলুন
        </button>
      </div>

      <div
        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
          connState === 'connected'
            ? 'border-paddy-200 bg-paddy-50 text-paddy-900'
            : 'border-marigold-400/50 bg-marigold-100 text-soil-900'
        }`}
      >
        <span
          className={`h-2.5 w-2.5 rounded-full ${
            connState === 'connected' ? 'bg-paddy-600' : 'animate-pulse bg-marigold-600'
          }`}
        />
        {connState === 'connected' ? 'সার্ভারের সাথে সংযুক্ত' : 'সার্ভারের সাথে সংযুক্ত হচ্ছে...'}
      </div>

      {errorBn && (
        <div className="rounded-2xl border border-terracotta-500/40 bg-terracotta-100 px-4 py-2.5 text-xs font-bold text-terracotta-700">
          ⚠️ {errorBn}
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-cream-200/70 p-1">
        <button
          type="button"
          onClick={() => {
            setEntryTab('create');
            setErrorBn(null);
          }}
          className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold ${
            entryTab === 'create' ? 'bg-white text-paddy-950 shadow-xs' : 'text-soil-700'
          }`}
        >
          নতুন রুম তৈরি করুন
        </button>
        <button
          type="button"
          onClick={() => {
            setEntryTab('join');
            setErrorBn(null);
          }}
          className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold ${
            entryTab === 'join' ? 'bg-white text-paddy-950 shadow-xs' : 'text-soil-700'
          }`}
        >
          কোড দিয়ে যোগ দিন
        </button>
      </div>

      <div className="space-y-3 rounded-3xl border border-cream-200 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="cr-guest-name">
            আপনার নাম (২–২০ অক্ষর)
          </label>
          <input
            id="cr-guest-name"
            data-testid="cr-online-name"
            type="text"
            maxLength={20}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="যেমন: সাকিব / তামিম"
            className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 text-sm font-semibold text-soil-900 outline-none focus:border-paddy-600 focus:bg-white"
          />
        </div>

        {entryTab === 'join' && (
          <div>
            <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="cr-room-code">
              ৬ অক্ষরের রুম কোড
            </label>
            <input
              id="cr-room-code"
              data-testid="cr-online-code-input"
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) =>
                setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }
              placeholder="যেমন: K7P9M2"
              className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 font-mono text-base font-extrabold tracking-widest text-soil-900 uppercase outline-none focus:border-paddy-600 focus:bg-white"
            />
          </div>
        )}

        {entryTab === 'create' ? (
          <button
            type="button"
            data-testid="cr-online-create-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleCreateRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-60"
          >
            🎯 ক্যারাম রুম তৈরি করুন
          </button>
        ) : (
          <button
            type="button"
            data-testid="cr-online-join-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleJoinRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-60"
          >
            🚪 রুমে যোগ দিন
          </button>
        )}
      </div>
    </div>
  );
}
