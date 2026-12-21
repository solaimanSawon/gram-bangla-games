import {
  SNAKES_LADDERS_QUICK_CHAT_PRESETS,
  type SnakesLaddersOnlineSettings,
  type SnakesLaddersQuickChatMessage,
  type SnakesLaddersQuickChatPresetId,
  type SnakesLaddersRolledBroadcast,
  type SnakesLaddersRoomState,
  type SnakesLaddersSessionCredentials,
} from '@gram-bangla/shared';
import {
  SNAKES_LADDERS_CONFIG as CFG,
  computeSnakesLaddersHash,
  getSquareCoords,
  type SnakesLaddersRollRecord,
  type SnakesLaddersState,
} from '@gram-bangla/shared/snakes-ladders';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { SnakesLaddersAudio } from '../../games/snakes-ladders/audio';
import {
  createSnakesLaddersSocket,
  emitWithAck,
  type SnakesLaddersSocket,
} from '../../games/snakes-ladders/online/socketClient';
import { SnakesLaddersBoard, SnakesLaddersDice } from './SnakesLaddersBoard';

interface SnakesLaddersOnlineViewProps {
  initialRoomCode?: string;
  onBackToOffline: () => void;
  onBackHome: () => void;
}

interface StoredSlSession {
  code: string;
  selfPlayerId: string;
  reconnectToken: string;
  displayName: string;
}

const SESSION_KEY = 'gram_bangla_sl_session';
const NAME_STORAGE_KEY = 'gram_bangla_guest_name';

export function loadStoredSnakesLaddersSession(): StoredSlSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<StoredSlSession>;
    if (
      typeof p.code === 'string' &&
      typeof p.selfPlayerId === 'string' &&
      typeof p.reconnectToken === 'string' &&
      p.code.length === 6 &&
      p.reconnectToken.length >= 16
    ) {
      return {
        code: p.code,
        selfPlayerId: p.selfPlayerId,
        reconnectToken: p.reconnectToken,
        displayName: typeof p.displayName === 'string' ? p.displayName : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(s: StoredSlSession): void {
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
      url.searchParams.set('game', 'snakes-ladders');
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

export function SnakesLaddersOnlineView({
  initialRoomCode,
  onBackToOffline,
  onBackHome,
}: SnakesLaddersOnlineViewProps) {
  const normalizedInitialCode = (initialRoomCode ?? '').trim().toUpperCase().slice(0, 6);

  const socketRef = useRef<SnakesLaddersSocket | null>(null);
  const sessionRef = useRef<StoredSlSession | null>(loadStoredSnakesLaddersSession());
  const audioRef = useRef<SnakesLaddersAudio>(new SnakesLaddersAudio());
  const animRunIdRef = useRef(0);
  const chatTimerRef = useRef<number | null>(null);

  const [connState, setConnState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [entryTab, setEntryTab] = useState<'create' | 'join'>(
    normalizedInitialCode.length > 0 ? 'join' : 'create',
  );
  const [displayName, setDisplayName] = useState<string>(() => loadSavedGuestName());
  const [joinCode, setJoinCode] = useState<string>(normalizedInitialCode);

  const [selfPlayerId, setSelfPlayerId] = useState<string>('');
  const [room, setRoom] = useState<SnakesLaddersRoomState | null>(null);
  const [gameState, setGameState] = useState<SnakesLaddersState | null>(null);
  const [displayPositions, setDisplayPositions] = useState<number[]>([]);
  const [glideToken, setGlideToken] = useState<{ playerIndex: number; x: number; y: number } | null>(
    null,
  );
  const [diceValue, setDiceValue] = useState<number>(1);
  const [rollingAnim, setRollingAnim] = useState<boolean>(false);
  const [jumpBanner, setJumpBanner] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [activeChatBubble, setActiveChatBubble] = useState<SnakesLaddersQuickChatMessage | null>(
    null,
  );
  const [recentChats, setRecentChats] = useState<SnakesLaddersQuickChatMessage[]>([]);
  const [errorBn, setErrorBn] = useState<string | null>(null);
  const [noticeBn, setNoticeBn] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  const animateServerRoll = useCallback(
    (roll: SnakesLaddersRollRecord, finalState: SnakesLaddersState) => {
      const runId = ++animRunIdRef.current;
      const audio = audioRef.current;

      setDiceValue(roll.dice);
      setRollingAnim(true);
      setJumpBanner(null);
      audio.playDiceRoll();

      const startPositions = finalState.players.map((p, idx) =>
        idx === roll.playerIndex ? roll.from : p.position,
      );
      setDisplayPositions(startPositions);

      const finish = () => {
        if (animRunIdRef.current !== runId) return;
        setRollingAnim(false);
        setGlideToken(null);
        setDisplayPositions(finalState.players.map((p) => p.position));
        if (roll.won) audio.playWin();
        else if (roll.dice === 6 && !roll.threeSixesCancelled) audio.playSix();
      };

      window.setTimeout(() => {
        if (animRunIdRef.current !== runId) return;
        setRollingAnim(false);

        if (roll.stepPath.length === 0) {
          finish();
          return;
        }

        let stepIdx = 0;
        const hopNext = () => {
          if (animRunIdRef.current !== runId) return;
          if (stepIdx < roll.stepPath.length) {
            const sq = roll.stepPath[stepIdx++];
            audio.playHop();
            setDisplayPositions((prev) => {
              const next = [...prev];
              next[roll.playerIndex] = sq;
              return next;
            });
            window.setTimeout(hopNext, 115);
            return;
          }

          if (roll.jumpKind) {
            const fromPt = getSquareCoords(roll.landedSquare);
            const toPt = getSquareCoords(roll.to);
            if (roll.jumpKind === 'ladder') {
              audio.playLadder();
              setJumpBanner(`🪜 মই বেয়ে ওঠা! ${toBanglaDigits(roll.landedSquare)} → ${toBanglaDigits(roll.to)}`);
            } else {
              audio.playSnake();
              setJumpBanner(`🐍 সাপে কাটল! ${toBanglaDigits(roll.landedSquare)} → ${toBanglaDigits(roll.to)}`);
            }

            const startTs = performance.now();
            const duration = 380;
            const glideStep = (now: number) => {
              if (animRunIdRef.current !== runId) return;
              const t = Math.min(1, (now - startTs) / duration);
              const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
              setGlideToken({
                playerIndex: roll.playerIndex,
                x: fromPt.x + (toPt.x - fromPt.x) * ease,
                y: fromPt.y + (toPt.y - fromPt.y) * ease,
              });
              if (t < 1) {
                window.requestAnimationFrame(glideStep);
              } else {
                finish();
                window.setTimeout(() => {
                  if (animRunIdRef.current === runId) setJumpBanner(null);
                }, 1400);
              }
            };
            window.requestAnimationFrame(glideStep);
            return;
          }

          finish();
        };

        hopNext();
      }, 200);
    },
    [],
  );

  const applyCredentials = useCallback((creds: SnakesLaddersSessionCredentials, nameHint: string) => {
    const stored: StoredSlSession = {
      code: creds.room.code,
      selfPlayerId: creds.selfPlayerId,
      reconnectToken: creds.reconnectToken,
      displayName:
        nameHint || creds.room.players.find((p) => p.id === creds.selfPlayerId)?.name || '',
    };
    sessionRef.current = stored;
    saveSession(stored);
    syncRoomUrl(creds.room.code);

    animRunIdRef.current += 1;
    setSelfPlayerId(creds.selfPlayerId);
    setRoom(creds.room);
    setGameState(creds.state);
    setGlideToken(null);
    setRollingAnim(false);
    setErrorBn(null);
    if (creds.state) {
      setDisplayPositions(creds.state.players.map((p) => p.position));
      if (creds.state.lastRoll) setDiceValue(creds.state.lastRoll.dice);
    } else {
      setDisplayPositions([]);
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    const socket = createSnakesLaddersSocket();
    socketRef.current = socket;

    const attemptReconnect = async () => {
      const saved = sessionRef.current;
      if (!saved || disposed) return;
      if (normalizedInitialCode && normalizedInitialCode !== saved.code) return;

      const res = await emitWithAck<SnakesLaddersSessionCredentials>((ack) =>
        socket.emit('sl:reconnect', { code: saved.code, reconnectToken: saved.reconnectToken }, ack),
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

    socket.on('sl:room_updated', ({ room: updated, noticeBn: msg }) => {
      if (disposed) return;
      setRoom(updated);
      if (msg) setNoticeBn(msg);
    });

    socket.on('sl:match_started', ({ room: updated, state: nextState, noticeBn: msg }) => {
      if (disposed) return;
      animRunIdRef.current += 1;
      setRoom(updated);
      setGameState(nextState);
      setDisplayPositions(nextState.players.map((p) => p.position));
      setGlideToken(null);
      setRollingAnim(false);
      setDiceValue(1);
      setErrorBn(null);
      if (msg) setNoticeBn(msg);
    });

    socket.on('sl:rolled', (payload: SnakesLaddersRolledBroadcast) => {
      if (disposed) return;
      setRoom(payload.room);
      setGameState(payload.state);
      if (payload.noticeBn) setNoticeBn(payload.noticeBn);
      animateServerRoll(payload.roll, payload.state);
    });

    socket.on('sl:state_sync', ({ room: updated, state: nextState, noticeBn: msg }) => {
      if (disposed) return;
      animRunIdRef.current += 1;
      setRoom(updated);
      setGameState(nextState);
      setGlideToken(null);
      setRollingAnim(false);
      if (nextState) {
        setDisplayPositions(nextState.players.map((p) => p.position));
      }
      if (msg) setNoticeBn(msg);
    });

    socket.on('sl:quick_chat', (msg) => {
      if (disposed) return;
      setActiveChatBubble(msg);
      setRecentChats((prev) => [msg, ...prev].slice(0, 3));
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      chatTimerRef.current = window.setTimeout(() => {
        chatTimerRef.current = null;
        setActiveChatBubble((cur) => (cur?.id === msg.id ? null : cur));
      }, 3600);
    });

    socket.on('sl:closed', ({ reasonBn }) => {
      if (disposed) return;
      animRunIdRef.current += 1;
      sessionRef.current = null;
      clearSession();
      syncRoomUrl(null);
      setRoom(null);
      setGameState(null);
      setDisplayPositions([]);
      setErrorBn(reasonBn);
    });

    socket.connect();

    return () => {
      disposed = true;
      animRunIdRef.current += 1;
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [animateServerRoll, applyCredentials, normalizedInitialCode]);

  useEffect(() => {
    if (!room || room.status !== 'playing' || !room.turnDeadlineMs) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((room.turnDeadlineMs! - Date.now()) / 1000)));
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [room]);

  const selfPlayer = useMemo(
    () => room?.players.find((p) => p.id === selfPlayerId) ?? null,
    [room, selfPlayerId],
  );
  const isHost = Boolean(room && selfPlayerId && room.hostPlayerId === selfPlayerId);
  const isYourTurn = Boolean(
    room &&
      room.status === 'playing' &&
      gameState &&
      gameState.phase === 'playing' &&
      selfPlayer &&
      selfPlayer.seatIndex === gameState.currentTurn &&
      !selfPlayer.isAi,
  );

  const handleCreateRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<SnakesLaddersSessionCredentials>((ack) =>
      socket.emit('sl:create', { displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('সাপ-লুডু রুম তৈরি হয়েছে! কোড বা লিংক বন্ধুদের পাঠান।');
  };

  const handleJoinRoom = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<SnakesLaddersSessionCredentials>((ack) =>
      socket.emit('sl:join', { code: joinCode.trim().toUpperCase(), displayName }, ack),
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
    const res = await emitWithAck<{ room: SnakesLaddersRoomState }>((ack) =>
      socket.emit('sl:toggle_ready', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleUpdateSettings = async (patch: Partial<SnakesLaddersOnlineSettings>) => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setErrorBn(null);
    const res = await emitWithAck<{ room: SnakesLaddersRoomState }>((ack) =>
      socket.emit('sl:update_settings', { code: room.code, settings: patch }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleStartMatch = async () => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ room: SnakesLaddersRoomState; state: SnakesLaddersState }>(
      (ack) => socket.emit('sl:start', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleRoll = async () => {
    audioRef.current.unlock();
    const socket = socketRef.current;
    if (!socket || !room || !isYourTurn || busyAction) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitWithAck<{ roll: SnakesLaddersRollRecord }>((ack) =>
      socket.emit('sl:roll', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleRequestRematch = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    const res = await emitWithAck<{ room: SnakesLaddersRoomState; started: boolean }>((ack) =>
      socket.emit('sl:request_rematch', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleQuickChat = async (presetId: SnakesLaddersQuickChatPresetId) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    const res = await emitWithAck<{ sent: true }>((ack) =>
      socket.emit('sl:quick_chat', { code: room.code, presetId }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleLeaveRoom = async () => {
    const socket = socketRef.current;
    const code = room?.code;
    sessionRef.current = null;
    clearSession();
    syncRoomUrl(null);
    if (socket && code) {
      await emitWithAck<{ left: true }>((ack) => socket.emit('sl:leave', { code }, ack));
    }
    setRoom(null);
    setGameState(null);
    setDisplayPositions([]);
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

  // =========================================================================
  // VIEW 1: Active / Finished Online Match
  // =========================================================================
  if (room && gameState && (room.status === 'playing' || room.status === 'finished')) {
    const hash = computeSnakesLaddersHash(gameState);
    const selfRequestedRematch = room.rematchRequestedBy.includes(selfPlayerId);
    const winner =
      gameState.winnerIndex !== null ? gameState.players[gameState.winnerIndex] : null;

    return (
      <div
        data-testid="sl-online-stage"
        data-turn={gameState.currentTurn}
        data-turns={gameState.turnCount}
        data-positions={gameState.players.map((p) => p.position).join('-')}
        data-hash={hash}
        className="space-y-2.5 p-2.5 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paddy-200 bg-paddy-50/70 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-paddy-800 px-2 py-0.5 font-mono font-extrabold text-white">
              রুম: {room.code}
            </span>
            <span className="font-bold text-paddy-900">
              সাপ-লুডু ({toBanglaDigits(gameState.players.length)} জন)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {secondsLeft !== null && room.status === 'playing' && (
              <span
                className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                  secondsLeft <= 10
                    ? 'animate-pulse bg-terracotta-600 text-white'
                    : 'bg-white text-paddy-900'
                }`}
              >
                ⏱ {toBanglaDigits(secondsLeft)} সে.
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setSoundEnabled((prev) => {
                  const next = !prev;
                  audioRef.current.enabled = next;
                  return next;
                });
              }}
              className="cursor-pointer rounded-lg border border-cream-200 bg-white px-2 py-1 text-[11px] font-bold text-soil-700"
            >
              {soundEnabled ? '🔊 শব্দ' : '🔇 মিউট'}
            </button>
            <button
              type="button"
              data-testid="sl-online-leave-btn"
              onClick={() => void handleLeaveRoom()}
              className="cursor-pointer rounded-lg border border-terracotta-500/30 bg-white px-2.5 py-1 text-[11px] font-bold text-terracotta-700"
            >
              রুম ছাড়ুন
            </button>
          </div>
        </div>

        {/* Players Strip */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {gameState.players.map((p, idx) => {
            const roomP = room.players[idx];
            const isTurn = room.status === 'playing' && gameState.currentTurn === idx;
            const isSelf = roomP?.id === selfPlayerId;
            const pal = CFG.COLOR_HEX[p.color];
            return (
              <div
                key={p.color}
                className={`rounded-2xl border px-2.5 py-2 transition ${
                  isTurn
                    ? 'border-paddy-700 bg-white ring-2 ring-paddy-500/30'
                    : 'border-cream-200 bg-white/80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 truncate">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-white shadow-xs"
                      style={{ backgroundColor: pal.fill }}
                    />
                    <span className="truncate text-xs font-extrabold text-soil-900">
                      {p.nameBn} {isSelf ? '(আপনি)' : ''}
                      {roomP?.aiTakeover ? ' 🤖' : ''}
                    </span>
                  </div>
                  {isTurn && (
                    <span className="shrink-0 rounded-md bg-paddy-800 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {isSelf ? 'আপনার!' : 'চাল'}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs font-bold text-soil-600">
                  ঘর:{' '}
                  <strong className="font-display text-sm text-paddy-950">
                    {toBanglaDigits(p.position)}/১০০
                  </strong>
                </p>
              </div>
            );
          })}
        </div>

        {errorBn && (
          <div className="rounded-xl border border-terracotta-500/40 bg-terracotta-100 px-3 py-1.5 text-xs font-bold text-terracotta-700">
            ⚠️ {errorBn}
          </div>
        )}
        {(noticeBn || gameState.messageBn) && (
          <div
            data-testid="sl-online-notice"
            className="rounded-xl border border-marigold-400/50 bg-marigold-100/80 px-3 py-1.5 text-xs font-bold text-soil-900"
          >
            {noticeBn ?? gameState.messageBn}
          </div>
        )}

        {/* Board + Overlays */}
        <div className="relative">
          <SnakesLaddersBoard
            players={gameState.players}
            displayPositions={displayPositions}
            glideToken={glideToken}
            currentTurn={gameState.currentTurn}
            highlightSquare={gameState.lastRoll?.to ?? null}
            testId="sl-online-board"
          />

          {jumpBanner && (
            <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center">
              <div className="rounded-2xl border-2 border-marigold-400 bg-paddy-950/90 px-4 py-2 text-sm font-extrabold text-marigold-300 shadow-xl">
                {jumpBanner}
              </div>
            </div>
          )}

          {activeChatBubble && (
            <div
              key={activeChatBubble.id}
              data-testid="sl-chat-bubble"
              className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-cream-200 bg-white/95 px-3.5 py-1.5 text-xs font-extrabold text-soil-900 shadow-lg"
            >
              <span>{activeChatBubble.playerName}:</span>
              <span className="text-paddy-900">{activeChatBubble.textBn}</span>
            </div>
          )}

          {room.status === 'finished' && (
            <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-paddy-950/85 p-4 backdrop-blur-xs">
              <div className="w-full max-w-sm rounded-3xl border border-marigold-400/50 bg-cream-50 p-6 text-center shadow-2xl">
                <div className="text-4xl">🏆</div>
                <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                  {winner?.nameBn ?? 'বিজয়ী'} জিতেছে!
                </h4>
                <div className="mt-3 space-y-1.5 rounded-2xl border border-cream-200 bg-white p-3 text-xs font-bold">
                  {gameState.rankings.map((pIdx, rank) => {
                    const pl = gameState.players[pIdx];
                    return (
                      <div key={pl.color} className="flex items-center justify-between">
                        <span>
                          {toBanglaDigits(rank + 1)}. {pl.nameBn}
                        </span>
                        <span className="text-paddy-900">ঘর {toBanglaDigits(pl.position)}</span>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  data-testid="sl-online-rematch-btn"
                  disabled={selfRequestedRematch || busyAction}
                  onClick={() => void handleRequestRematch()}
                  className="mt-4 w-full cursor-pointer rounded-2xl bg-paddy-800 py-3 font-display text-base font-extrabold text-white disabled:opacity-60"
                >
                  {selfRequestedRematch ? '⏳ সবার সম্মতির অপেক্ষায়...' : '🔄 আবার খেলুন'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Roll Dice Control + Quick Chat */}
        <div className="mx-auto flex w-full max-w-[540px] flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-cream-200 bg-white p-3">
            <div className="flex items-center gap-3">
              <SnakesLaddersDice value={diceValue} rolling={rollingAnim} />
              <div>
                <p className="text-xs font-extrabold text-paddy-950">
                  {isYourTurn ? 'আপনার চাল — ছক্কা চালুন!' : 'প্রতিপক্ষের চালের অপেক্ষা...'}
                </p>
                <p className="text-[11px] text-soil-500">
                  সর্বশেষ ছক্কা: {toBanglaDigits(diceValue)}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="sl-online-roll-btn"
              disabled={!isYourTurn || busyAction}
              onClick={() => void handleRoll()}
              className={`rounded-2xl px-6 py-3 font-display text-base font-extrabold text-white shadow-md transition ${
                isYourTurn
                  ? 'cursor-pointer bg-gradient-to-r from-paddy-800 to-paddy-700 hover:from-paddy-900 hover:to-paddy-800 active:scale-95'
                  : 'cursor-not-allowed bg-soil-500/50'
              }`}
            >
              🎲 ছক্কা চালুন
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-cream-200 bg-white p-2.5">
            <span className="text-[11px] font-bold text-soil-600">💬 চ্যাট:</span>
            {SNAKES_LADDERS_QUICK_CHAT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`sl-chat-preset-${preset.id}`}
                onClick={() => void handleQuickChat(preset.id)}
                className="cursor-pointer rounded-xl border border-cream-200 bg-cream-50 px-2 py-1 text-xs font-bold text-soil-900 hover:border-paddy-500 hover:bg-paddy-50"
              >
                {preset.textBn}
              </button>
            ))}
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
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: Lobby
  // =========================================================================
  if (room && room.status === 'lobby') {
    const canStart = room.players.length >= 2 && room.players.every((p) => p.ready);
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
        <div className="rounded-3xl border border-marigold-400/50 bg-gradient-to-br from-marigold-100/70 to-cream-50 p-5 text-center">
          <p className="text-xs font-bold text-soil-600">সাপ-লুডু অনলাইন রুম কোড (২–৪ জন)</p>
          <div
            data-testid="sl-online-room-code"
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

        <div className="rounded-3xl border border-cream-200 bg-white p-4">
          <h4 className="mb-2.5 font-display text-base font-extrabold text-paddy-950">
            খেলোয়াড় ({toBanglaDigits(room.players.length)}/৪)
          </h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {room.players.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-cream-200 bg-cream-50/70 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: CFG.COLOR_HEX[p.color].fill }}
                  />
                  <div>
                    <p className="text-sm font-extrabold text-soil-900">
                      {p.name} {p.id === selfPlayerId ? '(আপনি)' : ''}
                    </p>
                    <p className="text-[11px] font-semibold text-soil-500">
                      {CFG.COLOR_LABELS_BN[p.color]} {p.isHost ? '• হোস্ট' : ''}
                    </p>
                  </div>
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

        <div className="grid grid-cols-1 gap-3 rounded-3xl border border-cream-200 bg-white p-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-bold text-soil-600">খালি আসন এআই দিয়ে পূরণ</p>
            <button
              type="button"
              data-testid="sl-setting-fill-ai"
              disabled={!isHost}
              onClick={() => void handleUpdateSettings({ fillWithAi: !room.settings.fillWithAi })}
              className={`w-full rounded-xl border py-2 text-xs font-bold ${
                room.settings.fillWithAi
                  ? 'border-paddy-700 bg-paddy-100 text-paddy-900'
                  : 'border-cream-200 bg-cream-50 text-soil-600'
              } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
            >
              {room.settings.fillWithAi ? '🤖 চালু আছে (৪ জন পূর্ণ)' : 'বন্ধ আছে'}
            </button>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold text-soil-600">৬ দিয়ে শুরু নিয়ম</p>
            <button
              type="button"
              data-testid="sl-setting-require-six"
              disabled={!isHost}
              onClick={() =>
                void handleUpdateSettings({ requireSixToStart: !room.settings.requireSixToStart })
              }
              className={`w-full rounded-xl border py-2 text-xs font-bold ${
                room.settings.requireSixToStart
                  ? 'border-paddy-700 bg-paddy-100 text-paddy-900'
                  : 'border-cream-200 bg-cream-50 text-soil-600'
              } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
            >
              {room.settings.requireSixToStart ? '🎲 চালু (৬ ছাড়া উঠবে না)' : 'বন্ধ (যেকোনো চালে শুরু)'}
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-testid="sl-online-ready-btn"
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
              data-testid="sl-online-start-btn"
              disabled={!canStart || busyAction}
              onClick={() => void handleStartMatch()}
              className={`flex-1 rounded-2xl py-3 font-display text-base font-extrabold text-white ${
                canStart
                  ? 'cursor-pointer bg-paddy-800 hover:bg-paddy-900'
                  : 'cursor-not-allowed bg-soil-500/60'
              }`}
            >
              ▶ খেলা শুরু করুন
            </button>
          )}

          <button
            type="button"
            data-testid="sl-online-leave-btn"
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
            🌐 অনলাইন ২–৪ জন • লাইভ সিঙ্ক
          </span>
          <h4 className="mt-1.5 font-display text-2xl font-extrabold text-paddy-950">
            অনলাইন সাপ-লুডু রুম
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
          <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="sl-guest-name">
            আপনার নাম (২–২০ অক্ষর)
          </label>
          <input
            id="sl-guest-name"
            data-testid="sl-online-name"
            type="text"
            maxLength={20}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="যেমন: মিম / আরিফ"
            className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 text-sm font-semibold text-soil-900 outline-none focus:border-paddy-600 focus:bg-white"
          />
        </div>

        {entryTab === 'join' && (
          <div>
            <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="sl-room-code">
              ৬ অক্ষরের রুম কোড
            </label>
            <input
              id="sl-room-code"
              data-testid="sl-online-code-input"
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
            data-testid="sl-online-create-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleCreateRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md disabled:opacity-60"
          >
            🪜 সাপ-লুডু রুম তৈরি করুন
          </button>
        ) : (
          <button
            type="button"
            data-testid="sl-online-join-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleJoinRoom()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-paddy-700 py-3 font-display text-base font-extrabold text-white shadow-md disabled:opacity-60"
          >
            🚪 রুমে যোগ দিন
          </button>
        )}
      </div>
    </div>
  );
}
