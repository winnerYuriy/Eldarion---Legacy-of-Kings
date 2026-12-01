import { useId, useState, type KeyboardEvent } from 'react';
import { strings } from '../../config/content/strings.uk';
import { IMAGES } from '../assets';
import { useUiStore } from '../state/uiStore';
import { Window } from '../ui/Window';

const TABS = ['about', 'gallery', 'controls'] as const;
type Tab = (typeof TABS)[number];

export function ExtrasWindow() {
  const closeWindow = useUiStore((state) => state.closeWindow);
  const [tab, setTab] = useState<Tab>('about');
  const baseId = useId();
  const t = strings.extras;

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length] ?? 'about';
    setTab(next);
    document.getElementById(`${baseId}-tab-${next}`)?.focus();
  };

  return (
    <Window
      name="extras"
      title={strings.menu.items.extras}
      onClose={closeWindow}
      size="large"
      footer={
        <button type="button" className="button" onClick={closeWindow}>
          {strings.common.back}
        </button>
      }
    >
      <div className="tabs" role="tablist" onKeyDown={onTabKeyDown}>
        {TABS.map((id) => (
          <button
            key={id}
            id={`${baseId}-tab-${id}`}
            type="button"
            role="tab"
            className="tabs__tab"
            aria-selected={tab === id}
            aria-controls={`${baseId}-panel`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
          >
            {t.tabs[id]}
          </button>
        ))}
      </div>

      <div
        id={`${baseId}-panel`}
        className="tabs__panel"
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${tab}`}
      >
        {tab === 'about' && (
          <div className="about">
            <p className="about__title">{strings.game.title}</p>
            {t.aboutText.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            <p className="note">
              {strings.common.version} {__APP_VERSION__}
            </p>
          </div>
        )}

        {tab === 'gallery' && (
          <div className="gallery">
            {t.galleryItems.map((item) => (
              <figure key={item.id} className="gallery__item">
                <img src={IMAGES[item.id]} alt={item.caption} loading="lazy" />
                <figcaption>{item.caption}</figcaption>
              </figure>
            ))}
          </div>
        )}

        {tab === 'controls' && (
          <table className="controls-table">
            <tbody>
              {t.controls.map((row) => (
                <tr key={row.keys}>
                  <th scope="row">
                    <kbd>{row.keys}</kbd>
                  </th>
                  <td>{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Window>
  );
}
