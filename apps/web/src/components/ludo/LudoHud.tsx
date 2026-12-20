import { toBanglaDigits } from '../../game/seven-stones/formatBn';
import { LUDO_COLOR_META, TOKENS_PER_PLAYER, type LudoState } from '../../games/ludo';

interface LudoHudProps {
  state: LudoState;
  statusBannerBn: string;
}

export function LudoHud({ state, statusBannerBn }: LudoHudProps) {
  const activePlayer = state.players[state.turnIndex];

  return (
    <div className="space-y-2">
      {/* Players Scoreboard */}
      <div
        className={`grid gap-2 ${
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
          return (
            <div
              key={player.color}
              className={`rounded-2xl border px-3 py-2 transition ${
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
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white shadow-2xs"
                    style={{ backgroundColor: meta.fill }}
                  />
                  <span className="truncate text-xs font-bold text-soil-900">{player.nameBn}</span>
                </div>
                {isTurn && (
                  <span
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white"
                    style={{ backgroundColor: meta.fill }}
                  >
                    চাল
                  </span>
                )}
              </div>

              <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-soil-600">
                <span>
                  ঘরে:{' '}
                  <strong className="text-paddy-900">
                    {toBanglaDigits(player.finishedCount)}/{toBanglaDigits(TOKENS_PER_PLAYER)}
                  </strong>
                </span>
                <span>
                  কাটা: <strong className="text-terracotta-700">{toBanglaDigits(player.captures)}</strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Status / Event Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cream-200 bg-white px-3.5 py-2 text-xs font-semibold text-soil-900">
        <div className="flex items-center gap-2">
          {activePlayer && (
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: LUDO_COLOR_META[activePlayer.color].fill }}
            />
          )}
          <span data-testid="ludo-status-banner">{statusBannerBn}</span>
        </div>

        {state.consecutiveSixes > 0 && state.status === 'playing' && (
          <span className="rounded-full bg-marigold-100 px-2.5 py-0.5 text-[11px] font-bold text-soil-900">
            পরপর ৬: {toBanglaDigits(state.consecutiveSixes)}/২
          </span>
        )}
      </div>
    </div>
  );
}
