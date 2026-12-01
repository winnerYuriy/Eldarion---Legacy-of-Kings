import { strings } from '../../config/content/strings.uk';
import { IMAGES } from '../assets';
import { startNewGameSession, useGameConfig } from '../state/gameSessionStore';
import { useUiStore } from '../state/uiStore';
import { Window } from '../ui/Window';

export function NewGameWindow() {
  const closeWindow = useUiStore((state) => state.closeWindow);
  const startCampaign = useUiStore((state) => state.startCampaign);
  const config = useGameConfig();
  const t = strings.newGame;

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
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              startNewGameSession(config);
              startCampaign();
            }}
          >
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
