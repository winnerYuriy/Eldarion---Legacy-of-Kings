import { useEffect, useId, useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import { useSettingsStore } from '../state/settingsStore';
import { useUiStore } from '../state/uiStore';
import { Window } from '../ui/Window';

function useFullscreen() {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled;
  const [active, setActive] = useState(() => document.fullscreenElement !== null);

  useEffect(() => {
    const onChange = () => setActive(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = () => {
    const request = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    // Браузер може відмовити (наприклад, без жесту користувача) — це не помилка гри.
    request.catch(() => undefined);
  };

  return { supported, active, toggle };
}

interface VolumeSliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  name: string;
}

function VolumeSlider({ label, value, onChange, name }: VolumeSliderProps) {
  const id = useId();
  return (
    <div className="setting">
      <label htmlFor={id} className="setting__label">
        {label}
      </label>
      <input
        id={id}
        name={name}
        className="slider"
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output htmlFor={id} className="setting__value">
        {value}%
      </output>
    </div>
  );
}

export function SettingsWindow() {
  const closeWindow = useUiStore((state) => state.closeWindow);
  const musicVolume = useSettingsStore((state) => state.musicVolume);
  const effectsVolume = useSettingsStore((state) => state.effectsVolume);
  const setMusicVolume = useSettingsStore((state) => state.setMusicVolume);
  const setEffectsVolume = useSettingsStore((state) => state.setEffectsVolume);
  const resetSettings = useSettingsStore((state) => state.resetSettings);
  const showIntro = useSettingsStore((state) => state.showIntro);
  const setShowIntro = useSettingsStore((state) => state.setShowIntro);
  const fullscreen = useFullscreen();
  const languageId = useId();
  const t = strings.settings;

  return (
    <Window
      name="settings"
      title={strings.menu.items.settings}
      onClose={closeWindow}
      footer={
        <>
          <button type="button" className="button" onClick={resetSettings}>
            {strings.common.reset}
          </button>
          <button type="button" className="button button--primary" onClick={closeWindow}>
            {strings.common.done}
          </button>
        </>
      }
    >
      <section className="settings-section">
        <h3 className="section-title">{t.audioSection}</h3>
        <VolumeSlider name="musicVolume" label={t.musicVolume} value={musicVolume} onChange={setMusicVolume} />
        <VolumeSlider
          name="effectsVolume"
          label={t.effectsVolume}
          value={effectsVolume}
          onChange={setEffectsVolume}
        />
        <p className="note">{t.audioNote}</p>
      </section>

      <section className="settings-section">
        <h3 className="section-title">{t.displaySection}</h3>
        <label className="setting setting--toggle">
          <input
            type="checkbox"
            name="showIntro"
            checked={showIntro}
            onChange={(event) => setShowIntro(event.target.checked)}
          />
          <span className="setting__label">{t.showIntro}</span>
        </label>
        {fullscreen.supported ? (
          <label className="setting setting--toggle">
            <input type="checkbox" checked={fullscreen.active} onChange={fullscreen.toggle} />
            <span className="setting__label">{t.fullscreen}</span>
          </label>
        ) : (
          <p className="note">{t.fullscreenUnavailable}</p>
        )}
      </section>

      <section className="settings-section">
        <h3 className="section-title">{t.languageSection}</h3>
        <div className="setting">
          <label htmlFor={languageId} className="setting__label">
            {t.language}
          </label>
          <select id={languageId} className="select" disabled value="uk">
            <option value="uk">{t.languageUkrainian}</option>
          </select>
        </div>
      </section>
    </Window>
  );
}
