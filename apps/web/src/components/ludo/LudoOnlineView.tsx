import {
  BASE_TOKEN_COORDS,
  HOME_PROGRESS,
  HOME_TRIANGLE_COORDS,
  LUDO_AI_LABELS_BN,
  LUDO_COLOR_META,
  LUDO_ONLINE_RULES,
  LUDO_QUICK_CHAT_PRESETS,
  MAIN_TRACK_COORDS,
  TOKENS_PER_PLAYER,
  getDangerTokenKeys,
  getGlobalTrackIndex,
  getLegalTokenIds,
  getTokenGridCoord,
  isSafeTrackIndex,
  type AiDifficulty,
  type LudoMovedEventPayload,
  type LudoOnlineSettings,
  type LudoQuickChatMessage,
  type LudoQuickChatPresetId,
  type LudoRolledEventPayload,
  type LudoRoomState,
  type LudoSessionCredentials,
  type LudoState,
} from '@gram-bangla/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  createLudoSocket,
  emitLudoAck,
  type LudoSocket,
} from '../../games/ludo/online/socketClient';
import { ludoSound } from '../../games/ludo/sound';
import {
  LudoBoard,
  type AnimatingTokenOverride,
  type BoardBurstEffect,
  type BoardToastBanner,
  type FlyingBackToken,
} from './LudoBoard';
import { LudoDice } from './LudoDice';
import { LudoHud } from './LudoHud';

interface LudoOnlineViewProps {
  initialRoomCode?: string;
  onBackToOffline: () => void;
  onBackHome: () => void;
}

interface StoredLudoSession {
  code: string;
  selfPlayerId: string;
  reconnectToken: string;
  displayName: string;
}

const SESSION_STORAGE_KEY = 'gram_bangla_ludo_session';
const NAME_STORAGE_KEY = 'gram_bangla_guest_name';
const RANK_LABELS_BN = ['১ম', '২য়', '৩য়', '৪র্থ'] as const;

export function loadStoredLudoSession(): StoredLudoSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLudoSession>;
    if (
      typeof parsed.code === 'string' &&
      typeof parsed.selfPlayerId === 'string' &&
      typeof parsed.reconnectToken === 'string' &&
      parsed.code.length === 6 &&
      parsed.reconnectToken.length >= 16
    ) {
      return {
        code: parsed.code,
        selfPlayerId: parsed.selfPlayerId,
        reconnectToken: parsed.reconnectToken,
        displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredLudoSession(session: StoredLudoSession): void {
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    window.sessionStorage.setItem(NAME_STORAGE_KEY, session.displayName);
  } catch {
    // Ignore storage errors
  }
}

function clearStoredLudoSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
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
      url.searchParams.set('game', 'ludo');
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('game');
      url.searchParams.delete('room');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history API errors
  }
}

export function LudoOnlineView({
  initialRoomCode,
  onBackToOffline,
  onBackHome,
}: LudoOnlineViewProps) {
  const normalizedInitialCode = (initialRoomCode ?? '').trim().toUpperCase().slice(0, 6);

  const socketRef = useRef<LudoSocket | null>(null);
  const sessionRef = useRef<StoredLudoSession | null>(loadStoredLudoSession());
  const timersRef = useRef<number[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const burstTimerRef = useRef<number | null>(null);
  const chatTimerRef = useRef<number | null>(null);
  const effectSeqRef = useRef<number>(1);
  const skipAnimationRef = useRef<(() => void) | null>(null);

  const [connState, setConnState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [entryTab, setEntryTab] = useState<'create' | 'join'>(
    normalizedInitialCode.length > 0 ? 'join' : 'create',
  );
  const [displayName, setDisplayName] = useState<string>(() => loadSavedGuestName());
  const [joinCode, setJoinCode] = useState<string>(normalizedInitialCode);

  const [room, setRoom] = useState<LudoRoomState | null>(null);
  const [gameState, setGameState] = useState<LudoState | null>(null);
  const [selfPlayerId, setSelfPlayerId] = useState<string>('');
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [errorBn, setErrorBn] = useState<string | null>(null);
  const [noticeBn, setNoticeBn] = useState<string | null>(null);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  // Match UI & animation state
  const [fastPace, setFastPace] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => ludoSound.isMuted());
  const [displayDie, setDisplayDie] = useState<number>(6);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [animatingToken, setAnimatingToken] = useState<AnimatingTokenOverride | null>(null);
  const [flyingBackTokens, setFlyingBackTokens] = useState<FlyingBackToken[]>([]);
  const [boardBurst, setBoardBurst] = useState<BoardBurstEffect | null>(null);
  const [boardToast, setBoardToast] = useState<BoardToastBanner | null>(null);
  const [statusBannerBn, setStatusBannerBn] = useState<string>('ছক্কা চেলে খেলা শুরু করুন!');
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number | null>(null);
  const [activeChatBubble, setActiveChatBubble] = useState<LudoQuickChatMessage | null>(null);
  const [recentChats, setRecentChats] = useState<LudoQuickChatMessage[]>([]);

  const fastPaceRef = useRef(fastPace);
  fastPaceRef.current = fastPace;

  const clearAnimTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    skipAnimationRef.current = null;
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const showToast = useCallback((textBn: string, tone: BoardToastBanner['tone'], ms?: number) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    const id = effectSeqRef.current++;
    setBoardToast({ id, textBn, tone });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setBoardToast((prev) => (prev?.id === id ? null : prev));
    }, ms ?? (fastPaceRef.current ? 750 : 1200));
  }, []);

  const showBurst = useCallback((col: number, row: number, kind: BoardBurstEffect['kind']) => {
    if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
    const id = effectSeqRef.current++;
    setBoardBurst({ id, col, row, kind });
    burstTimerRef.current = window.setTimeout(() => {
      burstTimerRef.current = null;
      setBoardBurst((prev) => (prev?.id === id ? null : prev));
    }, fastPaceRef.current ? 320 : 640);
  }, []);

  const skipActiveAnimation = useCallback(() => {
    if (skipAnimationRef.current) {
      const fn = skipAnimationRef.current;
      skipAnimationRef.current = null;
      fn();
    }
  }, []);

  const applyCredentials = useCallback(
    (creds: LudoSessionCredentials, nameForStorage: string) => {
      const stored: StoredLudoSession = {
        code: creds.room.code,
        selfPlayerId: creds.selfPlayerId,
        reconnectToken: creds.reconnectToken,
        displayName: nameForStorage || creds.room.players.find((p) => p.id === creds.selfPlayerId)?.name || '',
      };
      sessionRef.current = stored;
      saveStoredLudoSession(stored);
      syncRoomUrl(creds.room.code);

      setSelfPlayerId(creds.selfPlayerId);
      setRoom(creds.room);
      setGameState(creds.state);
      if (creds.state?.lastRoll) {
        setDisplayDie(creds.state.lastRoll.value);
      }
      if (creds.state && creds.state.status === 'playing') {
        const active = creds.state.players[creds.state.turnIndex];
        setStatusBannerBn(`${active.nameBn}-এর পালা — ${creds.state.turnPhase === 'awaiting_roll' ? 'ছক্কা চালুন!' : 'গুটি ট্যাপ করুন!'}`);
      }
      setErrorBn(null);
    },
    [],
  );

  // Animate authoritative server roll event
  const handleServerRolled = useCallback(
    (payload: LudoRolledEventPayload) => {
      // Flush any previous unfinished animation cleanly before starting roll
      skipActiveAnimation();

      setIsRolling(true);
      ludoSound.playDiceRoll();
      const rollDuration = fastPaceRef.current ? 55 : 185;
      let committed = false;

      const commit = () => {
        if (committed) return;
        committed = true;
        clearAnimTimers();
        setIsRolling(false);
        setDisplayDie(payload.roll.value);
        setRoom(payload.room);
        setGameState(payload.state);

        if (payload.noticeBn) {
          setNoticeBn(payload.noticeBn);
        }

        const rollerName = payload.state.players[payload.roll.playerIndex]?.nameBn ?? '';
        const nextName = payload.state.players[payload.state.turnIndex]?.nameBn ?? '';

        if (payload.roll.outcome === 'three_sixes') {
          ludoSound.playTurnPass();
          showToast('⚠️ পরপর ৩ বার ৬ — চাল বাতিল!', 'info');
          setStatusBannerBn(`⚠️ ${rollerName} পরপর তিনবার ৬ তুলেছে — এখন ${nextName}-এর পালা।`);
        } else if (payload.roll.outcome === 'no_moves') {
          ludoSound.playTurnPass();
          setStatusBannerBn(
            `${rollerName} তুলেছে ${toBanglaDigits(payload.roll.value)} — বৈধ চাল নেই। এখন ${nextName}-এর পালা।`,
          );
        } else {
          if (payload.roll.value === 6) {
            ludoSound.playSix();
            showToast('🎲 ছক্কা! +১ অতিরিক্ত চাল', 'six');
          }
          setStatusBannerBn(
            `${rollerName} তুলেছে ${toBanglaDigits(payload.roll.value)} — চালার জন্য গুটি ট্যাপ করুন।`,
          );
        }
      };

      skipAnimationRef.current = commit;

      if (!fastPaceRef.current) {
        schedule(() => setDisplayDie(((payload.roll.value + 1) % 6) + 1), 55);
        schedule(() => setDisplayDie(((payload.roll.value + 3) % 6) + 1), 115);
      }
      schedule(commit, rollDuration);
    },
    [clearAnimTimers, schedule, showToast, skipActiveAnimation],
  );

  // Animate authoritative server move event
  const handleServerMoved = useCallback(
    (payload: LudoMovedEventPayload) => {
      skipActiveAnimation();

      const record = payload.move;
      const stepDelay = fastPaceRef.current ? 24 : 72;
      const steps = record.pathSteps;
      let committed = false;

      const commit = () => {
        if (committed) return;
        committed = true;
        clearAnimTimers();
        setAnimatingToken(null);
        setFlyingBackTokens([]);
        setRoom(payload.room);
        setGameState(payload.state);

        if (payload.noticeBn) {
          setNoticeBn(payload.noticeBn);
        }

        const moverName = payload.state.players[record.playerIndex]?.nameBn ?? '';
        const targetTrack = getGlobalTrackIndex(record.color, record.toProgress);
        const landedSafe =
          record.fromProgress >= 0 && targetTrack !== null && isSafeTrackIndex(targetTrack);

        if (payload.state.status === 'finished' && payload.state.winnerIndex !== null) {
          ludoSound.playVictory();
          const center = HOME_TRIANGLE_COORDS[record.color];
          showBurst(center.col, center.row, 'home');
          showToast(
            `🏆 ${payload.state.players[payload.state.winnerIndex].nameBn} বিজয়ী!`,
            'home',
            1800,
          );
          setStatusBannerBn(`🏆 ${payload.state.players[payload.state.winnerIndex].nameBn} বিজয়ী হয়েছে!`);
        } else if (record.captured.length > 0) {
          showToast('💥 কাটা পড়ল!', 'capture');
          setStatusBannerBn(`💥 ${moverName} প্রতিপক্ষের গুটি কেটেছে! অতিরিক্ত চাল!`);
        } else if (record.reachedHome) {
          ludoSound.playTokenHome();
          const center = HOME_TRIANGLE_COORDS[record.color];
          showBurst(center.col, center.row, 'home');
          showToast('🏠 ঘরে পৌঁছেছে! +১ চাল', 'home');
          setStatusBannerBn(`🏠 ${moverName}-এর গুটি ঘরে পৌঁছেছে! অতিরিক্ত চাল!`);
        } else if (landedSafe) {
          ludoSound.playSafeLanding();
          const coord = getTokenGridCoord(record.color, record.tokenId, record.toProgress);
          showBurst(coord.col, coord.row, 'safe');
          showToast('⭐ নিরাপদ ঘর!', 'safe');
          setStatusBannerBn(
            record.extraTurn
              ? `🎲 ৬ ও নিরাপদ ঘর! ${moverName} আবার চালবে।`
              : `${payload.state.players[payload.state.turnIndex].nameBn}-এর পালা — ছক্কা চালুন।`,
          );
        } else if (record.extraTurn) {
          setStatusBannerBn(`🎲 ৬ উঠেছে! ${moverName} আবার চালবে।`);
        } else {
          setStatusBannerBn(
            `${payload.state.players[payload.state.turnIndex].nameBn}-এর পালা — ছক্কা চালুন।`,
          );
        }
      };

      skipAnimationRef.current = commit;

      const startCaptureOrCommit = () => {
        if (committed) return;
        if (record.captured.length === 0) {
          commit();
          return;
        }

        ludoSound.playCapture();
        const capCoord = MAIN_TRACK_COORDS[record.captured[0].fromTrackIndex];
        if (capCoord) showBurst(capCoord.col, capCoord.row, 'capture');
        showToast('💥 কাটা পড়ল!', 'capture');

        const flyFrames = fastPaceRef.current ? 3 : 6;
        const flyStepMs = fastPaceRef.current ? 24 : 36;

        for (let frame = 1; frame <= flyFrames; frame++) {
          const t = frame / flyFrames;
          const liftPx = Math.sin(t * Math.PI) * 34;
          schedule(() => {
            if (committed) return;
            const frameTokens: FlyingBackToken[] = record.captured.map((cap) => {
              const from = MAIN_TRACK_COORDS[cap.fromTrackIndex] ?? { col: 7, row: 7 };
              const to = BASE_TOKEN_COORDS[cap.color][cap.tokenId] ?? BASE_TOKEN_COORDS[cap.color][0];
              return {
                playerIndex: cap.playerIndex,
                color: cap.color,
                tokenId: cap.tokenId,
                col: from.col + (to.col - from.col) * t,
                row: from.row + (to.row - from.row) * t,
                liftPx,
              };
            });
            setFlyingBackTokens(frameTokens);
            if (frame === flyFrames) {
              schedule(commit, flyStepMs);
            }
          }, (frame - 1) * flyStepMs);
        }
      };

      if (steps.length <= 1) {
        ludoSound.playHopTick(0);
        setAnimatingToken({
          playerIndex: record.playerIndex,
          tokenId: record.tokenId,
          progress: record.toProgress,
          stepSeq: effectSeqRef.current++,
        });
        schedule(startCaptureOrCommit, stepDelay);
        return;
      }

      steps.forEach((stepProgress, idx) => {
        schedule(() => {
          if (committed) return;
          ludoSound.playHopTick(idx);
          setAnimatingToken({
            playerIndex: record.playerIndex,
            tokenId: record.tokenId,
            progress: stepProgress,
            stepSeq: effectSeqRef.current++,
          });
          if (idx === steps.length - 1) {
            schedule(startCaptureOrCommit, stepDelay);
          }
        }, idx * stepDelay);
      });
    },
    [clearAnimTimers, schedule, showBurst, showToast, skipActiveAnimation],
  );

  // Socket lifecycle + automatic reconnect on refresh/network recovery
  useEffect(() => {
    const socket = createLudoSocket();
    socketRef.current = socket;

    const attemptAutoReconnect = async () => {
      const saved = sessionRef.current;
      if (!saved) return;
      if (normalizedInitialCode && normalizedInitialCode !== saved.code) return;

      const res = await emitLudoAck<LudoSessionCredentials>((ack) =>
        socket.emit('ludo:reconnect', { code: saved.code, reconnectToken: saved.reconnectToken }, ack),
      );
      if (res.ok) {
        applyCredentials(res.data, saved.displayName);
        setNoticeBn('🔄 আপনার আগের আসনে পুনরায় সংযুক্ত হয়েছে!');
      } else {
        // Session expired or room closed
        sessionRef.current = null;
        clearStoredLudoSession();
      }
    };

    const handleConnect = () => {
      setConnState('connected');
      setErrorBn((prev) => (prev && prev.includes('সার্ভারের সাথে সংযোগ') ? null : prev));
      void attemptAutoReconnect();
    };

    const handleConnectError = () => {
      setConnState('error');
      setErrorBn('সার্ভারের সাথে সংযোগ করা যাচ্ছে না। সার্ভার চালু আছে কিনা যাচাই করুন।');
    };

    const handleDisconnect = () => {
      setConnState('connecting');
      setNoticeBn('⚠️ সংযোগ বিচ্ছিন্ন হয়েছে — পুনরায় সংযুক্ত হওয়ার চেষ্টা চলছে...');
    };

    socket.on('connect', handleConnect);
    socket.on('connect_error', handleConnectError);
    socket.on('disconnect', handleDisconnect);

    socket.on('ludo:room_updated', ({ room: updated, noticeBn: msg }) => {
      setRoom(updated);
      if (msg) setNoticeBn(msg);
    });

    socket.on('ludo:match_started', ({ room: updated, state: nextState, noticeBn: msg }) => {
      clearAnimTimers();
      setIsRolling(false);
      setAnimatingToken(null);
      setFlyingBackTokens([]);
      setRoom(updated);
      setGameState(nextState);
      setDisplayDie(6);
      if (msg) setNoticeBn(msg);
      const firstPlayer = nextState.players[nextState.turnIndex];
      setStatusBannerBn(`${firstPlayer.nameBn}-এর পালা — ছক্কা চালুন!`);
    });

    socket.on('ludo:rolled', handleServerRolled);
    socket.on('ludo:moved', handleServerMoved);

    socket.on('ludo:state_sync', ({ room: updated, state: syncedState, noticeBn: msg }) => {
      clearAnimTimers();
      setIsRolling(false);
      setAnimatingToken(null);
      setFlyingBackTokens([]);
      setRoom(updated);
      if (syncedState) {
        setGameState(syncedState);
        if (syncedState.lastRoll) setDisplayDie(syncedState.lastRoll.value);
      }
      if (msg) setNoticeBn(msg);
    });

    socket.on('ludo:quick_chat', (msg) => {
      setActiveChatBubble(msg);
      setRecentChats((prev) => [msg, ...prev].slice(0, 3));
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      chatTimerRef.current = window.setTimeout(() => {
        chatTimerRef.current = null;
        setActiveChatBubble((cur) => (cur?.id === msg.id ? null : cur));
      }, 3600);
    });

    socket.on('ludo:closed', ({ reasonBn }) => {
      clearAnimTimers();
      sessionRef.current = null;
      clearStoredLudoSession();
      syncRoomUrl(null);
      setRoom(null);
      setGameState(null);
      setErrorBn(reasonBn);
    });

    socket.connect();

    return () => {
      clearAnimTimers();
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyCredentials, clearAnimTimers, handleServerMoved, handleServerRolled, normalizedInitialCode]);

  // Live 30-second countdown display
  useEffect(() => {
    if (!room || room.status !== 'playing' || !room.turnDeadlineMs) {
      setTurnSecondsLeft(null);
      return;
    }

    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((room.turnDeadlineMs! - Date.now()) / 1000));
      setTurnSecondsLeft(remaining);
    };

    updateCountdown();
    const id = window.setInterval(updateCountdown, 250);
    return () => window.clearInterval(id);
  }, [room]);

  const selfPlayer = useMemo(
    () => room?.players.find((p) => p.id === selfPlayerId) ?? null,
    [room, selfPlayerId],
  );
  const isHost = Boolean(room && selfPlayerId && room.hostPlayerId === selfPlayerId);
  const yourSeatIndex = selfPlayer?.seatIndex ?? null;

  const isAnimating = isRolling || animatingToken !== null || flyingBackTokens.length > 0;
  const isYourTurn = Boolean(
    room &&
      room.status === 'playing' &&
      gameState &&
      gameState.status === 'playing' &&
      yourSeatIndex !== null &&
      gameState.turnIndex === yourSeatIndex &&
      !selfPlayer?.isAi,
  );

  const legalTokenSet = useMemo(() => {
    if (!isYourTurn || !gameState || gameState.turnPhase !== 'awaiting_move' || isAnimating) {
      return new Set<number>();
    }
    return new Set<number>(getLegalTokenIds(gameState));
  }, [gameState, isAnimating, isYourTurn]);

  const dangerTokenKeys = useMemo(() => {
    if (!gameState || gameState.status !== 'playing') return new Set<string>();
    return getDangerTokenKeys(gameState);
  }, [gameState]);

  const handleCreateRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') {
      setErrorBn('সার্ভারের সাথে সংযোগ স্থাপনের জন্য অপেক্ষা করুন।');
      return;
    }
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<LudoSessionCredentials>((ack) =>
      socket.emit('ludo:create', { displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('লুডু রুম তৈরি হয়েছে! কোড বা লিংক বন্ধুদের শেয়ার করুন।');
  };

  const handleJoinRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') {
      setErrorBn('সার্ভারের সাথে সংযোগ স্থাপনের জন্য অপেক্ষা করুন।');
      return;
    }
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<LudoSessionCredentials>((ack) =>
      socket.emit('ludo:join', { code: joinCode.trim().toUpperCase(), displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('লুডু রুমে সফলভাবে যুক্ত হয়েছেন!');
  };

  const handleToggleReady = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<{ room: LudoRoomState }>((ack) =>
      socket.emit('ludo:toggle_ready', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleUpdateSettings = async (patch: Partial<LudoOnlineSettings>) => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setErrorBn(null);
    const res = await emitLudoAck<{ room: LudoRoomState }>((ack) =>
      socket.emit('ludo:update_settings', { code: room.code, settings: patch }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleStartMatch = async () => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<{ room: LudoRoomState; state: LudoState }>((ack) =>
      socket.emit('ludo:start', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleRollDice = async () => {
    const socket = socketRef.current;
    if (!socket || !room || !isYourTurn || isAnimating) return;
    setErrorBn(null);
    const res = await emitLudoAck<{ roll: unknown }>((ack) =>
      socket.emit('ludo:roll_dice', { code: room.code }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleTokenClick = async (tokenId: number) => {
    const socket = socketRef.current;
    if (!socket || !room || !isYourTurn || isAnimating) return;
    if (!legalTokenSet.has(tokenId)) return;
    setErrorBn(null);
    const res = await emitLudoAck<{ move: unknown }>((ack) =>
      socket.emit('ludo:move_token', { code: room.code, tokenId }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleQuickChat = async (presetId: LudoQuickChatPresetId) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    const res = await emitLudoAck<{ sent: true }>((ack) =>
      socket.emit('ludo:quick_chat', { code: room.code, presetId }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleLeaveRoom = async () => {
    const socket = socketRef.current;
    const code = room?.code;
    clearAnimTimers();
    sessionRef.current = null;
    clearStoredLudoSession();
    syncRoomUrl(null);
    if (socket && code) {
      await emitLudoAck<{ left: true }>((ack) => socket.emit('ludo:leave', { code }, ack));
    }
    setRoom(null);
    setGameState(null);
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
      setErrorBn('কপি করা যায়নি, অনুগ্রহ করে হাতে লিখে শেয়ার করুন।');
    }
  };

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      ludoSound.setMuted(next);
      return next;
    });
  };

  // =========================================================================
  // VIEW 1: Playing / Finished Authoritative Online Match
  // =========================================================================
  if (room && gameState && (room.status === 'playing' || room.status === 'finished')) {
    const activePlayer = gameState.players[gameState.turnIndex];
    const canHumanRoll =
      isYourTurn && gameState.turnPhase === 'awaiting_roll' && !isAnimating;

    return (
      <div className="space-y-2 p-2 sm:space-y-3 sm:p-4">
        {/* Online Match Top Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paddy-200 bg-paddy-50/70 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-paddy-800 px-2 py-0.5 font-mono font-extrabold text-white">
              রুম: {room.code}
            </span>
            <span
              className={`inline-flex items-center gap-1 font-bold ${
                connState === 'connected' ? 'text-paddy-800' : 'text-terracotta-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  connState === 'connected' ? 'bg-paddy-600' : 'animate-pulse bg-terracotta-600'
                }`}
              />
              {connState === 'connected' ? 'অনলাইন' : 'রিকানেক্ট হচ্ছে...'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="ludo-mute-toggle"
              onClick={toggleMute}
              className="cursor-pointer rounded-lg border border-cream-200 bg-white px-2 py-1 text-[11px] font-bold text-soil-700"
            >
              {muted ? '🔇 মিউট' : '🔊 শব্দ'}
            </button>
            <button
              type="button"
              data-testid="ludo-fast-toggle"
              onClick={() => setFastPace((p) => !p)}
              className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold ${
                fastPace
                  ? 'border-marigold-600 bg-marigold-400 text-paddy-950'
                  : 'border-cream-200 bg-white text-soil-700'
              }`}
            >
              ⚡ {fastPace ? 'দ্রুত' : 'স্বাভাবিক'}
            </button>
            <button
              type="button"
              data-testid="ludo-online-leave-btn"
              onClick={() => void handleLeaveRoom()}
              className="cursor-pointer rounded-lg border border-terracotta-500/30 bg-white px-2 py-1 text-[11px] font-bold text-terracotta-700 hover:bg-terracotta-100"
            >
              রুম ছাড়ুন
            </button>
          </div>
        </div>

        {/* Notices / Error alerts */}
        {errorBn && (
          <div className="rounded-xl border border-terracotta-500/40 bg-terracotta-100 px-3 py-1.5 text-xs font-bold text-terracotta-700">
            ⚠️ {errorBn}
          </div>
        )}
        {noticeBn && (
          <div
            data-testid="ludo-online-notice"
            className="rounded-xl border border-marigold-400/50 bg-marigold-100/80 px-3 py-1.5 text-xs font-bold text-soil-900"
          >
            {noticeBn}
          </div>
        )}

        <LudoHud
          state={gameState}
          statusBannerBn={statusBannerBn}
          yourPlayerIndex={yourSeatIndex}
          turnSecondsLeft={turnSecondsLeft}
        />

        <div className="relative">
          <div className="grid grid-cols-1 items-start gap-2.5 sm:gap-4 lg:grid-cols-12">
            {/* Board + Floating Quick Chat Bubble */}
            <div className="relative lg:col-span-8">
              <LudoBoard
                state={gameState}
                legalTokenIds={legalTokenSet}
                dangerTokenKeys={dangerTokenKeys}
                animatingToken={animatingToken}
                flyingBackTokens={flyingBackTokens}
                boardBurst={boardBurst}
                boardToast={boardToast}
                interactive={isYourTurn}
                canSkipAnimation={isAnimating}
                onTokenClick={(tokenId) => void handleTokenClick(tokenId)}
                onSkipAnimation={skipActiveAnimation}
              />

              {activeChatBubble && (
                <div
                  key={activeChatBubble.id}
                  data-testid="ludo-chat-bubble"
                  className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-cream-200 bg-white/95 px-3.5 py-1.5 text-xs font-extrabold text-soil-900 shadow-lg"
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: LUDO_COLOR_META[activeChatBubble.color].fill }}
                  />
                  <span>{activeChatBubble.playerName}:</span>
                  <span className="text-paddy-900">{activeChatBubble.textBn}</span>
                </div>
              )}
            </div>

            {/* Right Sidebar: Dice + Quick Chat + Player Connection Status */}
            <div className="flex flex-col gap-3 rounded-2xl border border-cream-200 bg-white p-3 shadow-xs sm:rounded-3xl sm:p-4 lg:col-span-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-4 w-4 rounded-full border border-white shadow-xs"
                    style={{ backgroundColor: LUDO_COLOR_META[activePlayer.color].fill }}
                  />
                  <span className="font-display text-base font-extrabold text-paddy-950">
                    {activePlayer.nameBn}
                  </span>
                </div>
                {isYourTurn && (
                  <span className="rounded-full bg-paddy-100 px-2.5 py-0.5 text-[11px] font-extrabold text-paddy-900">
                    আপনার চাল!
                  </span>
                )}
              </div>

              <LudoDice
                value={displayDie}
                activeColor={activePlayer.color}
                isRolling={isRolling}
                canRoll={canHumanRoll}
                awaitingMove={gameState.turnPhase === 'awaiting_move' && !isAnimating}
                isHumanTurn={isYourTurn}
                canSkipAnimation={isAnimating}
                onRoll={() => void handleRollDice()}
                onSkipAnimation={skipActiveAnimation}
              />

              {/* Quick Chat Preset Buttons (No free text) */}
              <div className="rounded-2xl border border-cream-200 bg-cream-50 p-2.5">
                <p className="mb-1.5 text-[11px] font-bold text-soil-600">💬 কুইক চ্যাট</p>
                <div className="flex flex-wrap gap-1.5">
                  {LUDO_QUICK_CHAT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`ludo-chat-preset-${preset.id}`}
                      onClick={() => void handleQuickChat(preset.id)}
                      className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2.5 py-1 text-xs font-bold text-soil-900 transition hover:border-paddy-500 hover:bg-paddy-50 active:scale-95"
                    >
                      {preset.textBn}
                    </button>
                  ))}
                </div>
                {recentChats.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-cream-200 pt-1.5">
                    {recentChats.map((c) => (
                      <div key={c.id} className="flex items-center gap-1.5 text-[11px] text-soil-700">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: LUDO_COLOR_META[c.color].fill }}
                        />
                        <strong className="text-soil-900">{c.playerName}:</strong>
                        <span>{c.textBn}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Seat connection status */}
              <div className="space-y-1 border-t border-cream-200 pt-2 text-[11px] text-soil-600">
                {room.players.map((p) => (
                  <div key={p.id} className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-semibold text-soil-900">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: LUDO_COLOR_META[p.color].fill }}
                      />
                      {p.name} {p.id === selfPlayerId ? '(আপনি)' : ''}
                    </span>
                    <span
                      className={`font-bold ${
                        p.aiTakeover
                          ? 'text-marigold-600'
                          : p.isAi
                            ? 'text-paddy-700'
                            : p.connected
                              ? 'text-paddy-700'
                              : 'text-terracotta-700'
                      }`}
                    >
                      {p.aiTakeover
                        ? '🤖 এআই দখল'
                        : p.isAi
                          ? '🤖 এআই'
                          : p.connected
                            ? '● যুক্ত'
                            : '○ বিচ্ছিন্ন'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Victory & Rankings Overlay */}
          {gameState.status === 'finished' && (
            <div
              className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-paddy-950/85 p-3 backdrop-blur-xs sm:rounded-3xl"
              role="status"
              aria-live="polite"
            >
              <div className="w-full max-w-md rounded-3xl border border-marigold-400/45 bg-cream-50 p-5 text-center shadow-2xl">
                <div className="text-4xl">🏆</div>
                <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                  {gameState.players[gameState.winnerIndex ?? 0].nameBn} জিতেছে!
                </h4>
                <p className="mt-1 text-xs text-soil-700">
                  মোট {toBanglaDigits(gameState.moveCount)} চালে ম্যাচ সম্পন্ন হয়েছে।
                </p>

                <div className="mt-4 space-y-2 rounded-2xl border border-cream-200 bg-white p-3 text-left">
                  {gameState.rankings.map((entry) => {
                    const meta = LUDO_COLOR_META[entry.color];
                    const maxTotalProgress = TOKENS_PER_PLAYER * (HOME_PROGRESS + 1);
                    const pct = Math.round((entry.totalProgress / maxTotalProgress) * 100);
                    return (
                      <div
                        key={entry.playerIndex}
                        className="flex items-center justify-between gap-2 rounded-xl border border-cream-100 bg-cream-50/70 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-extrabold text-paddy-900">
                            {RANK_LABELS_BN[entry.rank - 1] ?? `${toBanglaDigits(entry.rank)}ম`}
                          </span>
                          <span
                            className="h-3 w-3 rounded-full"
                            style={{ backgroundColor: meta.fill }}
                          />
                          <span className="font-bold text-soil-900">{entry.nameBn}</span>
                        </div>
                        <div className="flex items-center gap-2 font-semibold text-soil-700">
                          <span>ঘরে: {toBanglaDigits(entry.tokensHome)}/৪</span>
                          <span className="text-paddy-800">{toBanglaDigits(pct)}%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLeaveRoom()}
                    className="flex-1 cursor-pointer rounded-2xl bg-paddy-800 py-2.5 text-sm font-bold text-white hover:bg-paddy-900"
                  >
                    নতুন রুম
                  </button>
                  <button
                    type="button"
                    onClick={onBackHome}
                    className="cursor-pointer rounded-2xl border border-cream-200 bg-white px-4 py-2.5 text-sm font-bold text-soil-700"
                  >
                    হোমপেজ
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: Online Lobby (2–4 Players, Ready Toggle, Fill-with-AI, Share Link)
  // =========================================================================
  if (room && room.status === 'lobby') {
    const humans = room.players.filter((p) => !p.isAi);
    const allReady =
      humans.length >= LUDO_ONLINE_RULES.MIN_HUMANS_TO_START && humans.every((p) => p.ready);

    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
        {/* Big Room Code & Share Link */}
        <div className="rounded-3xl border border-marigold-400/50 bg-gradient-to-br from-marigold-100/70 to-cream-50 p-5 text-center shadow-xs">
          <p className="text-xs font-bold text-soil-600">লুডু অনলাইন রুম কোড (সর্বোচ্চ ৪ জন)</p>
          <div
            data-testid="ludo-online-room-code"
            className="mt-1 font-mono text-4xl font-black tracking-[0.22em] text-paddy-950 sm:text-5xl"
          >
            {room.code}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('code')}
              className="cursor-pointer rounded-xl border border-cream-200 bg-white px-3.5 py-2 text-xs font-bold text-paddy-900 shadow-2xs hover:bg-paddy-50"
            >
              {copiedKind === 'code' ? '✓ কোড কপি হয়েছে!' : '📋 কোড কপি করুন'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('link')}
              className="cursor-pointer rounded-xl border border-paddy-700 bg-paddy-800 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-paddy-900"
            >
              {copiedKind === 'link' ? '✓ লিংক কপি হয়েছে!' : '🔗 শেয়ার লিংক কপি (?room=...)'}
            </button>
          </div>
        </div>

        {errorBn && (
          <div className="rounded-2xl border border-terracotta-500/40 bg-terracotta-100 px-4 py-2.5 text-xs font-bold text-terracotta-700">
            ⚠️ {errorBn}
          </div>
        )}
        {noticeBn && (
          <div className="rounded-2xl border border-paddy-200 bg-paddy-50 px-4 py-2 text-xs font-bold text-paddy-900">
            {noticeBn}
          </div>
        )}

        {/* Joined Players (up to 4) */}
        <div className="rounded-3xl border border-cream-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="font-display text-base font-extrabold text-paddy-950">
              খেলোয়াড় তালিকা ({toBanglaDigits(room.players.length)}/৪)
            </h4>
            <span className="text-xs font-semibold text-soil-500">
              শুরু করতে কমপক্ষে ২ জন প্রস্তুত হতে হবে
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {room.players.map((p) => {
              const meta = LUDO_COLOR_META[p.color];
              return (
                <div
                  key={p.id}
                  data-testid={`ludo-lobby-player-${p.color}`}
                  className="flex items-center justify-between rounded-2xl border border-cream-200 bg-cream-50/70 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border-2 border-white shadow-xs"
                      style={{ backgroundColor: meta.fill }}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-soil-900">
                        {p.name} {p.id === selfPlayerId ? '(আপনি)' : ''}
                      </p>
                      <p className="text-[11px] font-semibold text-soil-500">
                        {meta.nameBn} {p.isHost ? '• হোস্ট' : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                      p.ready
                        ? 'bg-paddy-100 text-paddy-900'
                        : 'bg-cream-200/80 text-soil-600'
                    }`}
                  >
                    {p.ready ? '✓ প্রস্তুত' : 'অপেক্ষায়'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Host Room Settings */}
        <div className="rounded-3xl border border-cream-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-extrabold text-paddy-950">খালি আসনে এআই বসান</p>
              <p className="text-xs text-soil-500">
                ৪ জনের কম হলে বাকি রঙগুলোতে এআই বট যুক্ত হবে
              </p>
            </div>
            <button
              type="button"
              data-testid="ludo-online-fill-ai-toggle"
              disabled={!isHost}
              onClick={() => void handleUpdateSettings({ fillWithAi: !room.settings.fillWithAi })}
              className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                room.settings.fillWithAi
                  ? 'bg-paddy-800 text-white'
                  : 'border border-cream-200 bg-cream-50 text-soil-700'
              } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
            >
              {room.settings.fillWithAi ? '✓ চালু আছে' : 'বন্ধ আছে'}
            </button>
          </div>

          {room.settings.fillWithAi && (
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-cream-200 pt-3">
              <span className="text-xs font-bold text-soil-600">এআই-এর দক্ষতা:</span>
              <div className="flex gap-1.5">
                {(['easy', 'medium', 'hard'] as AiDifficulty[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    disabled={!isHost}
                    onClick={() => void handleUpdateSettings({ aiDifficulty: diff })}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      room.settings.aiDifficulty === diff
                        ? 'bg-marigold-500 text-paddy-950'
                        : 'border border-cream-200 bg-cream-50 text-soil-700'
                    } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
                  >
                    {LUDO_AI_LABELS_BN[diff]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-testid="ludo-online-ready-btn"
            disabled={busyAction}
            onClick={() => void handleToggleReady()}
            className={`flex-1 cursor-pointer rounded-2xl py-3 font-display text-base font-extrabold shadow-sm transition ${
              selfPlayer?.ready
                ? 'border border-paddy-600 bg-paddy-100 text-paddy-900'
                : 'bg-marigold-500 text-paddy-950 hover:bg-marigold-400'
            }`}
          >
            {selfPlayer?.ready ? '✓ প্রস্তুত আছি (বাতিল করুন)' : '✋ প্রস্তুত হোন'}
          </button>

          {isHost && (
            <button
              type="button"
              data-testid="ludo-online-start-btn"
              disabled={!allReady || busyAction}
              onClick={() => void handleStartMatch()}
              className={`flex-1 rounded-2xl py-3 font-display text-base font-extrabold text-white shadow-md transition ${
                allReady
                  ? 'cursor-pointer bg-gradient-to-r from-paddy-800 to-paddy-700 hover:from-paddy-900 hover:to-paddy-800'
                  : 'cursor-not-allowed bg-soil-500/60'
              }`}
            >
              ▶ খেলা শুরু করুন
            </button>
          )}

          <button
            type="button"
            data-testid="ludo-online-leave-btn"
            onClick={() => void handleLeaveRoom()}
            className="cursor-pointer rounded-2xl border border-terracotta-500/40 bg-white px-4 py-3 text-sm font-bold text-terracotta-700 hover:bg-terracotta-100"
          >
            রুম ছাড়ুন
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: Create or Join Online Ludo Room
  // =========================================================================
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-paddy-100 px-3 py-1 text-xs font-bold text-paddy-900">
            🌐 ২–৪ জন অনলাইন মাল্টিপ্লেয়ার
          </span>
          <h4 className="mt-1.5 font-display text-2xl font-extrabold text-paddy-950">
            অনলাইন লুডু রুম
          </h4>
        </div>
        <button
          type="button"
          onClick={onBackToOffline}
          className="cursor-pointer rounded-xl border border-cream-200 bg-white px-3 py-1.5 text-xs font-bold text-soil-700 hover:bg-cream-100"
        >
          ← অফলাইনে খেলুন
        </button>
      </div>

      {/* Connection status indicator */}
      <div
        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
          connState === 'connected'
            ? 'border-paddy-200 bg-paddy-50 text-paddy-900'
            : connState === 'error'
              ? 'border-terracotta-500/40 bg-terracotta-100 text-terracotta-700'
              : 'border-marigold-400/50 bg-marigold-100 text-soil-900'
        }`}
      >
        <span
          className={`h-2.5 w-2.5 rounded-full ${
            connState === 'connected'
              ? 'bg-paddy-600'
              : connState === 'error'
                ? 'bg-terracotta-600'
                : 'animate-pulse bg-marigold-600'
          }`}
        />
        {connState === 'connected'
          ? 'সার্ভারের সাথে সংযুক্ত — রুম তৈরি বা যোগ দিন!'
          : connState === 'error'
            ? 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।'
            : 'সার্ভারের সাথে সংযুক্ত হচ্ছে...'}
      </div>

      {errorBn && (
        <div className="rounded-2xl border border-terracotta-500/40 bg-terracotta-100 px-4 py-2.5 text-xs font-bold text-terracotta-700">
          ⚠️ {errorBn}
        </div>
      )}

      {/* Create / Join Tabs */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-cream-200/70 p-1">
        <button
          type="button"
          onClick={() => {
            setEntryTab('create');
            setErrorBn(null);
          }}
          className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold transition ${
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
          className={`cursor-pointer rounded-xl py-2.5 text-xs font-extrabold transition ${
            entryTab === 'join' ? 'bg-white text-paddy-950 shadow-xs' : 'text-soil-700'
          }`}
        >
          কোড দিয়ে যোগ দিন
        </button>
      </div>

      {/* Form */}
      <div className="space-y-3 rounded-3xl border border-cream-200 bg-white p-4 shadow-xs">
        <div>
          <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="ludo-guest-name">
            আপনার নাম (২–২০ অক্ষর)
          </label>
          <input
            id="ludo-guest-name"
            data-testid="ludo-online-name"
            type="text"
            maxLength={20}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="যেমন: রাফি / তানিয়া"
            className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 text-sm font-semibold text-soil-900 outline-none focus:border-paddy-600 focus:bg-white"
          />
        </div>

        {entryTab === 'join' && (
          <div>
            <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="ludo-room-code">
              ৬ অক্ষরের রুম কোড
            </label>
            <input
              id="ludo-room-code"
              data-testid="ludo-online-code-input"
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
            data-testid="ludo-online-create-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleCreateRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md transition hover:from-paddy-900 hover:to-paddy-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyAction ? 'তৈরি হচ্ছে...' : '🎲 লুডু রুম তৈরি করুন'}
          </button>
        ) : (
          <button
            type="button"
            data-testid="ludo-online-join-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleJoinRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-marigold-600 to-terracotta-600 py-3 font-display text-base font-extrabold text-white shadow-md transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyAction ? 'যুক্ত হচ্ছে...' : '🚪 রুমে যোগ দিন'}
          </button>
        )}
      </div>
    </div>
  );
}
