import { strings } from '../../config/content/strings.uk';
import { IMAGES } from '../assets';
import { useUiStore } from '../state/uiStore';

/** Тимчасовий екран кампанії: ігрові екрани з'являться з Етапу 3А. */
export function GameScreen() {
  const returnToMenu = useUiStore((state) => state.returnToMenu);
  const t = strings.gameScreen;

  return (
    <main className="placeholder-screen" style={{ backgroundImage: `url(${IMAGES.loadingScreen})` }}>
      <section className="placeholder-screen__panel" data-screen="game">
        <h1 className="placeholder-screen__title">{t.campaign}</h1>
        <p className="badge">
          {t.turn} 1
        </p>
        <p>{t.placeholder}</p>
        <button type="button" className="button button--primary" onClick={returnToMenu}>
          {t.toMenu}
        </button>
      </section>
    </main>
  );
}
