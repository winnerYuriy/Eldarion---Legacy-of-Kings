import { useEffect } from 'react';
import { useSettingsStore } from '../state/settingsStore';
import { useUiStore } from '../state/uiStore';
import { playSound, setHidden, setMusic, setVolumes, unlock } from './audioEngine';

const CLICKABLE = 'button, [role=tab], input[type=checkbox], input[type=radio], select';

/** Звук усієї гри: дозвіл браузера, гучність із налаштувань, клацання кнопок, музика меню. */
export function useGameAudio(): void {
  const screen = useUiStore((state) => state.screen);
  const musicVolume = useSettingsStore((state) => state.musicVolume);
  const effectsVolume = useSettingsStore((state) => state.effectsVolume);

  useEffect(() => setVolumes({ music: musicVolume, effects: effectsVolume }), [musicVolume, effectsVolume]);

  // У грі мелодію обирає екран кампанії; вступний ролик має власний звук.
  useEffect(() => {
    if (screen === 'mainMenu') setMusic('menu');
    else if (screen !== 'game') setMusic(null);
  }, [screen]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      unlock();
      const control = event.target instanceof Element ? event.target.closest(CLICKABLE) : null;
      // Клітини битви мають власні звуки — рух і удари.
      if (control && !control.classList.contains('battle-cell')) playSound('click');
    };
    const onVisibility = () => setHidden(document.hidden);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', unlock, true);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('keydown', unlock, true);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
