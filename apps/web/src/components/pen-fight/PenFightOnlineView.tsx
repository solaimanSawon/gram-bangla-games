import {
  PEN_FIGHT_ARENA_LABELS_BN,
  PEN_FIGHT_LOBBY_RULES,
  PEN_FIGHT_QUICK_CHAT_PRESETS,
  type PenFightArenaOption,
  type PenFightDisconnectDecision,
  type PenFightLobbySettings,
  type PenFightMatchStartPayload,
  type PenFightQuickChatMessage,
  type PenFightQuickChatPresetId,
  type PenFightRoomState,
  type PenFightSessionCredentials,
  type PenFightShotResultPayload,
  type PenFightStateSyncPayload,
  type PenFightTurnTimeoutPayload,
  type PenFightWinScoreOption,
} from '@gram-bangla/shared';
import {
  PEN_FIGHT_CONFIG as CFG,
  applyShot,
  computeMatchStateHash,
  getGrabWorldPoint,
  hitTestPen,
  stepWithAccumulator,
  type MatchState,
  type PhysicsEvent,
  type PlayerIndex,
} from '@gram-bangla/shared/pen-fight';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { PenFightAudio } from '../../games/pen-fight/audio';
import {
  createPenFightSocket,
  emitWithAck,
  type PenFightSocket,
} from '../../games/pen-fight/online/socketClient';
import {
  buildDeskTexture,
  createVisualEffects,
  renderPenFightFrame,
  spawnVisualParticles,
  updateVisualEffects,
  type AimPreview,
} from '../../games/pen-fight/renderer';

interface PenFightOnlineViewProps {
  initialRoomCode?: string;
  onBackToOffline: () => void;
  onBackHome: () => void;
}

interface StoredPfSession {
  code: string;
  selfId: string;
  reconnectToken: string;
  displayName: string;
}

interface DragState {
  active: boolean;
  pointerId: number | null;
  penIndex: PlayerIndex;
  localOffset: number;
  grabWorld: { x: number; y: number };
  currentWorld: { x: number; y: number };
}

interface PendingShotSync {
  finalState: MatchState;
  stateHash: string;
  room: PenFightRoomState;
}

const SESSION_KEY = 'gram_bangla_pf_session';
const NAME_STORAGE_KEY = 'gram_bangla_guest_name';

export function loadStoredPenFightSession(): StoredPfSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<StoredPfSession>;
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

function saveSession(s: StoredPfSession): void {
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
      url.searchParams.set('game', 'pen-fight');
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

export function PenFightOnlineView({
  initialRoomCode,
  onBackToOffline,
  onBackHome,
}: PenFightOnlineViewProps) {
  const normalizedInitialCode = (initialRoomCode ?? '').trim().toUpperCase().slice(0, 6);

  const socketRef = useRef<PenFightSocket | null>(null);
  const sessionRef = useRef<StoredPfSession | null>(loadStoredPenFightSession());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const deskTextureRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<PenFightAudio>(new PenFightAudio());
  const fxRef = useRef(createVisualEffects());
  const accumulatorRef = useRef(0);
  const matchRef = useRef<MatchState | null>(null);
  const pendingShotRef = useRef<PendingShotSync | null>(null);
  const shotStartedAtRef = useRef<number>(0);
  const lastPhysicsWallMsRef = useRef<number>(0);
  const bannerTimerRef = useRef<number | null>(null);
  const chatTimerRef = useRef<number | null>(null);

  const dragRef = useRef<DragState>({
    active: false,
    pointerId: null,
    penIndex: 0,
    localOffset: 0,
    grabWorld: { x: 0, y: 0 },
    currentWorld: { x: 0, y: 0 },
  });

  const [connState, setConnState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [entryTab, setEntryTab] = useState<'create' | 'join'>(
    normalizedInitialCode.length > 0 ? 'join' : 'create',
  );
  const [displayName, setDisplayName] = useState<string>(() => loadSavedGuestName());
  const [joinCode, setJoinCode] = useState<string>(normalizedInitialCode);

  const [selfId, setSelfId] = useState<string>('');
  const [room, setRoom] = useState<PenFightRoomState | null>(null);
  const [matchHud, setMatchHud] = useState<{
    scores: [number, number];
    round: number;
    turn: PlayerIndex;
    phase: MatchState['phase'];
    edgeSaves: [number, number];
    hash: string;
    p0: { x: number; y: number };
    p1: { x: number; y: number };
    animating: boolean;
  } | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [confirmResign, setConfirmResign] = useState<boolean>(false);
  const [roundBanner, setRoundBanner] = useState<{ title: string; subtitle: string } | null>(null);
  const [shotSecondsLeft, setShotSecondsLeft] = useState<number | null>(null);
  const [activeChatBubble, setActiveChatBubble] = useState<PenFightQuickChatMessage | null>(null);
  const [recentChats, setRecentChats] = useState<PenFightQuickChatMessage[]>([]);
  const [resyncCount, setResyncCount] = useState<number>(0);

  const [errorBn, setErrorBn] = useState<string | null>(null);
  const [noticeBn, setNoticeBn] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  const roomRef = useRef<PenFightRoomState | null>(room);
  roomRef.current = room;

  const showBanner = useCallback((title: string, subtitle: string) => {
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    setRoundBanner({ title, subtitle });
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setRoundBanner(null);
    }, 1850);
  }, []);

  const syncHudFromMatch = useCallback((m: MatchState | null, hashOverride?: string) => {
    if (!m) {
      setMatchHud(null);
      return;
    }
    const animating = m.phase === 'simulating' || m.phase === 'round_end';
    setMatchHud({
      scores: [m.scores[0], m.scores[1]],
      round: m.round,
      turn: m.turn,
      phase: m.phase,
      edgeSaves: [m.pens[0].edgeSavesLeft, m.pens[1].edgeSavesLeft],
      hash: hashOverride ?? computeMatchStateHash(m),
      p0: { x: Number(m.pens[0].x.toFixed(2)), y: Number(m.pens[0].y.toFixed(2)) },
      p1: { x: Number(m.pens[1].x.toFixed(2)), y: Number(m.pens[1].y.toFixed(2)) },
      animating,
    });
  }, []);

  const handlePhysicsEvents = useCallback(
    (events: PhysicsEvent[]) => {
      const audio = audioRef.current;
      const fx = fxRef.current;
      const curRoom = roomRef.current;
      const p1Name = curRoom?.players[0]?.name ?? 'খেলোয়াড় ১';
      const p2Name = curRoom?.players[1]?.name ?? 'খেলোয়াড় ২';

      for (const ev of events) {
        switch (ev.type) {
          case 'flick':
            audio.playFlick(ev.power);
            break;
          case 'pen_hit':
            audio.playClack(ev.intensity);
            spawnVisualParticles(fx, ev.x, ev.y, ev.intensity, '#fef08a');
            fx.shake = Math.min(7, fx.shake + ev.intensity * 4.5);
            break;
          case 'eraser_hit':
            audio.playEraserThump(ev.intensity);
            spawnVisualParticles(fx, ev.x, ev.y, ev.intensity * 0.65, '#e2e8f0');
            break;
          case 'rail_hit':
            audio.playWoodKnock(ev.intensity);
            spawnVisualParticles(fx, ev.x, ev.y, ev.intensity * 0.6, '#fde68a');
            break;
          case 'edge_save':
            audio.playEdgeSave();
            fx.shake = Math.min(8, fx.shake + 5);
            spawnVisualParticles(fx, ev.x, ev.y, 0.9, '#6ee7b7', 12);
            showBanner('🛡️ সেভড!', `${ev.owner === 0 ? p1Name : p2Name}-এর কলম কিনারে আটকে গেছে!`);
            break;
          case 'fall_off':
            audio.playFallOff();
            break;
          case 'round_scored':
            if (ev.outcome === 'draw') {
              audio.playFallOff();
              showBanner('ড্র!', 'দুটো কলমই পড়ে গেছে — আবার রাউন্ড!');
            } else if (ev.outcome === 'p1') {
              audio.playWinChord(ev.isMatchPoint);
              showBanner(`${p1Name} পয়েন্ট পেয়েছে!`, 'কলম ডেস্কের বাইরে পড়ে গেছে!');
            } else {
              audio.playWinChord(ev.isMatchPoint);
              showBanner(`${p2Name} পয়েন্ট পেয়েছে!`, 'কলম ডেস্কের বাইরে পড়ে গেছে!');
            }
            break;
          case 'match_won':
            audio.playWinChord(true);
            break;
        }
      }
    },
    [showBanner],
  );

  const applyCredentials = useCallback(
    (creds: PenFightSessionCredentials, nameHint: string) => {
      const stored: StoredPfSession = {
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
      dragRef.current.active = false;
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

  // Socket lifecycle + auto reconnect
  useEffect(() => {
    let disposed = false;
    const socket = createPenFightSocket();
    socketRef.current = socket;

    const attemptReconnect = async () => {
      const saved = sessionRef.current;
      if (!saved || disposed) return;
      if (normalizedInitialCode && normalizedInitialCode !== saved.code) return;

      const res = await emitWithAck<PenFightSessionCredentials>((ack) =>
        socket.emit('pf:reconnect', { code: saved.code, reconnectToken: saved.reconnectToken }, ack),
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

    socket.on('room:updated', ({ room: updated, noticeBn: msg }) => {
      if (disposed) return;
      setRoom(updated);
      if (msg) setNoticeBn(msg);
    });

    socket.on('room:match_starting', (payload: PenFightMatchStartPayload) => {
      if (disposed) return;
      pendingShotRef.current = null;
      accumulatorRef.current = 0;
      dragRef.current.active = false;
      setConfirmResign(false);
      setErrorBn(null);
      setRoom(payload.room);
      matchRef.current = structuredClone(payload.state);
      syncHudFromMatch(matchRef.current, payload.stateHash);
      setNoticeBn(`✒️ খেলা শুরু হয়েছে! প্রথমে শট নেবেন ${payload.firstPlayerName}।`);
    });

    socket.on('pf:shot_result', (payload: PenFightShotResultPayload) => {
      if (disposed) return;
      // If a previous animation was still finishing round_end, snap cleanly to its authoritative state first
      if (pendingShotRef.current) {
        matchRef.current = structuredClone(pendingShotRef.current.finalState);
        pendingShotRef.current = null;
      }

      if (!matchRef.current || matchRef.current.phase !== 'aim') {
        // Fallback: snap directly if local state was not ready
        matchRef.current = structuredClone(payload.finalState);
        setRoom(payload.room);
        syncHudFromMatch(matchRef.current, payload.stateHash);
        return;
      }

      // Apply the exact deterministic shot locally so both clients animate identically!
      const now = Date.now();
      accumulatorRef.current = 0;
      shotStartedAtRef.current = now;
      lastPhysicsWallMsRef.current = now;
      dragRef.current.active = false;
      pendingShotRef.current = {
        finalState: structuredClone(payload.finalState),
        stateHash: payload.stateHash,
        room: payload.room,
      };
      const flickEvents = applyShot(matchRef.current, payload.shot);
      handlePhysicsEvents(flickEvents);
      syncHudFromMatch(matchRef.current);
      if (payload.noticeBn) setNoticeBn(payload.noticeBn);
    });

    socket.on('pf:turn_timeout', (payload: PenFightTurnTimeoutPayload) => {
      if (disposed) return;
      pendingShotRef.current = null;
      accumulatorRef.current = 0;
      dragRef.current.active = false;
      setRoom(payload.room);
      matchRef.current = structuredClone(payload.state);
      syncHudFromMatch(matchRef.current, payload.stateHash);
      setNoticeBn(payload.noticeBn);
    });

    socket.on('pf:timer_warning', ({ room: updated, noticeBn: msg }) => {
      if (disposed) return;
      setRoom(updated);
      setNoticeBn(msg);
    });

    socket.on('pf:disconnect_expired', ({ room: updated, noticeBn: msg }) => {
      if (disposed) return;
      setRoom(updated);
      setNoticeBn(msg);
    });

    socket.on('pf:state_sync', (payload: PenFightStateSyncPayload) => {
      if (disposed) return;
      pendingShotRef.current = null;
      accumulatorRef.current = 0;
      dragRef.current.active = false;
      setRoom(payload.room);
      if (payload.state) {
        matchRef.current = structuredClone(payload.state);
        syncHudFromMatch(matchRef.current, payload.stateHash ?? undefined);
      }
      if (payload.noticeBn) setNoticeBn(payload.noticeBn);
    });

    socket.on('pf:quick_chat', (msg) => {
      if (disposed) return;
      setActiveChatBubble(msg);
      setRecentChats((prev) => [msg, ...prev].slice(0, 3));
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      chatTimerRef.current = window.setTimeout(() => {
        chatTimerRef.current = null;
        setActiveChatBubble((cur) => (cur?.id === msg.id ? null : cur));
      }, 3600);
    });

    socket.on('room:closed', ({ reasonBn }) => {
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
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyCredentials, handlePhysicsEvents, normalizedInitialCode, syncHudFromMatch]);

  // Deterministic animation & rendering loop (rAF + wall-clock background pump so inactive tabs never stall)
  const inMatch = Boolean(room && (room.status === 'started' || room.status === 'finished'));
  useEffect(() => {
    if (!inMatch) return;
    if (!deskTextureRef.current) {
      deskTextureRef.current = buildDeskTexture();
    }

    const finalizePendingShot = (match: MatchState, forceSnap: boolean) => {
      const pending = pendingShotRef.current;
      if (pending) {
        const localHash = computeMatchStateHash(match);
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
      const isMoving = match.phase === 'simulating' || match.phase === 'round_end';
      if (!isMoving) {
        lastPhysicsWallMsRef.current = nowMs;
        return;
      }

      if (!lastPhysicsWallMsRef.current) {
        lastPhysicsWallMsRef.current = nowMs;
        return;
      }

      let remainingSec = Math.min(0.45, Math.max(0, (nowMs - lastPhysicsWallMsRef.current) / 1000));
      lastPhysicsWallMsRef.current = nowMs;

      while (remainingSec > 1e-6 && (match.phase === 'simulating' || match.phase === 'round_end')) {
        const slice = Math.min(CFG.MAX_FRAME_DT, remainingSec);
        remainingSec -= slice;
        const res = stepWithAccumulator(match, slice, accumulatorRef.current);
        accumulatorRef.current = res.accumulator;
        if (res.events.length > 0) {
          handlePhysicsEvents(res.events);
        }
      }

      if (match.phase === 'aim' || match.phase === 'match_end') {
        finalizePendingShot(match, false);
        return;
      }

      // Hard wall-clock safety ceiling (5s) so no client can ever stay stuck animating
      if (pendingShotRef.current && shotStartedAtRef.current > 0 && nowMs - shotStartedAtRef.current >= 5000) {
        finalizePendingShot(match, true);
      }
    };

    const renderCurrentFrame = () => {
      const canvas = canvasRef.current;
      const deskTexture = deskTextureRef.current;
      const match = matchRef.current;
      if (!canvas || !deskTexture || !match) return;

      let dragPreview: AimPreview | null = null;
      const drag = dragRef.current;
      if (drag.active && match.phase === 'aim') {
        const pen = match.pens[drag.penIndex];
        const gx = drag.grabWorld.x;
        const gy = drag.grabWorld.y;
        const dx = gx - drag.currentWorld.x;
        const dy = gy - drag.currentWorld.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= CFG.MIN_FLICK_DIST) {
          dragPreview = {
            grabX: gx,
            grabY: gy,
            dirX: dx / dist,
            dirY: dy / dist,
            dragDist: Math.min(CFG.MAX_DRAG_DIST, dist),
            pen,
          };
        }
      }
      renderPenFightFrame(canvas, deskTexture, match, fxRef.current, dragPreview);
    };

    let rafId = 0;
    let lastRenderTs = 0;

    const tick = (ts: number) => {
      if (!lastRenderTs) lastRenderTs = ts;
      const visualDt = Math.min(CFG.MAX_FRAME_DT, Math.max(0, (ts - lastRenderTs) / 1000));
      lastRenderTs = ts;

      advanceSimulationByWallClock(Date.now());
      updateVisualEffects(fxRef.current, visualDt);
      renderCurrentFrame();

      rafId = window.requestAnimationFrame(tick);
    };

    // Background tab safety pump: keeps deterministic physics progressing 1:1 even if rAF is throttled
    const bgPumpId = window.setInterval(() => {
      const match = matchRef.current;
      if (!match) return;
      if (match.phase === 'simulating' || match.phase === 'round_end') {
        const now = Date.now();
        if (now - lastPhysicsWallMsRef.current >= 45) {
          advanceSimulationByWallClock(now);
          renderCurrentFrame();
        }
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
  }, [handlePhysicsEvents, inMatch, syncHudFromMatch]);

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

  const selfPlayer = useMemo(
    () => room?.players.find((p) => p.id === selfId) ?? null,
    [room, selfId],
  );
  const opponentPlayer = useMemo(
    () => room?.players.find((p) => p.id !== selfId) ?? null,
    [room, selfId],
  );
  const isHost = Boolean(room && selfId && room.hostId === selfId);
  const selfTurnIndex: PlayerIndex | null = selfPlayer
    ? selfPlayer.playerNumber === 1
      ? 0
      : 1
    : null;

  const isYourTurn = Boolean(
    room &&
      room.status === 'started' &&
      !room.disconnectChoicePending &&
      matchHud &&
      matchHud.phase === 'aim' &&
      !matchHud.animating &&
      selfTurnIndex !== null &&
      matchHud.turn === selfTurnIndex &&
      !selfPlayer?.isAi,
  );

  // Pointer aim handlers (preview stays strictly local; shot input sent to authoritative server!)
  const toLogicalPoint = (clientX: number, clientY: number): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CFG.LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * CFG.LOGICAL_H,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    audioRef.current.unlock();
    const match = matchRef.current;
    if (!isYourTurn || !match || match.phase !== 'aim' || selfTurnIndex === null) return;

    const pt = toLogicalPoint(event.clientX, event.clientY);
    const activePen = match.pens[selfTurnIndex];
    if (!activePen || activePen.falling || activePen.out) return;

    const hit = hitTestPen(activePen, pt.x, pt.y);
    if (!hit.hit) return;

    const grabWorld = getGrabWorldPoint(activePen, hit.localOffset);
    dragRef.current = {
      active: true,
      pointerId: event.pointerId,
      penIndex: selfTurnIndex,
      localOffset: hit.localOffset,
      grabWorld,
      currentWorld: pt,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    drag.currentWorld = toLogicalPoint(event.clientX, event.clientY);
  };

  const handlePointerUp = async (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    drag.active = false;
    drag.pointerId = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const pt = toLogicalPoint(event.clientX, event.clientY);
    const dx = drag.grabWorld.x - pt.x;
    const dy = drag.grabWorld.y - pt.y;
    const dist = Math.hypot(dx, dy);
    if (dist < CFG.MIN_FLICK_DIST) return;

    const power = Math.min(1, Math.max(PEN_FIGHT_LOBBY_RULES.MIN_SHOT_POWER, dist / CFG.MAX_DRAG_DIST));
    const angle = Math.atan2(dy, dx);

    const socket = socketRef.current;
    if (!socket || !room) return;
    setErrorBn(null);
    const res = await emitWithAck<{ stateHash: string }>((ack) =>
      socket.emit(
        'pf:shoot',
        {
          code: room.code,
          shot: {
            grabLocalOffset: drag.localOffset,
            angle,
            power,
          },
        },
        ack,
      ),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleCreateRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<PenFightSessionCredentials>((ack) =>
      socket.emit('room:create', { displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('কলম টোক্কা রুম তৈরি হয়েছে! কোড বা লিংক বন্ধুকে পাঠান।');
  };

  const handleJoinRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<PenFightSessionCredentials>((ack) =>
      socket.emit('room:join', { code: joinCode.trim().toUpperCase(), displayName }, ack),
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
    const res = await emitWithAck<{ room: PenFightRoomState }>((ack) =>
      socket.emit('room:toggle_ready', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleUpdateSettings = async (patch: Partial<PenFightLobbySettings>) => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setErrorBn(null);
    const res = await emitWithAck<{ room: PenFightRoomState }>((ack) =>
      socket.emit('room:update_settings', { code: room.code, settings: patch }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleStartMatch = async () => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ matchStart: PenFightMatchStartPayload }>((ack) =>
      socket.emit('room:start', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleResign = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setConfirmResign(false);
    setBusyAction(true);
    const res = await emitWithAck<{ room: PenFightRoomState }>((ack) =>
      socket.emit('pf:resign', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleRequestRematch = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ room: PenFightRoomState; started: boolean }>((ack) =>
      socket.emit('pf:request_rematch', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleDisconnectDecision = async (decision: PenFightDisconnectDecision) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ room: PenFightRoomState }>((ack) =>
      socket.emit('pf:resolve_disconnect', { code: room.code, decision }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleQuickChat = async (presetId: PenFightQuickChatPresetId) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    const res = await emitWithAck<{ sent: true }>((ack) =>
      socket.emit('pf:quick_chat', { code: room.code, presetId }, ack),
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
      await emitWithAck<{ left: true }>((ack) => socket.emit('room:leave', { code }, ack));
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
  // VIEW 1: Live Authoritative Online Match
  // =========================================================================
  if (room && matchHud && (room.status === 'started' || room.status === 'finished')) {
    const p1 = room.players[0];
    const p2 = room.players[1];
    const selfRequestedRematch = Boolean(room.rematchRequestedBy?.includes(selfId));
    const oppRequestedRematch = Boolean(
      opponentPlayer && room.rematchRequestedBy?.includes(opponentPlayer.id),
    );
    const winnerPlayer =
      room.winnerIndex === 0 ? p1 : room.winnerIndex === 1 ? p2 : null;

    return (
      <div
        data-testid="pf-online-stage"
        data-scores={`${matchHud.scores[0]}-${matchHud.scores[1]}`}
        data-round={matchHud.round}
        data-turn={matchHud.turn}
        data-hash={matchHud.hash}
        data-p0={`${matchHud.p0.x},${matchHud.p0.y}`}
        data-p1={`${matchHud.p1.x},${matchHud.p1.y}`}
        data-animating={matchHud.animating ? 'true' : 'false'}
        data-resyncs={resyncCount}
        className="space-y-2.5 p-3 sm:p-4"
      >
        {/* Top Online Match Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paddy-200 bg-paddy-50/70 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-paddy-800 px-2 py-0.5 font-mono font-extrabold text-white">
              রুম: {room.code}
            </span>
            <span className="font-bold text-paddy-900">
              রাউন্ড {toBanglaDigits(matchHud.round)} • লক্ষ্য {toBanglaDigits(room.settings.winScore)}
            </span>
            <span className="hidden rounded-full bg-cream-200 px-2 py-0.5 font-semibold text-soil-700 sm:inline">
              {PEN_FIGHT_ARENA_LABELS_BN[room.settings.arena]}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {shotSecondsLeft !== null && room.status === 'started' && (
              <span
                data-testid="pf-online-timer"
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
              data-testid="pf-online-leave-btn"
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
            { idx: 0 as const, player: p1, score: matchHud.scores[0], saves: matchHud.edgeSaves[0], color: 'bg-blue-600' },
            { idx: 1 as const, player: p2, score: matchHud.scores[1], saves: matchHud.edgeSaves[1], color: 'bg-rose-600' },
          ].map((c) => {
            const isTurn = room.status === 'started' && matchHud.turn === c.idx;
            const isSelf = c.player?.id === selfId;
            return (
              <div
                key={c.idx}
                className={`rounded-2xl border px-3 py-2 transition ${
                  isTurn ? 'border-paddy-700 bg-white ring-2 ring-paddy-500/30' : 'border-cream-200 bg-white/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className={`h-3 w-3 shrink-0 rounded-full ${c.color}`} />
                    <span className="truncate text-xs font-extrabold text-soil-900">
                      {c.player?.name ?? ''} {isSelf ? '(আপনি)' : ''}
                      {c.player?.aiTakeover ? ' 🤖' : ''}
                    </span>
                  </div>
                  {isTurn && (
                    <span
                      data-testid={isSelf ? 'pf-your-turn-badge' : 'pf-opp-turn-badge'}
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
                    স্কোর: <strong className="font-display text-sm text-paddy-950">{toBanglaDigits(c.score)}</strong>
                  </span>
                  <span>সেভ: {toBanglaDigits(c.saves)}</span>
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
        {noticeBn && (
          <div
            data-testid="pf-online-notice"
            className="rounded-xl border border-marigold-400/50 bg-marigold-100/80 px-3 py-1.5 text-xs font-bold text-soil-900"
          >
            {noticeBn}
          </div>
        )}

        {/* Interactive Desk Canvas */}
        <div className="relative min-h-[240px] overflow-hidden rounded-2xl border-2 border-[#5c3d22] bg-[#1e150e] shadow-xl">
          <canvas
            ref={canvasRef}
            width={CFG.LOGICAL_W}
            height={CFG.LOGICAL_H}
            data-testid="pf-online-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => void handlePointerUp(e)}
            onPointerCancel={() => {
              dragRef.current.active = false;
              dragRef.current.pointerId = null;
            }}
            className={`block aspect-[1040/600] w-full touch-none select-none ${
              isYourTurn ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
            }`}
          />

          {roundBanner && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center">
              <div className="rounded-2xl border-2 border-marigold-400 bg-paddy-950/90 px-5 py-2 text-center text-white shadow-xl">
                <p className="font-display text-lg font-extrabold text-marigold-300">
                  {roundBanner.title}
                </p>
                <p className="text-xs text-cream-100">{roundBanner.subtitle}</p>
              </div>
            </div>
          )}

          {activeChatBubble && (
            <div
              key={activeChatBubble.id}
              data-testid="pf-chat-bubble"
              className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-cream-200 bg-white/95 px-3.5 py-1.5 text-xs font-extrabold text-soil-900 shadow-lg"
            >
              <span>{activeChatBubble.playerName}:</span>
              <span className="text-paddy-900">{activeChatBubble.textBn}</span>
            </div>
          )}

          {/* Disconnect Expired Choice Overlay (Forfeit Win OR AI Takeover) */}
          {room.disconnectChoicePending && room.status === 'started' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-soil-900/80 p-4 backdrop-blur-xs">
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
                    data-testid="pf-forfeit-win-btn"
                    disabled={busyAction}
                    onClick={() => void handleDisconnectDecision('forfeit_win')}
                    className="flex-1 cursor-pointer rounded-2xl bg-paddy-800 py-2.5 text-sm font-extrabold text-white hover:bg-paddy-900"
                  >
                    🏆 ওয়াকওভার জয় নিন
                  </button>
                  <button
                    type="button"
                    data-testid="pf-ai-takeover-btn"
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

          {/* Victory & Rematch Overlay */}
          {room.status === 'finished' && (
            <div
              className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-paddy-950/85 p-3 backdrop-blur-xs sm:p-4"
              role="status"
            >
              <div className="w-full max-w-md rounded-3xl border border-marigold-400/45 bg-cream-50 p-6 text-center shadow-2xl">
                <div className="text-4xl">🏆</div>
                <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                  {winnerPlayer?.name ?? 'বিজয়ী'} জিতেছে!
                </h4>
                <p className="mt-1 text-xs font-semibold text-soil-700">
                  স্কোর: {toBanglaDigits(matchHud.scores[0])} – {toBanglaDigits(matchHud.scores[1])} •{' '}
                  {room.winReason === 'resignation'
                    ? 'প্রতিপক্ষ হার মেনেছেন'
                    : room.winReason === 'forfeit'
                      ? 'প্রতিপক্ষের অনুপস্থিতিতে ওয়াকওভার জয়'
                      : 'লক্ষ্য স্কোরে পৌঁছে বিজয়!'}
                </p>

                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    data-testid="pf-online-rematch-btn"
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
                        ? '🔄 প্রতিপক্ষ রিম্যাচ চাইছে — সম্মতি দিন (প্রথম শট বদলে)'
                        : '🔄 রিম্যাচ খেলুন (প্রথম শট বদলে)'}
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

        {/* Bottom Controls Strip: Instruction, Quick Chat, Resign */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-cream-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-soil-600">💬 চ্যাট:</span>
            {PEN_FIGHT_QUICK_CHAT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`pf-chat-preset-${preset.id}`}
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
                  data-testid="pf-online-resign-btn"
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
                    data-testid="pf-online-resign-confirm"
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
          <p className="text-xs font-bold text-soil-600">কলম টোক্কা অনলাইন রুম কোড (২ জন)</p>
          <div
            data-testid="pf-online-room-code"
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
                    {p.playerNumber === 1 ? 'খেলোয়াড় ১ (নীল)' : 'খেলোয়াড় ২ (লাল)'}{' '}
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
        <div className="space-y-3 rounded-3xl border border-cream-200 bg-white p-4">
          <div>
            <p className="mb-1.5 text-xs font-bold text-soil-600">ডেস্কের ধরন</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(['open', 'rails', 'quick'] as PenFightArenaOption[]).map((arenaOpt) => (
                <button
                  key={arenaOpt}
                  type="button"
                  disabled={!isHost}
                  onClick={() => void handleUpdateSettings({ arena: arenaOpt })}
                  className={`rounded-xl border py-2 text-xs font-bold transition ${
                    room.settings.arena === arenaOpt
                      ? 'border-paddy-700 bg-paddy-800 text-white'
                      : 'border-cream-200 bg-cream-50 text-soil-700'
                  } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
                >
                  {PEN_FIGHT_ARENA_LABELS_BN[arenaOpt]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1.5 text-xs font-bold text-soil-600">মাঝের রাবার</p>
              <button
                type="button"
                disabled={!isHost}
                onClick={() =>
                  void handleUpdateSettings({ eraserEnabled: !room.settings.eraserEnabled })
                }
                className={`w-full rounded-xl border py-2 text-xs font-bold ${
                  room.settings.eraserEnabled
                    ? 'border-paddy-700 bg-paddy-100 text-paddy-900'
                    : 'border-cream-200 bg-cream-50 text-soil-600'
                } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
              >
                {room.settings.eraserEnabled ? '✓ চালু আছে' : 'বন্ধ আছে'}
              </button>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-bold text-soil-600">জয়ের লক্ষ্য</p>
              <div className="grid grid-cols-3 gap-1">
                {([2, 3, 4] as PenFightWinScoreOption[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    disabled={!isHost}
                    onClick={() => void handleUpdateSettings({ winScore: w })}
                    className={`rounded-xl border py-2 text-xs font-bold ${
                      room.settings.winScore === w
                        ? 'border-marigold-600 bg-marigold-500 text-paddy-950'
                        : 'border-cream-200 bg-cream-50 text-soil-700'
                    } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
                  >
                    {toBanglaDigits(w)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-testid="pf-online-ready-btn"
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
              data-testid="pf-online-start-btn"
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
            data-testid="pf-online-leave-btn"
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
            অনলাইন কলম টোক্কা রুম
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
          <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="pf-guest-name">
            আপনার নাম (২–২০ অক্ষর)
          </label>
          <input
            id="pf-guest-name"
            data-testid="pf-online-name"
            type="text"
            maxLength={20}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="যেমন: রাহাত / নাফিস"
            className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 text-sm font-semibold text-soil-900 outline-none focus:border-paddy-600 focus:bg-white"
          />
        </div>

        {entryTab === 'join' && (
          <div>
            <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="pf-room-code">
              ৬ অক্ষরের রুম কোড
            </label>
            <input
              id="pf-room-code"
              data-testid="pf-online-code-input"
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="যেমন: K7P9M2"
              className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 font-mono text-base font-extrabold tracking-widest text-soil-900 uppercase outline-none focus:border-paddy-600 focus:bg-white"
            />
          </div>
        )}

        {entryTab === 'create' ? (
          <button
            type="button"
            data-testid="pf-online-create-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleCreateRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyAction ? 'তৈরি হচ্ছে...' : '✒️ কলম টোক্কা রুম তৈরি করুন'}
          </button>
        ) : (
          <button
            type="button"
            data-testid="pf-online-join-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleJoinRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-marigold-600 to-terracotta-600 py-3 font-display text-base font-extrabold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyAction ? 'যুক্ত হচ্ছে...' : '🚪 রুমে যোগ দিন'}
          </button>
        )}
      </div>
    </div>
  );
}
