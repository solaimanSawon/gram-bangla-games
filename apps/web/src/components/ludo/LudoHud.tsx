import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { LUDO_COLOR_META, TOKENS_PER_PLAYER, type LudoState } from '../../games/ludo';

interface LudoHudProps {
  state: LudoState;
  statusBannerBn: string;
  /** Index of the local human player (null in local 2P where both are human, or spectator) */
  yourPlayerIndex?: number | null;
  /** Optional countdown seconds for online 30s turn timer */
  turnSecondsLeft?: number | null;
}

export function LudoHud({
  state,
  statusBannerBn,
  yourPlayerIndex = null,
  turnSecondsLeft = null,
}: LudoHudProps) {
  const activePlayer = state.players[state.turnIndex];
  const isYourTurn =
    state.status === 'playing' &&
    activePlayer !== undefined &&
    (yourPlayerIndex !== null ? state.turnIndex === yourPlayerIndex : !activePlayer.isAi);

  return (
    <div className="space-y-1.5 sm:space-y-2">
      {/* Players Scoreboard — compact on mobile so the board gets maximum height */}
      <div
        className={`grid gap-1.5 sm:gap-2 ${
          state.players.length === 2
            ? 'grid-cols-2'
            : state.players.length === 3
              ? 'grid-cols-3'
              : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        {state.players.map((player, idx) => {
          const meta = LUDO_COLOR_META[player.color];
          const isTurn = state.status === 'playing' && idx === state.turnIndex;
          const isSelfCard =
            yourPlayerIndex !== null ? idx === yourPlayerIndex : !player.isAi && state.players.some((p) => p.isAi);

          return (
            <div
              key={player.color}
              data-testid={`ludo-player-card-${player.color}`}
              className={`rounded-xl border px-2.5 py-1.5 transition sm:rounded-2xl sm:px-3 sm:py-2 ${
                isTurn ? 'bg-white shadow-sm ring-2' : 'border-cream-200 bg-white/80'
              }`}
              style={
                isTurn
                  ? { borderColor: meta.fill, boxShadow: `0 0 0 2px ${meta.fill}44` }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 truncate">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border border-white shadow-2xs sm:h-3.5 sm:w-3.5"
                    style={{ backgroundColor: meta.fill }}
                  />
                  <span className="truncate text-[11px] font-bold text-soil-900 sm:text-xs">
                    {player.nameBn}
                  </span>
                </div>
                {isTurn && (
                  <span
                    data-testid={isSelfCard ? 'ludo-your-turn-badge' : 'ludo-active-turn-badge'}
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold text-white ${
                      isSelfCard ? 'animate-pulse' : ''
                    }`}
                    style={{ backgroundColor: meta.fill }}
                  >
                    {isSelfCard ? 'আপনার চাল' : 'চাল'}
                  </span>
                )}
              </div>

              <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-soil-600 sm:text-[11px]">
                <span>
                  ঘরে:{' '}
                  <strong className="text-paddy-900">
                    {toBanglaDigits(player.finishedCount)}/{toBanglaDigits(TOKENS_PER_PLAYER)}
                  </strong>
                </span>
                <span>
                  কাটা:{' '}
                  <strong className="text-terracotta-700">{toBanglaDigits(player.captures)}</strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Status / Event Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition sm:px-3.5 sm:py-2 ${
          isYourTurn
            ? 'border-marigold-400 bg-marigold-100/70 text-paddy-950'
            : 'border-cream-200 bg-white text-soil-900'
        }`}
      >
        <div className="flex items-center gap-2">
          {activePlayer && (
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: LUDO_COLOR_META[activePlayer.color].fill }}
            />
          )}
          <span data-testid="ludo-status-banner">{statusBannerBn}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {turnSecondsLeft !== null && state.status === 'playing' && (
            <span
              data-testid="ludo-turn-timer"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                turnSecondsLeft <= 7
                  ? 'animate-pulse bg-terracotta-600 text-white'
                  : 'bg-paddy-100 text-paddy-900'
              }`}
            >
              ⏱ {toBanglaDigits(turnSecondsLeft)} সে.
            </span>
          )}
          {state.consecutiveSixes > 0 && state.status === 'playing' && (
            <span className="rounded-full bg-marigold-200 px-2.5 py-0.5 text-[11px] font-bold text-soil-900">
              পরপর ৬: {toBanglaDigits(state.consecutiveSixes)}/২
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
