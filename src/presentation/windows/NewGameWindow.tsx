import { useId, useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import { HERO_NAME_MAX_LENGTH, heroNameSchema } from '../../domain/hero/hero';
import { IMAGES } from '../assets';
import { startNewGameSession, useGameConfig, useSaveStore } from '../state/gameSessionStore';
import { useUiStore } from '../state/uiStore';
import { Window } from '../ui/Window';

export function NewGameWindow() {
  const closeWindow = useUiStore((state) => state.closeWindow);
  const startCampaign = useUiStore((state) => state.startCampaign);
  const config = useGameConfig();
  const saveStore = useSaveStore();
  const [heroName, setHeroName] = useState(config.scenario.hero.defaultName);
  const nameId = useId();
  const hintId = useId();
  const t = strings.newGame;
  const nameValid = heroNameSchema.safeParse(heroName).success;

  const start = () => {
    if (!nameValid) return;
    startNewGameSession(config, { heroName }, saveStore);
    startCampaign();
  };

  return (
    <Window
      name="newGame"
      title={strings.menu.items.newGame}
      onClose={closeWindow}
      size="large"
      footer={
        <>
          <button type="button" className="button" onClick={closeWindow}>
            {strings.common.cancel}
          </button>
          <button type="button" className="button button--primary" disabled={!nameValid} onClick={start}>
            {t.start}
          </button>
        </>
      }
    >
      <article className="mission-card">
        <img className="mission-card__art" src={IMAGES.loadingScreen} alt="" />
        <div className="mission-card__text">
          <p className="mission-card__label">{t.missionLabel}</p>
          <h3 className="mission-card__title">{t.missionTitle}</h3>
          <p>{t.missionText}</p>

          <form
            className="hero-name"
            onSubmit={(event) => {
              event.preventDefault();
              start();
            }}
          >
            <label htmlFor={nameId} className="field-row__label">
              {t.heroNameLabel}
            </label>
            <input
              id={nameId}
              className={`text-input${nameValid ? '' : ' text-input--invalid'}`}
              value={heroName}
              maxLength={HERO_NAME_MAX_LENGTH}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!nameValid}
              aria-describedby={hintId}
              onChange={(event) => setHeroName(event.target.value)}
            />
            <p id={hintId} className="note">
              {t.heroNameHint}
            </p>
          </form>

          <h4 className="section-title">{t.objectivesTitle}</h4>
          <ul className="objective-list">
            {t.objectives.map((objective) => (
              <li key={objective}>{objective}</li>
            ))}
          </ul>
          <p className="field-row">
            <span className="field-row__label">{t.difficultyLabel}</span>
            <span className="badge">{t.difficultyNormal}</span>
          </p>
        </div>
      </article>
    </Window>
  );
}
