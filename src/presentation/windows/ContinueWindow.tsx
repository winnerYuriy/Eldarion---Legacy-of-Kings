import { useEffect, useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import { readSave, type SaveReadResult } from '../../application/save/saveGame';
import { resumeGameSession, useGameConfig, useSaveStore } from '../state/gameSessionStore';
import { useUiStore } from '../state/uiStore';
import { Window } from '../ui/Window';

/** Ручні слоти збереження (TECHNICAL_DESIGN.md §12) — на Етапі 8. */
const SAVE_SLOTS = [1, 2, 3] as const;

const dateFormat = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short' });

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

/** «Продовжити»: автозбереження після останнього завершеного ходу (I-24) і майбутні ручні слоти. */
export function ContinueWindow() {
  const closeWindow = useUiStore((state) => state.closeWindow);
  const startCampaign = useUiStore((state) => state.startCampaign);
  const config = useGameConfig();
  const saveStore = useSaveStore();
  const [save, setSave] = useState<SaveReadResult | null>(null);

  useEffect(() => {
    let alive = true;
    const reading = saveStore ? readSave(saveStore, config) : Promise.resolve<SaveReadResult>({ status: 'empty' });
    void reading.then((result) => {
      if (alive) setSave(result);
    });
    return () => {
      alive = false;
    };
  }, [saveStore, config]);
  const t = strings.continueGame;

  const load = () => {
    if (save?.status !== 'ok') return;
    resumeGameSession(config, save.record, saveStore);
    startCampaign();
  };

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
      {save === null && <p className="note">{t.reading}</p>}
      {save?.status === 'empty' && <p>{t.noSaves}</p>}
      {save?.status === 'corrupted' && <p role="alert">{t.corrupted}</p>}
      <ul className="save-slots">
        {save?.status === 'ok' && (
          <li className="save-slot" data-slot="auto">
            <span className="save-slot__number" title={t.autosaveTitle}>
              💾 {t.autosaveLabel}
            </span>
            <span className="save-slot__info">
              {save.record.summary.heroName} · {t.turn} {save.record.summary.turn} ·{' '}
              {strings.difficulty.names[save.record.state.difficulty]}
              <span className="note"> · {formatDate(save.record.savedAt)}</span>
            </span>
            <button type="button" className="button button--small button--primary" onClick={load}>
              {t.load}
            </button>
          </li>
        )}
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
