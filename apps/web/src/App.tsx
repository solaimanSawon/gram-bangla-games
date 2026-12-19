import { GAMES_CATALOG } from '@gram-bangla/shared';
import { useState } from 'react';
import { ComingSoonSection } from './components/ComingSoonSection';
import { FeaturedGameCard } from './components/FeaturedGameCard';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { PhaserStageModal } from './components/PhaserStageModal';

export function App() {
  const [isStageOpen, setIsStageOpen] = useState(false);

  const featuredGame =
    GAMES_CATALOG.find((game) => game.featured) ?? GAMES_CATALOG[0];
  const comingSoonGames = GAMES_CATALOG.filter(
    (game) => game.status === 'coming_soon',
  );

  return (
    <div className="flex min-h-screen flex-col bg-cream-50 text-soil-900">
      <Header />

      <main className="flex-1">
        <HeroSection onPlaySevenStones={() => setIsStageOpen(true)} />
        <FeaturedGameCard
          game={featuredGame}
          onPlayNow={() => setIsStageOpen(true)}
        />
        <ComingSoonSection games={comingSoonGames} />
      </main>

      <Footer />

      <PhaserStageModal
        isOpen={isStageOpen}
        onClose={() => setIsStageOpen(false)}
      />
    </div>
  );
}

export default App;
