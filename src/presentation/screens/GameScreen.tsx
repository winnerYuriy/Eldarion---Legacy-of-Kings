import { strings } from '../../config/content/strings.uk';
import { IMAGES } from '../assets';
import { useCurrentGameSession } from '../state/gameSessionStore';
import { useUiStore } from '../state/uiStore';
import { SettlementScreen } from './SettlementScreen';

/**
 * Екран кампанії. Поки що це екран поселення (Етап 3); глобальна карта з'явиться на Етапі 4.
 * Без активної сесії (сюди можна потрапити лише через «Нова гра») показує повернення в меню.
 */
export function GameScreen() {
  const session = useCurrentGameSession();
  const returnToMenu = useUiStore((state) => state.returnToMenu);

  if (session) return <SettlementScreen session={session} />;

  return (
    <main className="placeholder-screen" style={{ backgroundImage: `url(${IMAGES.loadingScreen})` }}>
      <section className="placeholder-screen__panel" data-screen="game">
        <h1 className="placeholder-screen__title">{strings.gameScreen.campaign}</h1>
        <p>{strings.gameScreen.placeholder}</p>
        <button type="button" className="button button--primary" onClick={returnToMenu}>
          {strings.gameScreen.toMenu}
        </button>
      </section>
    </main>
  );
}
