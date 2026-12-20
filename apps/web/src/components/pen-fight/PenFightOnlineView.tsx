import {
  PEN_FIGHT_ARENA_LABELS_BN,
  PEN_FIGHT_LOBBY_RULES,
  type PenFightArenaOption,
  type PenFightLobbySettings,
  type PenFightMatchStartPayload,
  type PenFightRoomState,
  type PenFightWinScoreOption,
} from '@gram-bangla/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import {
  createPenFightSocket,
  emitWithAck,
  type PenFightSocket,
} from '../../games/pen-fight/online/socketClient';

interface PenFightOnlineViewProps {
  initialRoomCode?: string;
  onBackToOffline: () => void;
  onBackHome: () => void;
}

type ConnectionState = 'connecting' | 'connected' | 'error';
type EntryTab = 'create' | 'join';

const NAME_STORAGE_KEY = 'gram_bangla_guest_name';

function loadSavedGuestName(): string {
  try {
    return window.sessionStorage.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function PenFightOnlineView({
  initialRoomCode,
  onBackToOffline,
  onBackHome,
}: PenFightOnlineViewProps) {
  const normalizedInitialCode = (initialRoomCode ?? '').trim().toUpperCase().slice(0, 6);

  const socketRef = useRef<PenFightSocket | null>(null);
  const currentRoomCodeRef = useRef<string | null>(null);

  const [connState, setConnState] = useState<ConnectionState>('connecting');
  const [entryTab, setEntryTab] = useState<EntryTab>(
    normalizedInitialCode.length > 0 ? 'join' : 'create',
  );
  const [displayName, setDisplayName] = useState<string>(() => loadSavedGuestName());
  const [joinCode, setJoinCode] = useState<string>(normalizedInitialCode);

  const [selfId, setSelfId] = useState<string>('');
  const [room, setRoom] = useState<PenFightRoomState | null>(null);
  const [matchStart, setMatchStart] = useState<PenFightMatchStartPayload | null>(null);

  const [errorBn, setErrorBn] = useState<string | null>(null);
  const [noticeBn, setNoticeBn] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    const socket = createPenFightSocket();
    socketRef.current = socket;

    const handleConnect = () => {
      setConnState('connected');
      setSelfId(socket.id ?? '');
      setErrorBn((prev) =>
        prev && prev.includes('সার্ভারের সাথে সংযোগ') ? null : prev,
      );
    };

    const handleConnectError = () => {
      setConnState('error');
      setErrorBn('সার্ভারের সাথে সংযোগ করা যাচ্ছে না। সার্ভার চালু আছে কিনা যাচাই করুন।');
    };

    const handleDisconnect = (reason: string) => {
      if (reason === 'io client disconnect') return;
      setConnState('error');
      setRoom(null);
      setMatchStart(null);
      currentRoomCodeRef.current = null;
      setErrorBn('সার্ভারের সাথে সংযোগ বিচ্ছিন্ন হয়ে গেছে। আবার চেষ্টা করুন।');
    };

    const handleRoomUpdated = (payload: { room: PenFightRoomState; noticeBn?: string }) => {
      setRoom(payload.room);
      currentRoomCodeRef.current = payload.room.code;
      if (payload.room.status === 'lobby') {
        setMatchStart(null);
      }
      if (payload.noticeBn) {
        setNoticeBn(payload.noticeBn);
      }
    };

    const handleMatchStarting = (payload: PenFightMatchStartPayload) => {
      setMatchStart(payload);
      setNoticeBn(null);
      setErrorBn(null);
    };

    const handleRoomClosed = (payload: { code: string; reasonBn: string }) => {
      currentRoomCodeRef.current = null;
      setRoom(null);
      setMatchStart(null);
      setNoticeBn(null);
      setErrorBn(payload.reasonBn);
    };

    socket.on('connect', handleConnect);
    socket.on('connect_error', handleConnectError);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:updated', handleRoomUpdated);
    socket.on('room:match_starting', handleMatchStarting);
    socket.on('room:closed', handleRoomClosed);

    socket.connect();

    return () => {
      const code = currentRoomCodeRef.current;
      if (code && socket.connected) {
        socket.emit('room:leave', { code }, () => {});
      }
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      currentRoomCodeRef.current = null;
    };
  }, []);

  const persistName = (name: string) => {
    try {
      window.sessionStorage.setItem(NAME_STORAGE_KEY, name.trim());
    } catch {
      // Ignore storage failures in private browsing
    }
  };

  const ensureConnected = useCallback((): PenFightSocket | null => {
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      setErrorBn('সার্ভারের সাথে এখনো সংযোগ হয়নি। একটু অপেক্ষা করে আবার চেষ্টা করুন।');
      if (socket && !socket.active) {
        setConnState('connecting');
        socket.connect();
      }
      return null;
    }
    return socket;
  }, []);

  const handleCreateRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorBn(null);
    setNoticeBn(null);
    const socket = ensureConnected();
    if (!socket) return;

    setBusyAction(true);
    persistName(displayName);

    const res = await emitWithAck<{ room: PenFightRoomState; selfId: string }>((ack) => {
      socket.emit('room:create', { displayName }, ack);
    });
    setBusyAction(false);

    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }

    currentRoomCodeRef.current = res.data.room.code;
    setSelfId(res.data.selfId);
    setRoom(res.data.room);
    setMatchStart(null);
    setNoticeBn('নতুন রুম তৈরি হয়েছে! কোড বা লিংক বন্ধুকে পাঠান।');
  };

  const handleJoinRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorBn(null);
    setNoticeBn(null);
    const socket = ensureConnected();
    if (!socket) return;

    setBusyAction(true);
    persistName(displayName);

    const res = await emitWithAck<{ room: PenFightRoomState; selfId: string }>((ack) => {
      socket.emit('room:join', { code: joinCode, displayName }, ack);
    });
    setBusyAction(false);

    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }

    currentRoomCodeRef.current = res.data.room.code;
    setSelfId(res.data.selfId);
    setRoom(res.data.room);
    setMatchStart(null);
    setNoticeBn('রুমে সফলভাবে যোগ দিয়েছেন!');
  };

  const handleToggleReady = async () => {
    if (!room) return;
    setErrorBn(null);
    const socket = ensureConnected();
    if (!socket) return;

    setBusyAction(true);
    const res = await emitWithAck<{ room: PenFightRoomState }>((ack) => {
      socket.emit('room:toggle_ready', { code: room.code }, ack);
    });
    setBusyAction(false);

    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    setRoom(res.data.room);
  };

  const handleUpdateSettings = async (patch: Partial<PenFightLobbySettings>) => {
    if (!room) return;
    setErrorBn(null);
    const socket = ensureConnected();
    if (!socket) return;

    const res = await emitWithAck<{ room: PenFightRoomState }>((ack) => {
      socket.emit('room:update_settings', { code: room.code, settings: patch }, ack);
    });

    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    setRoom(res.data.room);
  };

  const handleStartMatch = async () => {
    if (!room) return;
    setErrorBn(null);
    const socket = ensureConnected();
    if (!socket) return;

    setBusyAction(true);
    const res = await emitWithAck<{ matchStart: PenFightMatchStartPayload }>((ack) => {
      socket.emit('room:start', { code: room.code }, ack);
    });
    setBusyAction(false);

    if (!res.ok) {
      setErrorBn(res.error);
      return;
    }
    setMatchStart(res.data.matchStart);
  };

  const handleLeaveRoom = async () => {
    const code = room?.code ?? matchStart?.roomCode;
    const socket = socketRef.current;
    if (code && socket && socket.connected) {
      await emitWithAck<{ left: true }>((ack) => {
        socket.emit('room:leave', { code }, ack);
      }, 3000);
    }
    currentRoomCodeRef.current = null;
    setRoom(null);
    setMatchStart(null);
    setNoticeBn(null);
    setErrorBn(null);
  };

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 1800);
    } catch {
      setErrorBn('কপি করা যায়নি—দয়া করে হাতে কপি করুন।');
    }
  };

  const shareableLink = room
    ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
    : '';

  const me = room?.players.find((p) => p.id === selfId);
  const isHost = Boolean(room && room.hostId === selfId);
  const bothPresent = Boolean(room && room.players.length === PEN_FIGHT_LOBBY_RULES.MAX_PLAYERS);
  const bothReady = Boolean(bothPresent && room?.players.every((p) => p.ready));

  return (
    <div className="space-y-4 p-4 sm:p-6">
      {/* Connection status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cream-200 bg-white px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 font-semibold">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              connState === 'connected'
                ? 'bg-paddy-600'
                : connState === 'connecting'
                  ? 'animate-pulse bg-marigold-500'
                  : 'bg-terracotta-600'
            }`}
          />
          <span className="text-soil-800">
            {connState === 'connected'
              ? 'অনলাইন সার্ভারের সাথে যুক্ত'
              : connState === 'connecting'
                ? 'সার্ভারের সাথে সংযোগ হচ্ছে...'
                : 'সার্ভারের সাথে সংযোগ বিচ্ছিন্ন'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {connState === 'error' && (
            <button
              type="button"
              onClick={() => {
                setErrorBn(null);
                setConnState('connecting');
                socketRef.current?.connect();
              }}
              className="cursor-pointer rounded-lg bg-marigold-100 px-2.5 py-1 font-bold text-soil-900 hover:bg-marigold-200"
            >
              পুনরায় সংযোগ
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void handleLeaveRoom();
              onBackToOffline();
            }}
            className="cursor-pointer rounded-lg border border-cream-200 bg-cream-50 px-2.5 py-1 font-bold text-paddy-900 hover:bg-paddy-50"
          >
            ← অফলাইন মোড
          </button>
        </div>
      </div>

      {/* Error alert */}
      {errorBn && (
        <div
          role="alert"
          className="rounded-2xl border border-terracotta-500/50 bg-terracotta-100 px-4 py-3 text-sm font-semibold text-terracotta-700"
        >
          ⚠️ {errorBn}
        </div>
      )}

      {/* Live lobby notice */}
      {noticeBn && !errorBn && (
        <div
          role="status"
          className="rounded-2xl border border-paddy-200 bg-paddy-50 px-4 py-2.5 text-xs font-semibold text-paddy-900 sm:text-sm"
        >
          ℹ️ {noticeBn}
        </div>
      )}

      {/* VIEW 3: Match Starting Placeholder Screen (Phase 3A completion point) */}
      {matchStart ? (
        <div className="mx-auto max-w-2xl rounded-3xl border-2 border-paddy-600/40 bg-white p-6 text-center shadow-lg">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-paddy-100 px-3.5 py-1 text-xs font-bold text-paddy-900">
            ✓ লবি সম্পন্ন • রুম {matchStart.roomCode}
          </span>
          <h4 className="mt-3 font-display text-3xl font-extrabold text-paddy-950">
            ম্যাচ শুরু হচ্ছে!
          </h4>
          <p className="mt-1 text-sm text-soil-700">
            উভয় খেলোয়াড়ের জন্য একই সিড ও ম্যাচের সেটিংস সিঙ্ক হয়েছে।
          </p>

          {/* Players & First Turn */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {matchStart.players.map((p) => {
              const isFirst = p.playerNumber === matchStart.firstPlayerNumber;
              return (
                <div
                  key={p.id}
                  className={`rounded-2xl border p-4 text-left ${
                    p.playerNumber === 1
                      ? 'border-blue-300 bg-blue-50/70'
                      : 'border-terracotta-500/40 bg-terracotta-100/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-soil-500">
                      খেলোয়াড় {toBanglaDigits(p.playerNumber)}
                    </span>
                    {isFirst && (
                      <span className="rounded-full bg-marigold-400 px-2.5 py-0.5 text-[11px] font-bold text-paddy-950">
                        প্রথম চাল ★
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-display text-xl font-extrabold text-paddy-950">
                    {p.name} {p.id === selfId ? '(আপনি)' : ''}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Shared Match Metadata */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border border-cream-200 bg-cream-50 p-4 text-left text-xs sm:grid-cols-4">
            <div>
              <p className="font-semibold text-soil-500">ম্যাচ সিড (Seed)</p>
              <p className="mt-0.5 font-mono text-sm font-extrabold text-paddy-950">
                {matchStart.seed}
              </p>
            </div>
            <div>
              <p className="font-semibold text-soil-500">প্রথম চাল</p>
              <p className="mt-0.5 font-bold text-terracotta-700">
                {matchStart.firstPlayerName}
              </p>
            </div>
            <div>
              <p className="font-semibold text-soil-500">ডেস্ক ও রাবার</p>
              <p className="mt-0.5 font-bold text-paddy-900">
                {PEN_FIGHT_ARENA_LABELS_BN[matchStart.settings.arena]} • রাবার{' '}
                {matchStart.settings.eraserEnabled ? 'চালু' : 'বন্ধ'}
              </p>
            </div>
            <div>
              <p className="font-semibold text-soil-500">জয়ের লক্ষ্য</p>
              <p className="mt-0.5 font-bold text-paddy-900">
                প্রথম {toBanglaDigits(matchStart.settings.winScore)} জয়
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-marigold-200 bg-marigold-100/60 px-4 py-3 text-xs leading-relaxed text-soil-800">
            <strong>Phase 3A প্রিভিউ:</strong> অনলাইন রুম, লবি ও সিড সিঙ্ক সম্পন্ন হয়েছে। লাইভ
            শট সিঙ্ক ও অনলাইন ম্যাচ খেলা <strong>Phase 3B</strong>-এ যুক্ত হবে।
          </div>

          <div className="mt-5 flex flex-col justify-center gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="cursor-pointer rounded-2xl bg-terracotta-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-terracotta-700"
            >
              রুম ছাড়ুন
            </button>
            <button
              type="button"
              onClick={() => {
                void handleLeaveRoom();
                onBackHome();
              }}
              className="cursor-pointer rounded-2xl border border-cream-200 bg-white px-6 py-3 text-sm font-semibold text-soil-700 hover:bg-cream-100"
            >
              হোমপেজে ফিরুন
            </button>
          </div>
        </div>
      ) : room ? (
        /* VIEW 2: Active Online Lobby */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left column: Room Code + Players */}
          <div className="space-y-4 lg:col-span-7">
            {/* Big Room Code & Share Link Card */}
            <div className="rounded-3xl border border-marigold-400/50 bg-gradient-to-br from-paddy-900 to-paddy-800 p-5 text-white shadow-md">
              <p className="text-xs font-semibold text-paddy-200">
                রুম কোড (বন্ধুর সাথে শেয়ার করুন)
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span
                  data-testid="lobby-room-code"
                  className="font-mono text-3xl font-extrabold tracking-[0.22em] text-marigold-400 sm:text-4xl"
                >
                  {room.code}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText(room.code, 'code')}
                    className="cursor-pointer rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/25"
                  >
                    {copiedKind === 'code' ? '✓ কোড কপি হয়েছে' : '📋 কোড কপি'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText(shareableLink, 'link')}
                    className="cursor-pointer rounded-xl bg-marigold-400 px-3 py-2 text-xs font-bold text-paddy-950 transition hover:bg-marigold-200"
                  >
                    {copiedKind === 'link' ? '✓ লিংক কপি হয়েছে' : '🔗 লিংক কপি'}
                  </button>
                </div>
              </div>
              <p className="mt-2.5 truncate rounded-xl bg-black/25 px-3 py-1.5 font-mono text-[11px] text-paddy-100/90">
                {shareableLink}
              </p>
            </div>

            {/* Players List */}
            <div className="rounded-3xl border border-cream-200 bg-white p-5">
              <div className="mb-3 flex items-center justify-between">
                <h4 className="font-display text-lg font-extrabold text-paddy-950">
                  খেলোয়াড় তালিকা ({toBanglaDigits(room.players.length)}/
                  {toBanglaDigits(PEN_FIGHT_LOBBY_RULES.MAX_PLAYERS)})
                </h4>
                <span className="text-xs font-semibold text-soil-500">সর্বোচ্চ ২ জন</span>
              </div>

              <div className="space-y-2.5">
                {[0, 1].map((slotIdx) => {
                  const player = room.players[slotIdx];
                  if (!player) {
                    return (
                      <div
                        key={slotIdx}
                        className="flex items-center justify-between rounded-2xl border border-dashed border-cream-200 bg-cream-50 px-4 py-3.5 text-sm text-soil-500"
                      >
                        <span>খেলোয়াড় ২-এর যোগ দেওয়ার অপেক্ষায়...</span>
                        <span className="animate-pulse text-xs font-semibold">অপেক্ষমাণ</span>
                      </div>
                    );
                  }

                  const isSelf = player.id === selfId;
                  return (
                    <div
                      key={player.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 ${
                        player.ready
                          ? 'border-paddy-500/60 bg-paddy-50/70'
                          : 'border-cream-200 bg-cream-50/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold text-white ${
                            player.playerNumber === 1 ? 'bg-blue-600' : 'bg-terracotta-600'
                          }`}
                        >
                          {toBanglaDigits(player.playerNumber)}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-base font-bold text-paddy-950">
                              {player.name}
                            </span>
                            {isSelf && (
                              <span className="rounded-md bg-cream-200 px-1.5 py-0.5 text-[10px] font-bold text-soil-800">
                                আপনি
                              </span>
                            )}
                            {player.isHost && (
                              <span className="rounded-md bg-marigold-400 px-1.5 py-0.5 text-[10px] font-bold text-paddy-950">
                                হোস্ট
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          player.ready
                            ? 'bg-paddy-700 text-white'
                            : 'bg-cream-200 text-soil-700'
                        }`}
                      >
                        {player.ready ? 'প্রস্তুত ✓' : 'অপেক্ষমাণ'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right column: Host Match Settings + Actions */}
          <div className="flex flex-col justify-between space-y-4 rounded-3xl border border-cream-200 bg-white p-5 lg:col-span-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-lg font-extrabold text-paddy-950">
                  ম্যাচ সেটিংস
                </h4>
                <span className="text-[11px] font-semibold text-soil-500">
                  {isHost ? 'আপনি পরিবর্তন করতে পারবেন' : 'শুধু হোস্ট বদলাতে পারবেন'}
                </span>
              </div>

              {/* Desk Type */}
              <div>
                <p className="mb-1.5 text-xs font-bold text-soil-600">ডেস্কের ধরন</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['open', 'rails', 'quick'] as PenFightArenaOption[]).map((arenaKey) => {
                    const active = room.settings.arena === arenaKey;
                    return (
                      <button
                        key={arenaKey}
                        type="button"
                        disabled={!isHost}
                        onClick={() => void handleUpdateSettings({ arena: arenaKey })}
                        className={`rounded-xl border py-2 text-xs font-bold transition ${
                          active
                            ? 'border-terracotta-600 bg-terracotta-600 text-white'
                            : 'border-cream-200 bg-cream-50 text-soil-700'
                        } ${isHost ? 'cursor-pointer hover:opacity-90' : 'cursor-not-allowed opacity-75'}`}
                      >
                        {PEN_FIGHT_ARENA_LABELS_BN[arenaKey]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Center Eraser */}
              <div>
                <p className="mb-1.5 text-xs font-bold text-soil-600">মাঝখানের রাবার বাধা</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {[true, false].map((enabled) => {
                    const active = room.settings.eraserEnabled === enabled;
                    return (
                      <button
                        key={String(enabled)}
                        type="button"
                        disabled={!isHost}
                        onClick={() => void handleUpdateSettings({ eraserEnabled: enabled })}
                        className={`rounded-xl border py-2 text-xs font-bold transition ${
                          active
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-cream-200 bg-cream-50 text-soil-700'
                        } ${isHost ? 'cursor-pointer hover:opacity-90' : 'cursor-not-allowed opacity-75'}`}
                      >
                        {enabled ? 'রাবার চালু' : 'রাবার বন্ধ'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Win Target */}
              <div>
                <p className="mb-1.5 text-xs font-bold text-soil-600">জয়ের লক্ষ্য</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {([2, 3, 4] as PenFightWinScoreOption[]).map((score) => {
                    const active = room.settings.winScore === score;
                    return (
                      <button
                        key={score}
                        type="button"
                        disabled={!isHost}
                        onClick={() => void handleUpdateSettings({ winScore: score })}
                        className={`rounded-xl border py-2 text-xs font-bold transition ${
                          active
                            ? 'border-marigold-600 bg-marigold-500 text-paddy-950'
                            : 'border-cream-200 bg-cream-50 text-soil-700'
                        } ${isHost ? 'cursor-pointer hover:opacity-90' : 'cursor-not-allowed opacity-75'}`}
                      >
                        {toBanglaDigits(score)} জয়
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Lobby Action Buttons */}
            <div className="space-y-2.5 border-t border-cream-200 pt-4">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleToggleReady()}
                className={`w-full cursor-pointer rounded-2xl py-3 text-sm font-bold shadow-xs transition active:scale-[0.99] ${
                  me?.ready
                    ? 'border border-paddy-600 bg-paddy-100 text-paddy-950 hover:bg-paddy-200'
                    : 'bg-paddy-800 text-white hover:bg-paddy-900'
                }`}
              >
                {me?.ready ? '✓ প্রস্তুত আছি (বাতিল করুন)' : 'আমি প্রস্তুত'}
              </button>

              {isHost && (
                <button
                  type="button"
                  disabled={!bothReady || busyAction}
                  onClick={() => void handleStartMatch()}
                  className={`w-full rounded-2xl py-3 font-display text-base font-extrabold transition ${
                    bothReady && !busyAction
                      ? 'cursor-pointer bg-gradient-to-r from-terracotta-600 to-marigold-600 text-white shadow-md hover:from-terracotta-700 hover:to-terracotta-600'
                      : 'cursor-not-allowed bg-cream-200 text-soil-500'
                  }`}
                >
                  ▶ ম্যাচ শুরু করুন
                </button>
              )}

              {isHost && !bothReady && (
                <p className="text-center text-[11px] font-medium text-soil-500">
                  {bothPresent
                    ? 'শুরু করতে ২ জন খেলোয়াড়কেই "আমি প্রস্তুত" চাপতে হবে।'
                    : '২য় খেলোয়াড় যোগ দিয়ে প্রস্তুত হলেই ম্যাচ শুরু করতে পারবেন।'}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleLeaveRoom()}
                className="w-full cursor-pointer rounded-2xl border border-terracotta-500/35 bg-white py-2.5 text-xs font-bold text-terracotta-700 transition hover:bg-terracotta-100"
              >
                রুম ছাড়ুন
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* VIEW 1: Guest Entry (Create Room / Join with Code) */
        <div className="mx-auto max-w-lg rounded-3xl border border-cream-200 bg-white p-5 shadow-md sm:p-6">
          <div className="text-center">
            <span className="inline-flex items-center gap-1 rounded-full bg-paddy-100 px-3 py-1 text-xs font-bold text-paddy-900">
              🌐 অনলাইন রুম ও লবি (গেস্ট মোড)
            </span>
            <h4 className="mt-2 font-display text-2xl font-extrabold text-paddy-950">
              অনলাইনে কলম টোক্কা খেলুন
            </h4>
            <p className="mt-1 text-xs text-soil-600">
              অ্যাকাউন্ট ছাড়াই নাম লিখে রুম তৈরি করুন অথবা বন্ধুর ৬-অক্ষরের কোড দিয়ে যোগ দিন।
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl bg-cream-100 p-1">
            <button
              type="button"
              onClick={() => {
                setEntryTab('create');
                setErrorBn(null);
              }}
              className={`cursor-pointer rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
                entryTab === 'create'
                  ? 'bg-paddy-800 text-white shadow-xs'
                  : 'text-soil-700 hover:text-soil-950'
              }`}
            >
              নতুন রুম তৈরি
            </button>
            <button
              type="button"
              onClick={() => {
                setEntryTab('join');
                setErrorBn(null);
              }}
              className={`cursor-pointer rounded-xl py-2 text-xs font-bold transition sm:text-sm ${
                entryTab === 'join'
                  ? 'bg-paddy-800 text-white shadow-xs'
                  : 'text-soil-700 hover:text-soil-950'
              }`}
            >
              কোড দিয়ে যোগ দিন
            </button>
          </div>

          <form
            onSubmit={entryTab === 'create' ? handleCreateRoom : handleJoinRoom}
            className="mt-4 space-y-4"
          >
            <div>
              <label
                htmlFor="pen-fight-guest-name"
                className="mb-1.5 block text-xs font-bold text-soil-700"
              >
                আপনার নাম (২–২০ অক্ষর)
              </label>
              <input
                id="pen-fight-guest-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={PEN_FIGHT_LOBBY_RULES.DISPLAY_NAME_MAX}
                placeholder="যেমন: রাফি বা মীম"
                required
                className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 text-sm font-semibold text-soil-900 outline-none focus:border-paddy-700 focus:bg-white"
              />
            </div>

            {entryTab === 'join' && (
              <div>
                <label
                  htmlFor="pen-fight-room-code"
                  className="mb-1.5 block text-xs font-bold text-soil-700"
                >
                  ৬-অক্ষরের রুম কোড
                </label>
                <input
                  id="pen-fight-room-code"
                  type="text"
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  maxLength={6}
                  placeholder="যেমন: K7P4M9"
                  required
                  className="w-full rounded-xl border border-cream-200 bg-cream-50 px-3.5 py-2.5 font-mono text-lg font-extrabold tracking-[0.2em] text-paddy-950 uppercase outline-none focus:border-paddy-700 focus:bg-white"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busyAction || connState !== 'connected'}
              className={`w-full rounded-2xl py-3 font-display text-base font-extrabold text-white shadow-md transition ${
                busyAction || connState !== 'connected'
                  ? 'cursor-not-allowed bg-soil-500/60'
                  : 'cursor-pointer bg-gradient-to-r from-paddy-800 to-paddy-700 hover:from-paddy-900 hover:to-paddy-800'
              }`}
            >
              {busyAction
                ? 'অপেক্ষা করুন...'
                : entryTab === 'create'
                  ? 'নতুন রুম তৈরি করুন'
                  : 'রুমে যোগ দিন'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
