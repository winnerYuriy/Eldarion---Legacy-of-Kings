import { strings } from '../../config/content/strings.uk';
import type { BanditUpgrade } from '../../domain/campaign/difficulty';

const t = strings.difficulty;

/** «здоров’я +10 %, атака +1» — лише те, що справді змінюється. */
export function upgradeText({ hpPercent, attack, armor }: BanditUpgrade): string {
  return [hpPercent && `${t.hp} +${hpPercent} %`, attack && `${t.attack} +${attack}`, armor && `${t.armor} +${armor}`]
    .filter(Boolean)
    .join(', ');
}
