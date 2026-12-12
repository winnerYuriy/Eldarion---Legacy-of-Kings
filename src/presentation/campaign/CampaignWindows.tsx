import { strings } from '../../config/content/strings.uk';
import type { CampaignEventView, CampaignView } from '../../application/queries/campaignView';
import { IMAGES } from '../assets';
import { Window } from '../ui/Window';

const t = strings.mission;

export interface Line {
  readonly who: string;
  readonly text: string;
}

/** Репліки події: Ярема — з портретом, оповідь — курсивом, інші — з ім'ям мовця. */
function Lines({ lines, heroName, bonus = '' }: { lines: readonly Line[]; heroName: string; bonus?: string }) {
  return (
    <div className="mission-lines">
      {lines.map((line, index) => {
        const text = line.text.replaceAll('{name}', heroName).replaceAll('{bonus}', bonus);
        if (line.who === 'narrator') {
          return (
            <p key={index} className="mission-line mission-line--narrator">
              {text}
            </p>
          );
        }
        const speaker = t.speakers[line.who as keyof typeof t.speakers] ?? line.who;
        // Ярема говорить кілька реплік поспіль — портрет і ім'я лише біля першої.
        const continues = lines[index - 1]?.who === line.who;
        return (
          <div key={index} className={`mission-line mission-line--${line.who}`}>
            {line.who === 'yarema' &&
              (continues ? (
                <span className="mission-line__portrait mission-line__portrait--spacer" aria-hidden="true" />
              ) : (
                <img className="mission-line__portrait" src={IMAGES.yarema} alt={t.yaremaPortrait} />
              ))}
            <p>
              {!continues && <strong className="mission-line__speaker">{speaker}: </strong>}«{text}»
            </p>
          </div>
        );
      })}
    </div>
  );
}

interface EventWindowProps {
  event: CampaignEventView;
  heroName: string;
  /** Що саме зростає в загартованих розбійників — для тексту їхньої події. */
  bonus: string;
  /** Надсилає ResolveEvent; false — домен відмовив. */
  resolve: (eventId: string, choiceId: string | null) => boolean;
  /** Відповідь на обраний варіант: її показує екран, бо подія вже закрита в домені. */
  onResponse: (title: string, lines: readonly Line[]) => void;
}

/**
 * Вікно події місії (SCENARIO_01.md §7): репліки Яреми, а для події з вибором —
 * варіанти й відповідь на обраний. Подію без вибору можна закрити будь-як.
 */
export function CampaignEventWindow({ event, heroName, bonus, resolve, onResponse }: EventWindowProps) {
  const texts = t.events[event.id];
  if (!texts) return null;

  const hasChoices = event.choices.length > 0;
  const choose = (choiceId: string) => {
    const reply = texts.responses?.[choiceId] ?? [];
    if (resolve(event.id, choiceId) && reply.length > 0) onResponse(texts.title, reply);
  };
  return (
    <Window
      name={`event-${event.id}`}
      title={texts.title}
      closable={!hasChoices}
      onClose={() => resolve(event.id, null)}
      footer={
        hasChoices ? (
          event.choices.map((choiceId) => (
            <button key={choiceId} type="button" className="button" data-choice={choiceId} onClick={() => choose(choiceId)}>
              {texts.choices?.[choiceId] ?? choiceId}
            </button>
          ))
        ) : (
          <button type="button" className="button button--primary" onClick={() => resolve(event.id, null)}>
            {t.next}
          </button>
        )
      }
    >
      <Lines lines={texts.lines} heroName={heroName} bonus={bonus} />
    </Window>
  );
}

/** Відповідь на вибір у події (наприклад, розповідь перебіжчика). */
export function EventResponseWindow({
  title,
  lines,
  heroName,
  onClose,
}: {
  title: string;
  lines: readonly Line[];
  heroName: string;
  onClose: () => void;
}) {
  return (
    <Window
      name="event-response"
      title={title}
      onClose={onClose}
      footer={
        <button type="button" className="button button--primary" onClick={onClose}>
          {t.next}
        </button>
      }
    >
      <Lines lines={lines} heroName={heroName} />
    </Window>
  );
}

/** Вікно завершення місії: фінальні репліки й підсумки (SCENARIO_01_STORY.md §5). */
export function CampaignEndWindow({
  view,
  onNewCampaign,
  onMenu,
}: {
  view: CampaignView;
  onNewCampaign: () => void;
  onMenu: () => void;
}) {
  const victory = view.result === 'victory';
  const lines = victory ? t.end.victory : view.defeatReason === 'fortressCaptured' ? t.end.fortressCaptured : t.end.timeUp;
  const s = view.summary;
  return (
    <Window
      name="campaign-end"
      title={victory ? t.end.victoryTitle : t.end.defeatTitle}
      closable={false}
      onClose={onMenu}
      footer={
        <>
          <button type="button" className="button" onClick={onMenu}>
            {t.end.toMenu}
          </button>
          <button type="button" className="button button--primary" onClick={onNewCampaign}>
            {t.end.newCampaign}
          </button>
        </>
      }
    >
      <div data-campaign-result={view.result} data-defeat-reason={view.defeatReason ?? ''}>
        <Lines lines={lines} heroName={s.heroName} />
        <h3 className="panel__subtitle">{t.end.summaryTitle}</h3>
        <dl className="mission-summary">
          <dt>{t.end.turns}</dt>
          <dd>
            {s.turns} / {view.maxTurns}
          </dd>
          <dt>{strings.difficulty.label}</dt>
          <dd>{strings.difficulty.names[view.difficulty]}</dd>
          <dt>{t.end.population}</dt>
          <dd>{s.population}</dd>
          <dt>{t.end.tier}</dt>
          <dd>{s.tier}</dd>
          <dt>{t.end.objectives}</dt>
          <dd>
            {s.objectivesDone} / {s.objectivesTotal}
          </dd>
        </dl>
      </div>
    </Window>
  );
}

/** Панель цілей місії на карті: хід із ліміту, обов'язкові й додаткові цілі. */
export function ObjectivesPanel({ view }: { view: CampaignView }) {
  return (
    <section className="panel" aria-labelledby="objectives-title" data-panel="objectives">
      <h2 id="objectives-title" className="panel__title">
        {t.objectivesTitle}{' '}
        <span className="panel__counter" data-turn-limit={view.maxTurns}>
          {t.turnOf} {view.turn} {t.of} {view.maxTurns}
        </span>
      </h2>
      <ul className="objective-list">
        {view.objectives.map((objective) => (
          <li
            key={objective.id}
            className={`objective objective--${objective.status}`}
            data-objective={objective.id}
            data-status={objective.status}
          >
            <span aria-hidden="true">{objective.status === 'completed' ? '✅' : objective.required ? '⚔️' : '✦'}</span>{' '}
            {t.objectives[objective.id] ?? objective.id}{' '}
            <span className="note">
              ({objective.required ? t.required : t.optional}
              {objective.status === 'completed' ? ` · ${t.done}` : ''})
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
