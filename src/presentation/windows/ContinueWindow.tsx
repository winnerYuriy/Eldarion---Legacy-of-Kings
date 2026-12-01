import { strings } from '../../config/content/strings.uk';
import { useUiStore } from '../state/uiStore';
import { Window } from '../ui/Window';

/** Кількість слотів збереження (TECHNICAL_DESIGN.md §12). */
const SAVE_SLOTS = [1, 2, 3] as const;

export function ContinueWindow() {
  const closeWindow = useUiStore((state) => state.closeWindow);
  const t = strings.continueGame;

  return (
    <Window
      name="continue"
      title={strings.menu.items.continue}
      onClose={closeWindow}
      footer={
        <button type="button" className="button" onClick={closeWindow}>
          {strings.common.back}
        </button>
      }
    >
      <p>{t.noSaves}</p>
      <ul className="save-slots">
        {SAVE_SLOTS.map((slot) => (
          <li key={slot} className="save-slot save-slot--empty">
            <span className="save-slot__number">
              {t.slotLabel} {slot}
            </span>
            <span className="save-slot__info">{t.emptySlot}</span>
            <button type="button" className="button button--small" disabled>
              {t.load}
            </button>
          </li>
        ))}
      </ul>
      <p className="note">{t.devNote}</p>
    </Window>
  );
}
