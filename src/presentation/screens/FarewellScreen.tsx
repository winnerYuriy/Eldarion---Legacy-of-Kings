import { strings } from '../../config/content/strings.uk';
import { IMAGES } from '../assets';
import { useUiStore } from '../state/uiStore';

/**
 * Екран після виходу. Браузер не дає сторінці закрити вкладку, яку відкрив
 * користувач, тому гра показує прощання й дозволяє повернутися.
 */
export function FarewellScreen() {
  const returnToMenu = useUiStore((state) => state.returnToMenu);
  const t = strings.exit;

  return (
    <main className="placeholder-screen" style={{ backgroundImage: `url(${IMAGES.loadingScreen})` }}>
      <section className="placeholder-screen__panel" data-screen="farewell">
        <h1 className="placeholder-screen__title">{t.farewellTitle}</h1>
        <p>{t.farewellText}</p>
        <button type="button" className="button" onClick={returnToMenu}>
          {t.returnToGame}
        </button>
      </section>
    </main>
  );
}
