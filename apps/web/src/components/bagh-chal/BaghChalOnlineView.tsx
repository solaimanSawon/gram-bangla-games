import {
  BOARD_QUICK_CHAT_PRESETS,
  type BaghChalHostSidePref,
  type BaghChalRoomState,
  type BaghChalSessionCredentials,
  type BoardQuickChatMessage,
  type BoardQuickChatPresetId,
} from '@gram-bangla/shared';
import {
  TIGER_WIN_CAPTURES,
  TOTAL_GOATS,
  getBlockedTigerPoints,
  getGoatPlacementMoves,
  getStepMovesFrom,
  getTigerCapturesFrom,
  type BaghChalMove,
  type BaghChalState,
  type Side as BaghChalSide,
} from '@gram-bangla/shared/bagh-chal';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  createLudoSocket,
  emitLudoAck,
  type LudoSocket,
} from '../../games/ludo/online/socketClient';
import { BaghChalBoard } from './BaghChalBoard';

interface BaghChalOnlineViewProps {
  initialRoomCode?: string;
  onBackToOffline: () => void;
  onBackHome: () => void;
}

interface StoredBcSession {
  code: string;
  selfPlayerId: string;
  reconnectToken: string;
  displayName: string;
}

const SESSION_KEY = 'gram_bangla_bc_session';
const NAME_KEY = 'gram_bangla_guest_name';

const SIDE_PREF_OPTIONS: readonly { key: BaghChalHostSidePref; labelBn: string }[] = [
  { key: 'goat', labelBn: '🐐 ছাগল (প্রথম চাল)' },
  { key: 'tiger', labelBn: '🐅 বাঘ (দ্বিতীয় চাল)' },
  { key: 'random', labelBn: '🎲 র‍্যান্ডম' },
];

export function loadStoredBaghChalSession(): StoredBcSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<StoredBcSession>;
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

function saveSession(s: StoredBcSession): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    window.sessionStorage.setItem(NAME_KEY, s.displayName);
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

function loadGuestName(): string {
  try {
    return window.sessionStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function syncRoomUrl(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('game', 'bagh-chal');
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

function sideLabelBn(side: BaghChalSide | null): string {
  if (side === 'goat') return '🐐 ছাগল';
  if (side === 'tiger') return '🐅 বাঘ';
  return 'অনির্ধারিত';
}

export function BaghChalOnlineView({
  initialRoomCode,
  onBackToOffline,
  onBackHome,
}: BaghChalOnlineViewProps) {
  const normalizedInitialCode = (initialRoomCode ?? '').trim().toUpperCase().slice(0, 6);

  const socketRef = useRef<LudoSocket | null>(null);
  const sessionRef = useRef<StoredBcSession | null>(loadStoredBaghChalSession());
  const chatTimerRef = useRef<number | null>(null);

  const [connState, setConnState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [entryTab, setEntryTab] = useState<'create' | 'join'>(
    normalizedInitialCode.length > 0 ? 'join' : 'create',
  );
  const [displayName, setDisplayName] = useState<string>(() => loadGuestName());
  const [joinCode, setJoinCode] = useState<string>(normalizedInitialCode);

  const [room, setRoom] = useState<BaghChalRoomState | null>(null);
  const [gameState, setGameState] = useState<BaghChalState | null>(null);
  const [selfPlayerId, setSelfPlayerId] = useState<string>('');
  const [selectedPoint, setSelectedPoint] = useState<number | null>(null);
  const [confirmResign, setConfirmResign] = useState<boolean>(false);

  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [errorBn, setErrorBn] = useState<string | null>(null);
  const [noticeBn, setNoticeBn] = useState<string | null>(null);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number | null>(null);
  const [activeChatBubble, setActiveChatBubble] =
    useState<BoardQuickChatMessage<BaghChalSide> | null>(null);
  const [recentChats, setRecentChats] = useState<BoardQuickChatMessage<BaghChalSide>[]>([]);

  const applyCredentials = useCallback(
    (creds: BaghChalSessionCredentials, nameHint: string) => {
      const stored: StoredBcSession = {
        code: creds.room.code,
        selfPlayerId: creds.selfPlayerId,
        reconnectToken: creds.reconnectToken,
        displayName:
          nameHint || creds.room.players.find((p) => p.id === creds.selfPlayerId)?.name || '',
      };
      sessionRef.current = stored;
      saveSession(stored);
      syncRoomUrl(creds.room.code);
      setSelfPlayerId(creds.selfPlayerId);
      setRoom(creds.room);
      setGameState(creds.state);
      setSelectedPoint(null);
      setConfirmResign(false);
      setErrorBn(null);
    },
    [],
  );

  useEffect(() => {
    const socket = createLudoSocket();
    socketRef.current = socket;

    const attemptAutoReconnect = async () => {
      const saved = sessionRef.current;
      if (!saved) return;
      if (normalizedInitialCode && normalizedInitialCode !== saved.code) return;

      const res = await emitLudoAck<BaghChalSessionCredentials>((ack) =>
        socket.emit('bc:reconnect', { code: saved.code, reconnectToken: saved.reconnectToken }, ack),
      );
      if (res.ok) {
        applyCredentials(res.data, saved.displayName);
        setNoticeBn('🔄 আপনার আগের আসনে পুনরায় সংযুক্ত হয়েছে!');
      } else {
        sessionRef.current = null;
        clearSession();
      }
    };

    socket.on('connect', () => {
      setConnState('connected');
      setErrorBn((prev) => (prev && prev.includes('সার্ভারের সাথে সংযোগ') ? null : prev));
      void attemptAutoReconnect();
    });

    socket.on('connect_error', () => {
      setConnState('error');
      setErrorBn('সার্ভারের সাথে সংযোগ করা যাচ্ছে না। সার্ভার চালু আছে কিনা যাচাই করুন।');
    });

    socket.on('disconnect', () => {
      setConnState('connecting');
      setNoticeBn('⚠️ সংযোগ বিচ্ছিন্ন হয়েছে — পুনরায় সংযুক্ত হওয়ার চেষ্টা চলছে...');
    });

    socket.on('bc:room_updated', ({ room: updated, noticeBn: msg }) => {
      setRoom(updated);
      if (msg) setNoticeBn(msg);
    });

    socket.on('bc:match_started', ({ room: updated, state: nextState, noticeBn: msg }) => {
      setRoom(updated);
      setGameState(nextState);
      setSelectedPoint(null);
      setConfirmResign(false);
      setErrorBn(null);
      if (msg) setNoticeBn(msg);
    });

    socket.on('bc:moved', ({ room: updated, state: nextState, noticeBn: msg }) => {
      setRoom(updated);
      setGameState(nextState);
      setSelectedPoint(null);
      if (msg) setNoticeBn(msg);
      else setNoticeBn(null);
    });

    socket.on('bc:state_sync', ({ room: updated, state: synced, noticeBn: msg }) => {
      setRoom(updated);
      if (synced) {
        setGameState(synced);
        setSelectedPoint(null);
      }
      if (msg) setNoticeBn(msg);
    });

    socket.on('bc:timeout_warning', ({ room: updated, noticeBn: msg }) => {
      setRoom(updated);
      setNoticeBn(msg);
    });

    socket.on('bc:quick_chat', (msg) => {
      setActiveChatBubble(msg);
      setRecentChats((prev) => [msg, ...prev].slice(0, 3));
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      chatTimerRef.current = window.setTimeout(() => {
        chatTimerRef.current = null;
        setActiveChatBubble((cur) => (cur?.id === msg.id ? null : cur));
      }, 3600);
    });

    socket.on('bc:closed', ({ reasonBn }) => {
      sessionRef.current = null;
      clearSession();
      syncRoomUrl(null);
      setRoom(null);
      setGameState(null);
      setErrorBn(reasonBn);
    });

    socket.connect();

    return () => {
      if (chatTimerRef.current !== null) window.clearTimeout(chatTimerRef.current);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyCredentials, normalizedInitialCode]);

  useEffect(() => {
    if (!room || room.status !== 'playing' || !room.turnDeadlineMs) {
      setTurnSecondsLeft(null);
      return;
    }
    const tick = () => {
      setTurnSecondsLeft(Math.max(0, Math.ceil((room.turnDeadlineMs! - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [room]);

  const selfPlayer = useMemo(
    () => room?.players.find((p) => p.id === selfPlayerId) ?? null,
    [room, selfPlayerId],
  );
  const opponentPlayer = useMemo(
    () => room?.players.find((p) => p.id !== selfPlayerId) ?? null,
    [room, selfPlayerId],
  );
  const isHost = Boolean(room && selfPlayerId && room.hostPlayerId === selfPlayerId);
  const isYourTurn = Boolean(
    room &&
      room.status === 'playing' &&
      gameState &&
      gameState.status === 'playing' &&
      selfPlayer?.side &&
      gameState.turn === selfPlayer.side &&
      !selfPlayer.isAi,
  );

  const blockedTigers = useMemo(
    () => (gameState ? new Set<number>(getBlockedTigerPoints(gameState.board)) : new Set<number>()),
    [gameState],
  );

  const { placementTargets, stepTargets, captureTargets } = useMemo(() => {
    const placements = new Set<number>();
    const steps = new Set<number>();
    const caps = new Map<number, number>();
    if (!isYourTurn || !gameState) {
      return { placementTargets: placements, stepTargets: steps, captureTargets: caps };
    }

    if (gameState.turn === 'goat' && gameState.phase === 'placement') {
      for (const m of getGoatPlacementMoves(gameState.board)) {
        placements.add(m.to);
      }
      return { placementTargets: placements, stepTargets: steps, captureTargets: caps };
    }

    if (selectedPoint !== null) {
      for (const s of getStepMovesFrom(gameState.board, gameState.turn, selectedPoint)) {
        steps.add(s.to);
      }
      if (gameState.turn === 'tiger') {
        for (const c of getTigerCapturesFrom(gameState.board, selectedPoint)) {
          caps.set(c.to, c.over);
        }
      }
    }

    return { placementTargets: placements, stepTargets: steps, captureTargets: caps };
  }, [gameState, isYourTurn, selectedPoint]);

  const sendMove = async (move: BaghChalMove) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<{ state: BaghChalState }>((ack) =>
      socket.emit('bc:move', { code: room.code, move }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
    else setSelectedPoint(null);
  };

  const handlePointClick = (pointId: number) => {
    if (!gameState || !isYourTurn || busyAction) return;

    if (gameState.turn === 'goat' && gameState.phase === 'placement') {
      if (placementTargets.has(pointId)) {
        void sendMove({ kind: 'place', side: 'goat', to: pointId });
      }
      return;
    }

    if (selectedPoint !== null && captureTargets.has(pointId)) {
      const over = captureTargets.get(pointId)!;
      void sendMove({ kind: 'capture', side: 'tiger', from: selectedPoint, over, to: pointId });
      return;
    }

    if (selectedPoint !== null && stepTargets.has(pointId)) {
      void sendMove({ kind: 'step', side: gameState.turn, from: selectedPoint, to: pointId });
      return;
    }

    if (gameState.board[pointId] === gameState.turn) {
      setSelectedPoint((prev) => (prev === pointId ? null : pointId));
    } else {
      setSelectedPoint(null);
    }
  };

  const handleCreate = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<BaghChalSessionCredentials>((ack) =>
      socket.emit('bc:create', { displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('বাঘ-ছাগল রুম তৈরি হয়েছে! কোড বা লিংক বন্ধুকে পাঠান।');
  };

  const handleJoin = async () => {
    const socket = socketRef.current;
    if (!socket || connState !== 'connected') return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<BaghChalSessionCredentials>((ack) =>
      socket.emit('bc:join', { code: joinCode.trim().toUpperCase(), displayName }, ack),
    );
    setBusyAction(false);
    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    applyCredentials(res.data, displayName.trim());
    setNoticeBn('বাঘ-ছাগল রুমে সফলভাবে যুক্ত হয়েছেন!');
  };

  const handleToggleReady = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<{ room: BaghChalRoomState }>((ack) =>
      socket.emit('bc:toggle_ready', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleUpdateSettings = async (hostSide: BaghChalHostSidePref) => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    const res = await emitLudoAck<{ room: BaghChalRoomState }>((ack) =>
      socket.emit('bc:update_settings', { code: room.code, settings: { hostSide } }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleStart = async () => {
    const socket = socketRef.current;
    if (!socket || !room || !isHost) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<{ room: BaghChalRoomState; state: BaghChalState }>((ack) =>
      socket.emit('bc:start', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleResign = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setConfirmResign(false);
    setBusyAction(true);
    const res = await emitLudoAck<{ state: BaghChalState }>((ack) =>
      socket.emit('bc:resign', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleRequestRematch = async () => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    setBusyAction(true);
    setErrorBn(null);
    const res = await emitLudoAck<{ room: BaghChalRoomState; started: boolean }>((ack) =>
      socket.emit('bc:request_rematch', { code: room.code }, ack),
    );
    setBusyAction(false);
    if (!res.ok) setErrorBn(res.error);
  };

  const handleQuickChat = async (presetId: BoardQuickChatPresetId) => {
    const socket = socketRef.current;
    if (!socket || !room) return;
    const res = await emitLudoAck<{ sent: true }>((ack) =>
      socket.emit('bc:quick_chat', { code: room.code, presetId }, ack),
    );
    if (!res.ok) setErrorBn(res.error);
  };

  const handleLeave = async () => {
    const socket = socketRef.current;
    const code = room?.code;
    sessionRef.current = null;
    clearSession();
    syncRoomUrl(null);
    if (socket && code) {
      await emitLudoAck<{ left: true }>((ack) => socket.emit('bc:leave', { code }, ack));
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
      setErrorBn('কপি করা যায়নি, হাতে লিখে শেয়ার করুন।');
    }
  };

  // =========================================================================
  // VIEW 1: Playing / Finished Match
  // =========================================================================
  if (room && gameState && (room.status === 'playing' || room.status === 'finished')) {
    const goatPlayer = room.players.find((p) => p.side === 'goat');
    const tigerPlayer = room.players.find((p) => p.side === 'tiger');
    const selfRequestedRematch = room.rematchRequestedBy.includes(selfPlayerId);
    const opponentRequestedRematch = opponentPlayer
      ? room.rematchRequestedBy.includes(opponentPlayer.id)
      : false;

    const winnerName =
      gameState.winner === 'goat'
        ? goatPlayer?.name ?? 'ছাগল পক্ষ'
        : gameState.winner === 'tiger'
          ? tigerPlayer?.name ?? 'বাঘ পক্ষ'
          : null;

    return (
      <div className="space-y-2.5 p-3 sm:p-5">
        {/* Top Online Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paddy-200 bg-paddy-50/70 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-paddy-800 px-2 py-0.5 font-mono font-extrabold text-white">
              রুম: {room.code}
            </span>
            <span className="font-bold text-paddy-900">
              আপনার পক্ষ: {sideLabelBn(selfPlayer?.side ?? null)}
            </span>
            <span className="rounded-full bg-marigold-100 px-2 py-0.5 font-bold text-soil-900">
              {gameState.phase === 'placement' ? 'বসানোর পর্ব' : 'চালের পর্ব'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {turnSecondsLeft !== null && room.status === 'playing' && (
              <span
                data-testid="bc-online-timer"
                className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                  room.timeoutWarningActive || turnSecondsLeft <= 12
                    ? 'animate-pulse bg-terracotta-600 text-white'
                    : 'bg-white text-paddy-900'
                }`}
              >
                ⏱ {toBanglaDigits(turnSecondsLeft)} সে.
                {room.timeoutWarningActive ? ' (সতর্কতা!)' : ''}
              </span>
            )}
            <button
              type="button"
              data-testid="bc-online-leave-btn"
              onClick={() => void handleLeave()}
              className="cursor-pointer rounded-lg border border-terracotta-500/30 bg-white px-2.5 py-1 font-bold text-terracotta-700 hover:bg-terracotta-100"
            >
              রুম ছাড়ুন
            </button>
          </div>
        </div>

        {/* Goat & Tiger Cards */}
        <div className="grid grid-cols-2 gap-2">
          <div
            className={`rounded-2xl border px-3 py-2 transition ${
              gameState.status === 'playing' && gameState.turn === 'goat'
                ? 'border-paddy-700 bg-white ring-2 ring-paddy-500/30'
                : 'border-cream-200 bg-white/80'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-xs font-extrabold text-soil-900">
                🐐 {goatPlayer?.name ?? 'ছাগল'} {goatPlayer?.id === selfPlayerId ? '(আপনি)' : ''}
                {goatPlayer?.aiTakeover ? ' 🤖' : ''}
              </span>
              {gameState.status === 'playing' && gameState.turn === 'goat' && (
                <span className="shrink-0 rounded-md bg-paddy-800 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {goatPlayer?.id === selfPlayerId ? 'আপনার চাল' : 'চাল'}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-soil-600">
              <span>বসানো: <strong className="text-paddy-900">{toBanglaDigits(gameState.goatsPlaced)}/{toBanglaDigits(TOTAL_GOATS)}</strong></span>
              <span>আটকা বাঘ: <strong className="text-paddy-800">{toBanglaDigits(blockedTigers.size)}/৪</strong></span>
            </div>
          </div>

          <div
            className={`rounded-2xl border px-3 py-2 transition ${
              gameState.status === 'playing' && gameState.turn === 'tiger'
                ? 'border-terracotta-600 bg-white ring-2 ring-terracotta-500/30'
                : 'border-cream-200 bg-white/80'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-xs font-extrabold text-soil-900">
                🐅 {tigerPlayer?.name ?? 'বাঘ'} {tigerPlayer?.id === selfPlayerId ? '(আপনি)' : ''}
                {tigerPlayer?.aiTakeover ? ' 🤖' : ''}
              </span>
              {gameState.status === 'playing' && gameState.turn === 'tiger' && (
                <span className="shrink-0 rounded-md bg-terracotta-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {tigerPlayer?.id === selfPlayerId ? 'আপনার চাল' : 'চাল'}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-soil-600">
              <span>শিকার: <strong className="text-terracotta-700">{toBanglaDigits(gameState.goatsCaptured)}/{toBanglaDigits(TIGER_WIN_CAPTURES)}</strong></span>
              <span>মোট চাল: <strong className="text-soil-900">{toBanglaDigits(gameState.moveCount)}</strong></span>
            </div>
          </div>
        </div>

        {errorBn && (
          <div className="rounded-xl border border-terracotta-500/40 bg-terracotta-100 px-3 py-1.5 text-xs font-bold text-terracotta-700">
            ⚠️ {errorBn}
          </div>
        )}
        {noticeBn && (
          <div
            data-testid="bc-online-notice"
            className="rounded-xl border border-marigold-400/50 bg-marigold-100/80 px-3 py-1.5 text-xs font-bold text-soil-900"
          >
            {noticeBn}
          </div>
        )}

        <div className="relative grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div className="relative lg:col-span-8">
            <BaghChalBoard
              state={gameState}
              selectedPoint={selectedPoint}
              placementTargets={placementTargets}
              stepTargets={stepTargets}
              captureTargets={captureTargets}
              blockedTigers={blockedTigers}
              disabled={!isYourTurn || busyAction}
              onPointClick={handlePointClick}
            />

            {activeChatBubble && (
              <div
                key={activeChatBubble.id}
                data-testid="bc-chat-bubble"
                className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border-2 border-cream-200 bg-white/95 px-3.5 py-1.5 text-xs font-extrabold text-soil-900 shadow-lg"
              >
                <span>{activeChatBubble.playerName}:</span>
                <span className="text-paddy-900">{activeChatBubble.textBn}</span>
              </div>
            )}
          </div>

          {/* Right Panel: Turn Instruction, Quick Chat, Resign */}
          <div className="flex flex-col gap-3 rounded-3xl border border-cream-200 bg-white p-4 shadow-xs lg:col-span-4">
            <div className="text-xs font-semibold text-soil-700">
              <p className="font-bold text-paddy-950">
                {isYourTurn
                  ? gameState.turn === 'goat' && gameState.phase === 'placement'
                    ? '🟢 আপনার চাল: যেকোনো ফাঁকা ঘরে ট্যাপ করে ছাগল বসান।'
                    : '🟢 আপনার চাল: নিজের গুটি ট্যাপ করে বৈধ ঘরে চাল দিন।'
                  : '⏳ প্রতিপক্ষের চালের অপেক্ষা...'}
              </p>
            </div>

            {/* Quick Chat */}
            <div className="rounded-2xl border border-cream-200 bg-cream-50 p-2.5">
              <p className="mb-1.5 text-[11px] font-bold text-soil-600">💬 কুইক চ্যাট</p>
              <div className="flex flex-wrap gap-1.5">
                {BOARD_QUICK_CHAT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`bc-chat-preset-${preset.id}`}
                    onClick={() => void handleQuickChat(preset.id)}
                    className="cursor-pointer rounded-xl border border-cream-200 bg-white px-2.5 py-1 text-xs font-bold text-soil-900 hover:border-paddy-500 hover:bg-paddy-50"
                  >
                    {preset.textBn}
                  </button>
                ))}
              </div>
              {recentChats.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-cream-200 pt-1.5 text-[11px] text-soil-700">
                  {recentChats.map((c) => (
                    <div key={c.id}>
                      <strong className="text-soil-900">{c.playerName}:</strong> {c.textBn}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Resign with Confirmation */}
            {room.status === 'playing' && (
              <div className="border-t border-cream-200 pt-2.5">
                {!confirmResign ? (
                  <button
                    type="button"
                    data-testid="bc-online-resign-btn"
                    onClick={() => setConfirmResign(true)}
                    className="w-full cursor-pointer rounded-xl border border-terracotta-500/40 bg-terracotta-100/50 py-2 text-xs font-extrabold text-terracotta-700 hover:bg-terracotta-100"
                  >
                    🏳️ হার মানুন
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-terracotta-500/40 bg-terracotta-100/60 p-2.5 text-center">
                    <p className="text-xs font-extrabold text-terracotta-700">
                      সত্যিই কি হার মানতে চান?
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        data-testid="bc-online-resign-confirm"
                        onClick={() => void handleResign()}
                        className="flex-1 cursor-pointer rounded-lg bg-terracotta-700 py-1.5 text-xs font-bold text-white"
                      >
                        হ্যাঁ, হার মানছি
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResign(false)}
                        className="flex-1 cursor-pointer rounded-lg border border-cream-200 bg-white py-1.5 text-xs font-bold text-soil-700"
                      >
                        না
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Game Over & Rematch Overlay */}
          {gameState.status !== 'playing' && (
            <div
              className="absolute inset-0 z-20 flex items-center justify-center rounded-3xl bg-paddy-950/85 p-4 backdrop-blur-xs"
              role="status"
            >
              <div className="w-full max-w-md rounded-3xl border border-marigold-400/45 bg-cream-50 p-6 text-center shadow-2xl">
                <div className="text-4xl">{gameState.status === 'draw' ? '🤝' : '🏆'}</div>
                <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
                  {gameState.status === 'draw'
                    ? 'খেলা ড্র হয়েছে!'
                    : `${winnerName} জিতেছে!`}
                </h4>
                <p className="mt-1 text-xs font-semibold text-soil-700">
                  {gameState.winReason === 'resignation'
                    ? 'প্রতিপক্ষ হার মেনেছেন।'
                    : gameState.winReason === 'five_captured'
                      ? 'বাঘ ৫টি ছাগল শিকার করেছে!'
                      : gameState.winReason === 'tigers_blocked'
                        ? 'সব ৪টি বাঘ সম্পূর্ণ আটকে গেছে!'
                        : gameState.winReason === 'goats_blocked'
                          ? 'ছাগলের কোনো বৈধ চাল বাকি ছিল না।'
                          : gameState.drawReason === 'threefold_repetition'
                            ? 'একই অবস্থান ৩ বার পুনরাবৃত্তি হওয়ায় ড্র।'
                            : '৫০ চাল কোনো শিকার না হওয়ায় ড্র।'}
                </p>

                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    data-testid="bc-online-rematch-btn"
                    disabled={selfRequestedRematch || busyAction}
                    onClick={() => void handleRequestRematch()}
                    className={`w-full rounded-2xl py-3 font-display text-base font-extrabold text-white shadow-md transition ${
                      selfRequestedRematch
                        ? 'cursor-not-allowed bg-soil-500/70'
                        : 'cursor-pointer bg-gradient-to-r from-paddy-800 to-paddy-700 hover:from-paddy-900 hover:to-paddy-800'
                    }`}
                  >
                    {selfRequestedRematch
                      ? '⏳ প্রতিপক্ষের সম্মতির অপেক্ষায়...'
                      : opponentRequestedRematch
                        ? '🔄 প্রতিপক্ষ রিম্যাচ চাইছে — সম্মতি দিন (ছাগল ↔ বাঘ)'
                        : '🔄 রিম্যাচ খেলুন (ছাগল ↔ বাঘ বদলে)'}
                  </button>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLeave()}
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
          <p className="text-xs font-bold text-soil-600">বাঘ-ছাগল অনলাইন রুম কোড (২ জন)</p>
          <div
            data-testid="bc-online-room-code"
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
                    {p.name} {p.id === selfPlayerId ? '(আপনি)' : ''}
                  </p>
                  <p className="text-[11px] font-semibold text-soil-500">
                    {p.isHost ? 'রুম হোস্ট' : 'অতিথি খেলোয়াড়'}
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

        {/* Host Side Choice */}
        <div className="rounded-3xl border border-cream-200 bg-white p-4">
          <p className="mb-2 text-xs font-bold text-soil-600">হোস্টের পক্ষ নির্বাচন</p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
            {SIDE_PREF_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                disabled={!isHost}
                onClick={() => void handleUpdateSettings(opt.key)}
                className={`rounded-xl border py-2 text-xs font-bold transition ${
                  room.settings.hostSide === opt.key
                    ? 'border-paddy-700 bg-paddy-800 text-white'
                    : 'border-cream-200 bg-cream-50 text-soil-700'
                } ${isHost ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
              >
                {opt.labelBn}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-testid="bc-online-ready-btn"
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
              data-testid="bc-online-start-btn"
              disabled={!bothReady || busyAction}
              onClick={() => void handleStart()}
              className={`flex-1 rounded-2xl py-3 font-display text-base font-extrabold text-white ${
                bothReady ? 'cursor-pointer bg-paddy-800 hover:bg-paddy-900' : 'cursor-not-allowed bg-soil-500/60'
              }`}
            >
              ▶ খেলা শুরু করুন
            </button>
          )}

          <button
            type="button"
            data-testid="bc-online-leave-btn"
            onClick={() => void handleLeave()}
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
            🌐 অনলাইন ২ জন
          </span>
          <h4 className="mt-1.5 font-display text-2xl font-extrabold text-paddy-950">
            অনলাইন বাঘ-ছাগল রুম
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
          <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="bc-guest-name">
            আপনার নাম (২–২০ অক্ষর)
          </label>
          <input
            id="bc-guest-name"
            data-testid="bc-online-name"
            type="text"
            maxLength={20}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="যেমন: নাবিল / তাসনিম"
            className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 text-sm font-semibold text-soil-900 outline-none focus:border-paddy-600 focus:bg-white"
          />
        </div>

        {entryTab === 'join' && (
          <div>
            <label className="mb-1 block text-xs font-bold text-soil-700" htmlFor="bc-room-code">
              ৬ অক্ষরের রুম কোড
            </label>
            <input
              id="bc-room-code"
              data-testid="bc-online-code-input"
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
            data-testid="bc-online-create-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleCreate()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-paddy-800 to-terracotta-600 py-3 font-display text-base font-extrabold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyAction ? 'তৈরি হচ্ছে...' : '🐅 বাঘ-ছাগল রুম তৈরি করুন'}
          </button>
        ) : (
          <button
            type="button"
            data-testid="bc-online-join-btn"
            disabled={busyAction || connState !== 'connected'}
            onClick={() => void handleJoin()}
            className="w-full cursor-pointer rounded-2xl bg-gradient-to-r from-marigold-600 to-terracotta-600 py-3 font-display text-base font-extrabold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyAction ? 'যুক্ত হচ্ছে...' : '🚪 রুমে যোগ দিন'}
          </button>
        )}
      </div>
    </div>
  );
}
