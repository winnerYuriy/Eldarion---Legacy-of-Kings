import { loadGameConfig } from '../infrastructure/config/loadGameConfig';
import { createBrowserSaveStore } from '../infrastructure/save/browserSaveStore';
import { useGameAudio } from '../presentation/audio/useGameAudio';
import { FarewellScreen } from '../presentation/screens/FarewellScreen';
import { GameScreen } from '../presentation/screens/GameScreen';
import { IntroScreen } from '../presentation/screens/IntroScreen';
import { LoadingScreen } from '../presentation/screens/LoadingScreen';
import { MainMenuScreen } from '../presentation/screens/MainMenuScreen';
import { GameConfigContext, SaveStoreContext } from '../presentation/state/gameSessionStore';
import { useUiStore } from '../presentation/state/uiStore';

/** Корінь композиції: конфігурацію перевіряємо один раз під час запуску (TECHNICAL_DESIGN.md §13). */
const gameConfig = loadGameConfig();
/** Автозбереження у файл `avtosave` після кожного ходу (I-24); ручні слоти — Етап 8. */
const saveStore = createBrowserSaveStore();

function CurrentScreen() {
  const screen = useUiStore((state) => state.screen);

  switch (screen) {
    case 'loading':
      return <LoadingScreen />;
    case 'intro':
      return <IntroScreen />;
    case 'mainMenu':
      return <MainMenuScreen />;
    case 'game':
      return <GameScreen />;
    case 'farewell':
      return <FarewellScreen />;
  }
}

export function App() {
  useGameAudio();
  return (
    <GameConfigContext.Provider value={gameConfig}>
      <SaveStoreContext.Provider value={saveStore}>
        <CurrentScreen />
      </SaveStoreContext.Provider>
    </GameConfigContext.Provider>
  );
}
