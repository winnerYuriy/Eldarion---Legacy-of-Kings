import { useEffect, useRef, type KeyboardEvent } from 'react';
import { strings } from '../../config/content/strings.uk';
import { IMAGES } from '../assets';
import { useUiStore, type MenuWindow } from '../state/uiStore';
import { ContinueWindow } from '../windows/ContinueWindow';
import { ExitWindow } from '../windows/ExitWindow';
import { ExtrasWindow } from '../windows/ExtrasWindow';
import { NewGameWindow } from '../windows/NewGameWindow';
import { SettingsWindow } from '../windows/SettingsWindow';
import { useCurrentGameSession } from '../state/gameSessionStore';
import { hotspotStyle, menuHotspots } from './mainMenuLayout';

const WINDOWS: Record<MenuWindow, () => React.JSX.Element> = {
  newGame: NewGameWindow,
  continue: ContinueWindow,
  settings: SettingsWindow,
  extras: ExtrasWindow,
  exit: ExitWindow,
};

const showHotspots = new URLSearchParams(window.location.search).has('hotspots');

export function MainMenuScreen() {
  const openWindow = useUiStore((state) => state.openWindow);
  const showWindow = useUiStore((state) => state.showWindow);
  const returnToGame = useUiStore((state) => state.returnToGame);
  // Після перемоги чи поразки повертатися нікуди.
  const session = useCurrentGameSession();
  const hotspots = menuHotspots(session?.getSnapshot().state.campaign.result === 'inProgress');
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const focusItem = (index: number) => {
    const count = itemRefs.current.length;
    itemRefs.current[(index + count) % count]?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const current = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(current + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(current < 0 ? -1 : current - 1);
    }
  };

  // Стрілки працюють, навіть коли фокус ще не на меню (наприклад, одразу після завантаження).
  useEffect(() => {
    if (openWindow !== null) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const inMenu = itemRefs.current.includes(document.activeElement as HTMLButtonElement);
      if (inMenu) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        focusItem(event.key === 'ArrowDown' ? 0 : -1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openWindow]);

  const ActiveWindow = openWindow === null ? null : WINDOWS[openWindow];

  return (
    <main className="menu-screen">
      <div
        className="menu-screen__backdrop"
        style={{ backgroundImage: `url(${IMAGES.mainMenu})` }}
        aria-hidden="true"
      />
      <div className={`menu-stage${showHotspots ? ' menu-stage--debug' : ''}`}>
        <img className="menu-stage__art" src={IMAGES.mainMenu} alt={strings.game.title} draggable={false} />
        <h1 className="visually-hidden">{strings.game.title}</h1>
        <nav className="menu-stage__nav" aria-label={strings.menu.ariaLabel} onKeyDown={onMenuKeyDown}>
          {hotspots.map((spot, index) => (
            <button
              key={spot.id}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              type="button"
              className={spot.id === 'resume' ? 'menu-hotspot menu-hotspot--resume' : 'menu-hotspot'}
              style={hotspotStyle(spot)}
              aria-label={strings.menu.items[spot.id]}
              data-menu-item={spot.id}
              aria-haspopup={spot.id === 'resume' ? undefined : 'dialog'}
              aria-expanded={spot.id === 'resume' ? undefined : openWindow === spot.id}
              onClick={() => (spot.id === 'resume' ? returnToGame() : showWindow(spot.id))}
            >
              {strings.menu.items[spot.id]}
            </button>
          ))}
        </nav>
        <p className="menu-stage__version">
          {strings.common.version} {__APP_VERSION__}
        </p>
      </div>
      {ActiveWindow && <ActiveWindow />}
    </main>
  );
}
