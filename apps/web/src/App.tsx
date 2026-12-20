import { GAMES_CATALOG } from '@gram-bangla/shared';
import { useState } from 'react';
import { ComingSoonSection } from './components/ComingSoonSection';
import { FeaturedGameCard } from './components/FeaturedGameCard';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { PhaserStageModal } from './components/PhaserStageModal';
import { BaghChalCard } from './components/bagh-chal/BaghChalCard';
import { BaghChalModal } from './components/bagh-chal/BaghChalModal';
import { LudoCard } from './components/ludo/LudoCard';
import { LudoModal } from './components/ludo/LudoModal';
import { PenFightCard } from './components/pen-fight/PenFightCard';
import { PenFightModal } from './components/pen-fight/PenFightModal';
import { SholoGutiCard } from './components/sholo-guti/SholoGutiCard';
import { SholoGutiModal } from './components/sholo-guti/SholoGutiModal';

type ActiveGameModal = 'seven-stones' | 'pen-fight' | 'sholo-guti' | 'bagh-chal' | 'ludo' | null;

function readInitialRoomCodeFromUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = new URLSearchParams(window.location.search).get('room');
  if (!raw) return undefined;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function App() {
  const initialRoomCode = readInitialRoomCodeFromUrl();

  const [activeModal, setActiveModal] = useState<ActiveGameModal>(
    initialRoomCode ? 'pen-fight' : null,
  );
  const [penFightView, setPenFightView] = useState<'offline' | 'online'>(
    initialRoomCode ? 'online' : 'offline',
  );
  const [prefilledRoomCode, setPrefilledRoomCode] = useState<string | undefined>(initialRoomCode);

  const sevenStonesGame =
    GAMES_CATALOG.find((game) => game.id === 'seven-stones') ?? GAMES_CATALOG[0];
  const penFightGame =
    GAMES_CATALOG.find((game) => game.id === 'pen-fight') ?? GAMES_CATALOG[1];
  const sholoGutiGame =
    GAMES_CATALOG.find((game) => game.id === 'sholo-guti') ?? GAMES_CATALOG[2];
  const baghChalGame =
    GAMES_CATALOG.find((game) => game.id === 'bagh-chal') ?? GAMES_CATALOG[3];
  const ludoGame = GAMES_CATALOG.find((game) => game.id === 'ludo') ?? GAMES_CATALOG[4];
  const comingSoonGames = GAMES_CATALOG.filter(
    (game) => game.status === 'coming_soon',
  );

  const openPenFight = (view: 'offline' | 'online') => {
    setPenFightView(view);
    if (view === 'offline') {
      setPrefilledRoomCode(undefined);
    }
    setActiveModal('pen-fight');
  };

  return (
    <div className="flex min-h-screen flex-col bg-cream-50 text-soil-900">
      <Header />

      <main className="flex-1">
        <HeroSection onPlaySevenStones={() => setActiveModal('seven-stones')} />

        <section
          id="featured-game"
          className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14"
        >
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-terracotta-100 px-3 py-1 text-xs font-bold text-terracotta-700">
                ★ এখনই খেলার উপযোগী (৫টি খেলা)
              </span>
              <h2 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
                আজকের মূল আকর্ষণ
              </h2>
            </div>
            <p className="text-sm text-soil-500">
              সাতচাড়া, কলম টোক্কা, ১৬ গুটি, বাঘ-ছাগল ও লুডু — সরাসরি খেলুন
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            <FeaturedGameCard
              game={sevenStonesGame}
              onPlayNow={() => setActiveModal('seven-stones')}
            />
            <PenFightCard
              game={penFightGame}
              onPlayNow={() => openPenFight('offline')}
              onPlayOnline={() => openPenFight('online')}
            />
            <SholoGutiCard
              game={sholoGutiGame}
              onPlayNow={() => setActiveModal('sholo-guti')}
            />
            <BaghChalCard
              game={baghChalGame}
              onPlayNow={() => setActiveModal('bagh-chal')}
            />
            <LudoCard
              game={ludoGame}
              onPlayNow={() => setActiveModal('ludo')}
            />
          </div>
        </section>

        <ComingSoonSection games={comingSoonGames} />
      </main>

      <Footer />

      <PhaserStageModal
        isOpen={activeModal === 'seven-stones'}
        onClose={() => setActiveModal(null)}
      />

      <PenFightModal
        isOpen={activeModal === 'pen-fight'}
        initialView={penFightView}
        initialRoomCode={prefilledRoomCode}
        onClose={() => setActiveModal(null)}
      />

      <SholoGutiModal
        isOpen={activeModal === 'sholo-guti'}
        onClose={() => setActiveModal(null)}
      />

      <BaghChalModal
        isOpen={activeModal === 'bagh-chal'}
        onClose={() => setActiveModal(null)}
      />

      <LudoModal
        isOpen={activeModal === 'ludo'}
        onClose={() => setActiveModal(null)}
      />
    </div>
  );
}

export default App;
