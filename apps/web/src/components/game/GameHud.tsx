import { formatTimeBn, toBanglaDigits } from '../../game/seven-stones/formatBn';
import type { GameHudSnapshot } from '../../game/seven-stones/types';

interface GameHudProps {
  hud: GameHudSnapshot;
}

const PHASE_LABEL_BN: Record<GameHudSnapshot['phase'], string> = {
  AIMING: 'নিশানা পর্ব',
  REBUILDING: 'সাজানো পর্ব',
  WON: 'বিজয়!',
  LOST: 'খেলা শেষ',
};

export function GameHud({ hud }: GameHudProps) {
  const isLowTime = hud.timeLeftSeconds <= 20 && hud.phase !== 'WON';

  return (
    <div className="space-y-2">
      {/* Top metrics row */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {/* Timer */}
        <div
          className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
            isLowTime
              ? 'border-terracotta-500 bg-terracotta-100/80 text-terracotta-700'
              : 'border-cream-200 bg-white text-paddy-950'
          }`}
        >
          <span className="text-xs font-semibold text-soil-500">সময়</span>
          <span className={`font-display text-base font-extrabold ${isLowTime ? 'animate-pulse' : ''}`}>
            {formatTimeBn(hud.timeLeftSeconds)}
          </span>
        </div>

        {/* Stones rebuilt */}
        <div className="flex items-center justify-between rounded-xl border border-cream-200 bg-white px-3 py-2">
          <span className="text-xs font-semibold text-soil-500">চাড়া</span>
          <span className="font-display text-base font-extrabold text-paddy-800">
            {toBanglaDigits(hud.stonesRebuilt)}/{toBanglaDigits(hud.totalStones)}
          </span>
        </div>

        {/* Lives */}
        <div className="flex items-center justify-between rounded-xl border border-cream-200 bg-white px-3 py-2">
          <span className="text-xs font-semibold text-soil-500">জীবন</span>
          <div
            className="flex items-center gap-1"
            aria-label={`জীবন ${toBanglaDigits(hud.lives)}/${toBanglaDigits(hud.maxLives)}`}
          >
            {Array.from({ length: hud.maxLives }).map((_, idx) => {
              const alive = idx < hud.lives;
              return (
                <span
                  key={idx}
                  className={`text-base leading-none transition-transform ${
                    alive ? 'scale-100 text-terracotta-600' : 'scale-90 text-cream-200'
                  }`}
                  aria-hidden="true"
                >
                  ♥
                </span>
              );
            })}
          </div>
        </div>

        {/* Phase / Throws badge */}
        <div className="flex items-center justify-between rounded-xl border border-cream-200 bg-white px-3 py-2">
          <span className="text-xs font-semibold text-soil-500">
            {hud.phase === 'AIMING' ? 'চেষ্টা' : 'অবস্থা'}
          </span>
          {hud.phase === 'AIMING' ? (
            <span className="font-display text-base font-extrabold text-marigold-600">
              {toBanglaDigits(hud.throwsLeft)}/{toBanglaDigits(hud.maxThrows)}
            </span>
          ) : (
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                hud.carryingStone
                  ? 'bg-paddy-100 text-paddy-900'
                  : hud.phase === 'WON'
                    ? 'bg-paddy-700 text-white'
                    : hud.phase === 'LOST'
                      ? 'bg-terracotta-600 text-white'
                      : 'bg-marigold-100 text-soil-900'
              }`}
            >
              {hud.carryingStone ? 'হাতে চাড়া' : PHASE_LABEL_BN[hud.phase]}
            </span>
          )}
        </div>
      </div>

      {/* Phase instruction banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-paddy-200/80 bg-paddy-50 px-3.5 py-2 text-xs font-semibold text-paddy-950 sm:text-sm">
        <div className="flex items-center gap-2">
          <span className="inline-flex rounded-md bg-paddy-800 px-2 py-0.5 text-[11px] font-bold text-white">
            {PHASE_LABEL_BN[hud.phase]}
          </span>
          <span>{hud.statusMessageBn}</span>
        </div>

        {hud.phase === 'AIMING' && hud.aimPowerPercent > 0 && (
          <div className="flex items-center gap-2">
            <div className="h-2 w-20 overflow-hidden rounded-full bg-cream-200">
              <div
                className="h-full rounded-full bg-gradient-to-r from-paddy-600 via-marigold-500 to-terracotta-600 transition-all duration-75"
                style={{ width: `${hud.aimPowerPercent}%` }}
              />
            </div>
            <span className="text-xs font-bold text-terracotta-700">
              {toBanglaDigits(hud.aimPowerPercent)}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
