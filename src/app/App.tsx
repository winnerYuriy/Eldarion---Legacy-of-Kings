import { loadGameConfig } from '../infrastructure/config/loadGameConfig';
import { FarewellScreen } from '../presentation/screens/FarewellScreen';
import { GameScreen } from '../presentation/screens/GameScreen';
import { IntroScreen } from '../presentation/screens/IntroScreen';
import { LoadingScreen } from '../presentation/screens/LoadingScreen';
import { MainMenuScreen } from '../presentation/screens/MainMenuScreen';
import { GameConfigContext } from '../presentation/state/gameSessionStore';
import { useUiStore } from '../presentation/state/uiStore';

/** Корінь композиції: конфігурацію перевіряємо один раз під час запуску (TECHNICAL_DESIGN.md §13). */
const gameConfig = loadGameConfig();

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
  return (
    <GameConfigContext.Provider value={gameConfig}>
      <CurrentScreen />
    </GameConfigContext.Provider>
  );
}
