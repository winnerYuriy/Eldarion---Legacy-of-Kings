import { strings } from '../../config/content/strings.uk';
import type { ResourceBundle } from '../../domain/economy/resources';
import { Window } from '../ui/Window';
import { costText } from './format';

const t = strings.settlement;

interface UnlockWindowProps {
  slotIndex: number;
  cost: ResourceBundle;
  affordable: boolean;
  /** Чому розчистити зараз не можна. */
  reason?: string;
  onUnlock: () => void;
  onClose: () => void;
}

/** Закрита ділянка села: розчистка за ресурси — будівельна дія ходу (I-28). */
export function UnlockWindow({ slotIndex, cost, affordable, reason, onUnlock, onClose }: UnlockWindowProps) {
  return (
    <Window
      name="unlock"
      initialFocus="dialog"
      title={`${t.unlockTitle} · ${t.plot} ${slotIndex}`}
      onClose={onClose}
      size="small"
      footer={
        <button type="button" className="button button--primary" disabled={!affordable} onClick={onUnlock}>
          {t.unlock} · {costText(cost)}
        </button>
      }
    >
      <p className="note">{t.unlockNote}</p>
      {reason && <p className="build-option__reason">{reason}</p>}
    </Window>
  );
}
