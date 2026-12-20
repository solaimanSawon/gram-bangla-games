import { GAMES_CATALOG } from '@gram-bangla/shared';
import { useState } from 'react';
import { ComingSoonSection } from './components/ComingSoonSection';
import { FeaturedGameCard } from './components/FeaturedGameCard';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { PhaserStageModal } from './components/PhaserStageModal';
import { PenFightCard } from './components/pen-fight/PenFightCard';
import { PenFightModal } from './components/pen-fight/PenFightModal';

type ActiveGameModal = 'seven-stones' | 'pen-fight' | null;

export function App() {
  const [activeModal, setActiveModal] = useState<ActiveGameModal>(null);

  const sevenStonesGame =
    GAMES_CATALOG.find((game) => game.id === 'seven-stones') ?? GAMES_CATALOG[0];
  const penFightGame =
    GAMES_CATALOG.find((game) => game.id === 'pen-fight') ?? GAMES_CATALOG[1];
  const comingSoonGames = GAMES_CATALOG.filter(
    (game) => game.status === 'coming_soon',
  );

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
                ★ এখনই খেলার উপযোগী
              </span>
              <h2 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
                আজকের মূল আকর্ষণ
              </h2>
            </div>
            <p className="text-sm text-soil-500">
              সাতচাড়া ও কলম টোক্কা — মোবাইল ও ডেস্কটপে সরাসরি খেলুন
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <FeaturedGameCard
              game={sevenStonesGame}
              onPlayNow={() => setActiveModal('seven-stones')}
            />
            <PenFightCard
              game={penFightGame}
              onPlayNow={() => setActiveModal('pen-fight')}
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
        onClose={() => setActiveModal(null)}
      />
    </div>
  );
}

export default App;
