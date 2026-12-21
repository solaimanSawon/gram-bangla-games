import { GAMES_CATALOG, type OnlineGameType } from '@gram-bangla/shared';
import { useEffect, useState } from 'react';
import { ComingSoonSection } from './components/ComingSoonSection';
import { FeaturedGameCard } from './components/FeaturedGameCard';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { PhaserStageModal } from './components/PhaserStageModal';
import { BaghChalCard } from './components/bagh-chal/BaghChalCard';
import { BaghChalModal } from './components/bagh-chal/BaghChalModal';
import { loadStoredBaghChalSession } from './components/bagh-chal/BaghChalOnlineView';
import { CarromCard } from './components/carrom/CarromCard';
import { CarromModal } from './components/carrom/CarromModal';
import { loadStoredCarromSession } from './components/carrom/CarromOnlineView';
import { LudoCard } from './components/ludo/LudoCard';
import { LudoModal } from './components/ludo/LudoModal';
import { loadStoredLudoSession } from './components/ludo/LudoOnlineView';
import { PenFightCard } from './components/pen-fight/PenFightCard';
import { PenFightModal } from './components/pen-fight/PenFightModal';
import { loadStoredPenFightSession } from './components/pen-fight/PenFightOnlineView';
import { SholoGutiCard } from './components/sholo-guti/SholoGutiCard';
import { SholoGutiModal } from './components/sholo-guti/SholoGutiModal';
import { loadStoredSholoGutiSession } from './components/sholo-guti/SholoGutiOnlineView';
import { SnakesLaddersCard } from './components/snakes-ladders/SnakesLaddersCard';
import { SnakesLaddersModal } from './components/snakes-ladders/SnakesLaddersModal';
import { loadStoredSnakesLaddersSession } from './components/snakes-ladders/SnakesLaddersOnlineView';

type ActiveGameModal =
  | 'seven-stones'
  | 'pen-fight'
  | 'sholo-guti'
  | 'bagh-chal'
  | 'ludo'
  | 'carrom'
  | 'snakes-ladders'
  | null;

function readInitialRoomParams(): { code?: string; game?: OnlineGameType } {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room');
  const gameParam = params.get('game');
  if (!raw) return {};
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (cleaned.length === 0) return {};

  if (
    gameParam === 'ludo' ||
    gameParam === 'pen-fight' ||
    gameParam === 'sholo-guti' ||
    gameParam === 'bagh-chal' ||
    gameParam === 'carrom' ||
    gameParam === 'snakes-ladders'
  ) {
    return { code: cleaned, game: gameParam };
  }

  const storedLudo = loadStoredLudoSession();
  if (storedLudo && storedLudo.code === cleaned) return { code: cleaned, game: 'ludo' };

  const storedSg = loadStoredSholoGutiSession();
  if (storedSg && storedSg.code === cleaned) return { code: cleaned, game: 'sholo-guti' };

  const storedBc = loadStoredBaghChalSession();
  if (storedBc && storedBc.code === cleaned) return { code: cleaned, game: 'bagh-chal' };

  const storedPf = loadStoredPenFightSession();
  if (storedPf && storedPf.code === cleaned) return { code: cleaned, game: 'pen-fight' };

  const storedCr = loadStoredCarromSession();
  if (storedCr && storedCr.code === cleaned) return { code: cleaned, game: 'carrom' };

  const storedSl = loadStoredSnakesLaddersSession();
  if (storedSl && storedSl.code === cleaned) return { code: cleaned, game: 'snakes-ladders' };

  return { code: cleaned };
}

export function App() {
  const initialParams = readInitialRoomParams();

  const [activeModal, setActiveModal] = useState<ActiveGameModal>(() => {
    if (!initialParams.code || !initialParams.game) return null;
    return initialParams.game;
  });
  const [penFightView, setPenFightView] = useState<'offline' | 'online'>(
    initialParams.game === 'pen-fight' ? 'online' : 'offline',
  );
  const [ludoView, setLudoView] = useState<'offline' | 'online'>(
    initialParams.game === 'ludo' ? 'online' : 'offline',
  );
  const [sholoGutiView, setSholoGutiView] = useState<'offline' | 'online'>(
    initialParams.game === 'sholo-guti' ? 'online' : 'offline',
  );
  const [baghChalView, setBaghChalView] = useState<'offline' | 'online'>(
    initialParams.game === 'bagh-chal' ? 'online' : 'offline',
  );
  const [carromView, setCarromView] = useState<'offline' | 'online'>(
    initialParams.game === 'carrom' ? 'online' : 'offline',
  );
  const [snakesLaddersView, setSnakesLaddersView] = useState<'offline' | 'online'>(
    initialParams.game === 'snakes-ladders' ? 'online' : 'offline',
  );
  const [prefilledRoomCode, setPrefilledRoomCode] = useState<string | undefined>(
    initialParams.code,
  );

  // Resolve plain ?room=CODE links against /api/rooms/:code for all 6 online games
  useEffect(() => {
    if (!initialParams.code || initialParams.game) return;
    let cancelled = false;
    const resolveRoom = async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(initialParams.code!)}`);
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { found?: boolean; gameType?: OnlineGameType };
          if (data.gameType === 'ludo') {
            setLudoView('online');
            setActiveModal('ludo');
            return;
          }
          if (data.gameType === 'sholo-guti') {
            setSholoGutiView('online');
            setActiveModal('sholo-guti');
            return;
          }
          if (data.gameType === 'bagh-chal') {
            setBaghChalView('online');
            setActiveModal('bagh-chal');
            return;
          }
          if (data.gameType === 'carrom') {
            setCarromView('online');
            setActiveModal('carrom');
            return;
          }
          if (data.gameType === 'snakes-ladders') {
            setSnakesLaddersView('online');
            setActiveModal('snakes-ladders');
            return;
          }
        }
      } catch {
        // Fallback below
      }
      if (!cancelled) {
        setPenFightView('online');
        setActiveModal('pen-fight');
      }
    };
    void resolveRoom();
    return () => {
      cancelled = true;
    };
  }, [initialParams.code, initialParams.game]);

  const sevenStonesGame =
    GAMES_CATALOG.find((game) => game.id === 'seven-stones') ?? GAMES_CATALOG[0];
  const penFightGame =
    GAMES_CATALOG.find((game) => game.id === 'pen-fight') ?? GAMES_CATALOG[1];
  const sholoGutiGame =
    GAMES_CATALOG.find((game) => game.id === 'sholo-guti') ?? GAMES_CATALOG[2];
  const baghChalGame =
    GAMES_CATALOG.find((game) => game.id === 'bagh-chal') ?? GAMES_CATALOG[3];
  const ludoGame = GAMES_CATALOG.find((game) => game.id === 'ludo') ?? GAMES_CATALOG[4];
  const carromGame = GAMES_CATALOG.find((game) => game.id === 'carrom') ?? GAMES_CATALOG[5];
  const snakesLaddersGame =
    GAMES_CATALOG.find((game) => game.id === 'snakes-ladders') ?? GAMES_CATALOG[6];
  const comingSoonGames = GAMES_CATALOG.filter((game) => game.status === 'coming_soon');

  const openPenFight = (view: 'offline' | 'online') => {
    setPenFightView(view);
    if (view === 'offline') setPrefilledRoomCode(undefined);
    setActiveModal('pen-fight');
  };

  const openLudo = (view: 'offline' | 'online') => {
    setLudoView(view);
    if (view === 'offline') setPrefilledRoomCode(undefined);
    setActiveModal('ludo');
  };

  const openSholoGuti = (view: 'offline' | 'online') => {
    setSholoGutiView(view);
    if (view === 'offline') setPrefilledRoomCode(undefined);
    setActiveModal('sholo-guti');
  };

  const openBaghChal = (view: 'offline' | 'online') => {
    setBaghChalView(view);
    if (view === 'offline') setPrefilledRoomCode(undefined);
    setActiveModal('bagh-chal');
  };

  const openCarrom = (view: 'offline' | 'online') => {
    setCarromView(view);
    if (view === 'offline') setPrefilledRoomCode(undefined);
    setActiveModal('carrom');
  };

  const openSnakesLadders = (view: 'offline' | 'online') => {
    setSnakesLaddersView(view);
    if (view === 'offline') setPrefilledRoomCode(undefined);
    setActiveModal('snakes-ladders');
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
                ★ এখনই খেলার উপযোগী (৭টি খেলা)
              </span>
              <h2 className="mt-2 font-display text-2xl font-extrabold text-paddy-950 sm:text-3xl">
                আজকের মূল আকর্ষণ
              </h2>
            </div>
            <p className="text-sm text-soil-500">
              সাতচাড়া, কলম টোক্কা, ১৬ গুটি, বাঘ-ছাগল, লুডু, ক্যারাম ও সাপ-লুডু — সরাসরি খেলুন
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
              onPlayNow={() => openSholoGuti('offline')}
              onPlayOnline={() => openSholoGuti('online')}
            />
            <BaghChalCard
              game={baghChalGame}
              onPlayNow={() => openBaghChal('offline')}
              onPlayOnline={() => openBaghChal('online')}
            />
            <LudoCard
              game={ludoGame}
              onPlayNow={() => openLudo('offline')}
              onPlayOnline={() => openLudo('online')}
            />
            <CarromCard
              game={carromGame}
              onPlayNow={() => openCarrom('offline')}
              onPlayOnline={() => openCarrom('online')}
            />
            <SnakesLaddersCard
              game={snakesLaddersGame}
              onPlayNow={() => openSnakesLadders('offline')}
              onPlayOnline={() => openSnakesLadders('online')}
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
        initialView={sholoGutiView}
        initialRoomCode={prefilledRoomCode}
        onClose={() => setActiveModal(null)}
      />

      <BaghChalModal
        isOpen={activeModal === 'bagh-chal'}
        initialView={baghChalView}
        initialRoomCode={prefilledRoomCode}
        onClose={() => setActiveModal(null)}
      />

      <LudoModal
        isOpen={activeModal === 'ludo'}
        initialView={ludoView}
        initialRoomCode={prefilledRoomCode}
        onClose={() => setActiveModal(null)}
      />

      <CarromModal
        isOpen={activeModal === 'carrom'}
        initialView={carromView}
        initialRoomCode={prefilledRoomCode}
        onClose={() => setActiveModal(null)}
      />

      <SnakesLaddersModal
        isOpen={activeModal === 'snakes-ladders'}
        initialView={snakesLaddersView}
        initialRoomCode={prefilledRoomCode}
        onClose={() => setActiveModal(null)}
      />
    </div>
  );
}

export default App;
