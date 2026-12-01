import { FarewellScreen } from '../presentation/screens/FarewellScreen';
import { GameScreen } from '../presentation/screens/GameScreen';
import { IntroScreen } from '../presentation/screens/IntroScreen';
import { LoadingScreen } from '../presentation/screens/LoadingScreen';
import { MainMenuScreen } from '../presentation/screens/MainMenuScreen';
import { useUiStore } from '../presentation/state/uiStore';

export function App() {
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
