import { strings } from '../../config/content/strings.uk';
import { tryCloseTab } from '../closeTab';
import { useUiStore } from '../state/uiStore';
import { Window } from '../ui/Window';

export function ExitWindow() {
  const closeWindow = useUiStore((state) => state.closeWindow);
  const exitGame = useUiStore((state) => state.exitGame);
  const t = strings.exit;

  return (
    <Window
      name="exit"
      title={strings.menu.items.exit}
      onClose={closeWindow}
      size="small"
      footer={
        <>
          <button type="button" className="button" onClick={closeWindow}>
            {strings.common.cancel}
          </button>
          <button type="button" className="button button--danger" onClick={() => tryCloseTab(exitGame)}>
            {t.confirm}
          </button>
        </>
      }
    >
      <p className="exit-question">{t.question}</p>
      <p className="note">{t.hint}</p>
    </Window>
  );
}
