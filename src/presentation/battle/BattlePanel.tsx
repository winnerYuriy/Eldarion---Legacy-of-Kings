import { strings } from '../../config/content/strings.uk';
import type { BattleStackView, BattleView } from '../../application/queries/battleView';
import type { BattleLogEntry } from '../../domain/battle/battle';
import { upgradeText } from '../campaign/difficultyFormat';
import { unitName } from '../settlement/armyFormat';
import { UnitArt } from '../ui/UnitArt';
import { Window } from '../ui/Window';

const t = strings.battle;

interface BattlePanelProps {
  view: BattleView;
  /** Надсилає команду битви; false — домен відмовив (повідомлення показує екран кампанії). */
  run: (command: Record<string, unknown>) => boolean;
}

function stackLabel(stack: BattleStackView): string {
  return `${unitName(stack.unitTypeId)} ${stack.count}${stack.hardened ? ` (${strings.difficulty.hardened})` : ''}`;
}

function logLine(entry: BattleLogEntry, name: (id: string) => string, playerSide: BattleView['playerSide']): string {
  const l = t.log;
  switch (entry.kind) {
    case 'round':
      return `— ${l.round} ${entry.round} —`;
    case 'move':
      return `${name(entry.stackId)} ${l.moved}`;
    case 'attack': {
      const verb = entry.retaliation ? l.retaliates : entry.ranged ? l.shoots : l.attacks;
      const flank = entry.flank ? ` (${l.flank})` : '';
      return `${name(entry.stackId)} ${verb} ${name(entry.targetId)}${flank}: −${entry.damage}, ${l.killed} ${entry.killed}`;
    }
    case 'defend':
      return `${name(entry.stackId)} ${l.defends}`;
    case 'wait':
      return `${name(entry.stackId)} ${l.waits}`;
    case 'skip':
      return `${name(entry.stackId)} ${l.skips}`;
    case 'destroyed':
      return `${name(entry.stackId)}: ${l.destroyed}`;
    case 'morale':
      return `${name(entry.stackId)}: ${l.morale} ${entry.change > 0 ? '+' : ''}${entry.change}`;
    case 'retreat':
      return `${entry.side === playerSide ? l.youRetreat : l.enemyRetreats}`;
    case 'end':
      return '';
  }
}

/**
 * Тимчасовий екран битви (MVP_ROADMAP.md Етап 6): бойова карта 12 × 8 на DOM-сітці,
 * панель загону, що діє, журнал і вікно результату. Фінальний вигляд — на Етапі 9.
 */
export function BattlePanel({ view, run }: BattlePanelProps) {
  const living = view.stacks.filter((s) => s.alive);
  // Чий хід — визначає ініціатива (I-26): гравець не обирає загін.
  const selected = living.find((s) => s.canAct) ?? null;
  const moves = new Map((selected?.moves ?? []).map((m) => [`${m.x},${m.y}`, m.cost]));
  const targets = new Map((selected?.targets ?? []).map((target) => [target.id, target]));
  const name = (id: string) => {
    const stack = view.stacks.find((s) => s.id === id);
    if (!stack) return id;
    return `${stack.own ? '' : `${t.enemy}: `}${unitName(stack.unitTypeId)}`;
  };

  const clickCell = (x: number, y: number) => {
    const occupant = living.find((s) => s.position.x === x && s.position.y === y);
    if (occupant?.own || !selected) return;
    if (occupant && targets.has(occupant.id)) {
      run({ type: 'AttackBattleUnit', stackId: selected.id, targetId: occupant.id });
      return;
    }
    if (!occupant && moves.has(`${x},${y}`)) run({ type: 'MoveBattleUnit', stackId: selected.id, x, y });
  };

  const cells = [];
  for (let y = 0; y < view.height; y++) {
    for (let x = 0; x < view.width; x++) {
      const terrain = view.tiles[y * view.width + x] ?? 'plain';
      const occupant = living.find((s) => s.position.x === x && s.position.y === y);
      const target = occupant ? targets.get(occupant.id) : undefined;
      const move = !occupant && moves.has(`${x},${y}`);
      let label = `${t.cell} ${x + 1}, ${y + 1}: ${t.terrain[terrain] ?? terrain}`;
      if (occupant) label = `${occupant.own ? '' : `${t.enemy}: `}${stackLabel(occupant)}`;
      if (target && occupant) label = `${t.attack}: ${stackLabel(occupant)} (−${target.damage})`;
      if (move) label = `${t.moveTo}: ${x + 1}, ${y + 1}`;
      const classes = ['battle-cell', `battle-cell--${terrain}`];
      if (move) classes.push('battle-cell--move');
      if (target) classes.push('battle-cell--target');
      cells.push(
        <button
          key={`${x},${y}`}
          type="button"
          className={classes.join(' ')}
          data-cell={`${x},${y}`}
          aria-label={label}
          title={label}
          onClick={() => clickCell(x, y)}
        >
          {occupant && (
            <span
              className={[
                'battle-token',
                occupant.own ? 'battle-token--own' : 'battle-token--enemy',
                occupant.id === selected?.id ? 'battle-token--selected' : '',
                occupant.activated ? 'battle-token--done' : '',
              ].join(' ')}
              data-stack={occupant.id}
              data-side={occupant.side}
            >
              <UnitArt className="battle-token__art" unitTypeId={occupant.unitTypeId} ownerId={occupant.ownerId} mirrored={occupant.side === 'defender'} />
              <span className="battle-token__count">{occupant.count}</span>
              {occupant.defending && <span className="battle-token__badge" aria-hidden="true">🛡</span>}
              {occupant.shaken && <span className="battle-token__badge battle-token__badge--left" aria-hidden="true">⚠</span>}
              <span className="battle-token__hp" style={{ width: `${Math.round((occupant.hp / occupant.maxHp) * 100)}%` }} />
            </span>
          )}
          {target && <span className="battle-cell__damage" aria-hidden="true">−{target.damage}</span>}
        </button>,
      );
    }
  }

  const logLines = view.log
    .map((entry) => logLine(entry, name, view.playerSide))
    .filter((line) => line !== '')
    .slice(-14);

  return (
    <div className="battle-layout" data-panel="battle">
      <section className="battle-field" aria-labelledby="battle-title">
        <header className="battle-field__header">
          <h2 id="battle-title" className="panel__title">
            ⚔️ {t.title} · {t.templates[view.templateId] ?? view.templateId}
          </h2>
          <p className="battle-field__status" data-round={view.round}>
            {t.round} {view.round}/{view.maxRounds} ·{' '}
            <strong>{view.status === 'finished' ? '' : view.playerTurn ? t.yourTurn : t.enemyTurn}</strong>
          </p>
          {view.hardening && (
            <p className="battle-field__hardened" data-hardened>
              {strings.difficulty.hardenedBattle}: {upgradeText(view.hardening)}
            </p>
          )}
        </header>
        <div
          className="battle-grid"
          role="group"
          aria-label={t.gridLabel}
          style={{ gridTemplateColumns: `repeat(${view.width}, 1fr)` }}
        >
          {cells}
        </div>
        <p className="note">{t.hint}</p>
      </section>

      <aside className="battle-side">
        <section className="panel" aria-labelledby="battle-unit-title" data-panel="battle-unit">
          <h2 id="battle-unit-title" className="panel__title">{t.selected}</h2>
          {selected ? (
            <>
              <div className="battle-unit__figure">
                <UnitArt className="battle-unit__art" unitTypeId={selected.unitTypeId} ownerId={selected.ownerId} />
              </div>
              <p className="build-option__name">{stackLabel(selected)}</p>
              <p>
                {t.hp}: {selected.hp}/{selected.maxHp} · {t.morale}: {selected.morale}
                {selected.shaken && ` (${t.shaken})`}
              </p>
              <p>
                {t.actionPoints}: <strong data-ap={selected.actionPoints}>{selected.actionPoints}</strong>
                {selected.defending && ` · 🛡 ${t.defending}`}
              </p>
              <div className="battle-actions">
                <button
                  type="button"
                  className="button button--small"
                  disabled={!selected.canDefend}
                  title={t.defendHint}
                  onClick={() => run({ type: 'DefendBattleUnit', stackId: selected.id })}
                >
                  🛡 {t.defend}
                </button>
                <button
                  type="button"
                  className="button button--small button--primary"
                  onClick={() => run({ type: 'EndBattleUnitActivation', stackId: selected.id })}
                >
                  ⏭ {t.endActivation}
                </button>
              </div>
            </>
          ) : (
            <p className="note">{t.noSelection}</p>
          )}
        </section>

        <section className="panel battle-log" aria-labelledby="battle-log-title" data-panel="battle-log">
          <h2 id="battle-log-title" className="panel__title">{t.logTitle}</h2>
          <ol className="battle-log__list">
            {logLines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ol>
        </section>
      </aside>

      {view.outcome && <BattleResult view={view} onClose={() => run({ type: 'CloseBattle' })} />}
    </div>
  );
}

function BattleResult({ view, onClose }: { view: BattleView; onClose: () => void }) {
  const r = t.result;
  const outcome = view.outcome ?? 'defeat';
  const destroyed = view.endReason === 'destroyed';
  let text: string;
  if (outcome === 'victory') {
    if (destroyed) text = view.objectId ? r.victoryObject : r.victoryText;
    else text = view.objectId ? r.victoryDispersed : r.victoryRetreat;
  } else {
    text = destroyed ? r.defeatText : r.defeatRetreat;
  }
  if (view.endReason === 'roundLimit') text = `${r.roundLimit} ${text}`;
  const rows = (losses: BattleView['losses']['player']) => (
    <ul className="queue">
      {losses.map((loss, index) => (
        <li key={index} className="queue__item">
          <span>
            {unitName(loss.unitTypeId)} {loss.count}/{loss.initialCount}
          </span>
          <span className="queue__turns">
            {loss.count === 0 ? r.destroyed : `${r.lost} ${loss.initialCount - loss.count}`}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <Window
      name="battle-result"
      title={r[outcome]}
      onClose={onClose}
      size="small"
      footer={
        <button type="button" className="button button--primary" onClick={onClose}>
          {r.toMap}
        </button>
      }
    >
      <p data-outcome={outcome} data-reason={view.endReason ?? ''}>
        {text}
      </p>
      <h3 className="panel__subtitle">{r.yours}</h3>
      {rows(view.losses.player)}
      <h3 className="panel__subtitle">{r.theirs}</h3>
      {rows(view.losses.enemy)}
    </Window>
  );
}
