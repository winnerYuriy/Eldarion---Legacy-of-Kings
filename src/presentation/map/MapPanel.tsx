import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { WorldView } from '../../application/queries/worldView';
import type { TurnReport } from '../../application/turn/endTurn';
import type { GridPosition } from '../../domain/shared/schema';
import { cellAt, computeLayout, renderWorld, type MapLayout } from '../canvas/worldRenderer';
import { loadMapSprites, type SpriteSheet } from '../canvas/sprites';
import { TurnReportPanel, type CompletedTask } from '../settlement/SidePanels';
import { costText } from '../settlement/format';

const t = strings.map;

interface MapPanelProps {
  view: WorldView;
  settlementId: string;
  lastReport: TurnReport | null;
  describeTask: (task: CompletedTask) => string;
  onMove: (target: GridPosition) => void;
}

/** Вкладка «Карта» (Етап 4): Canvas-карта, герой, інформація про клітину. */
export function MapPanel({ view, settlementId, lastReport, describeTask, onMove }: MapPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [sprites, setSprites] = useState<SpriteSheet>(new Map());
  const [hovered, setHovered] = useState<GridPosition | null>(null);

  const reachable = useMemo(() => new Map(view.reachable.map((c) => [`${c.x},${c.y}`, c.cost])), [view.reachable]);
  const reachableKeys = useMemo(() => new Set(reachable.keys()), [reachable]);
  const layout: MapLayout | null = size.width > 0 ? computeLayout(view, size.width, size.height) : null;

  useEffect(() => loadMapSprites(setSprites), []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !layout) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.floor(layout.width * ratio);
    canvas.height = Math.floor(layout.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    renderWorld(ctx, view, layout, sprites, { hovered, reachableKeys });
  }, [view, layout, sprites, hovered, reachableKeys]);

  const pointerCell = (event: MouseEvent<HTMLCanvasElement>): GridPosition | null => {
    if (!layout) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    return cellAt(layout, view, event.clientX - rect.left, event.clientY - rect.top);
  };

  return (
    <div className="map-layout">
      <div ref={containerRef} className="map-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="map-canvas"
          role="img"
          aria-label={t.canvasLabel}
          style={layout ? { width: layout.width, height: layout.height } : undefined}
          data-cell={layout?.cell}
          data-offset-x={layout?.offsetX}
          data-offset-y={layout?.offsetY}
          onMouseMove={(event) => {
            const cell = pointerCell(event);
            setHovered((prev) => (prev?.x === cell?.x && prev?.y === cell?.y ? prev : cell));
          }}
          onMouseLeave={() => setHovered(null)}
          onClick={(event) => {
            const cell = pointerCell(event);
            if (cell) onMove(cell);
          }}
        />
      </div>

      <aside className="side-panels map-side">
        <HeroCard view={view} />
        <CellInfo view={view} cell={hovered} reachableCost={hovered ? reachable.get(`${hovered.x},${hovered.y}`) : undefined} />
        <TurnReportPanel report={lastReport} settlementId={settlementId} describeTask={describeTask} />
      </aside>
    </div>
  );
}

function HeroCard({ view }: { view: WorldView }) {
  const hero = view.hero;
  if (!hero) return null;
  const army = view.armies.find((a) => a.id === hero.armyId);
  const percent = hero.movementAllowance > 0 ? (hero.movementRemaining / hero.movementAllowance) * 100 : 0;
  return (
    <section className="panel" aria-labelledby="hero-title" data-panel="hero">
      <h2 id="hero-title" className="panel__title">
        {t.heroTitle}
      </h2>
      <p className="hero-card__name">{hero.name}</p>
      <p className="note">
        {t.movement}: <span data-movement={hero.movementRemaining}>{hero.movementRemaining}/{hero.movementAllowance}</span>
      </p>
      <div className="movement-bar" aria-hidden="true">
        <div className="movement-bar__fill" style={{ width: `${percent}%` }} />
      </div>
      <h3 className="section-title">{t.army}</h3>
      <ul className="army-list">
        {army?.stacks?.map((stack) => (
          <li key={stack.unitTypeId}>
            {strings.units[stack.unitTypeId] ?? stack.unitTypeId}: {stack.count}{' '}
            <span className="note">
              ({t.morale} {stack.morale})
            </span>
          </li>
        ))}
      </ul>
      <h3 className="section-title">{t.skillsTitle}</h3>
      <ul className="skill-list">
        {hero.skills.map((skill) => (
          <li key={skill} title={t.skillHints[skill]}>
            {t.skills[skill]} <span className="note">— {t.skillHints[skill]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CellInfo({ view, cell, reachableCost }: { view: WorldView; cell: GridPosition | null; reachableCost: number | undefined }) {
  if (!cell) {
    return (
      <section className="panel" aria-labelledby="cell-title">
        <h2 id="cell-title" className="panel__title">{t.cellTitle}</h2>
        <p className="note">{t.cellHint}</p>
      </section>
    );
  }
  const tile = view.tiles[cell.y * view.width + cell.x];
  const object = view.objects.find((o) => o.position.x === cell.x && o.position.y === cell.y);
  const settlement = view.settlements.find((s) => s.position.x === cell.x && s.position.y === cell.y);
  const enemy = view.armies.find((a) => a.owner === 'enemy' && a.position.x === cell.x && a.position.y === cell.y);

  let action: string | null = null;
  if (enemy) action = t.battleRequired;
  else if (reachableCost !== undefined) action = `${t.clickToMove} (${reachableCost})`;
  else if (view.hero && !(view.hero.position.x === cell.x && view.hero.position.y === cell.y)) action = t.tooFar;

  return (
    <section className="panel" aria-labelledby="cell-title" data-panel="cell">
      <h2 id="cell-title" className="panel__title">
        {t.cellTitle} {cell.x}, {cell.y}
      </h2>
      {tile && (
        <p>
          {t.terrain[tile.terrain]}
          {tile.road && ` · ${t.road}`}
        </p>
      )}
      {settlement && <p className="cell-info__object">🏰 {settlement.name}</p>}
      {object && (
        <>
          <p className="cell-info__object">
            {t.objects[object.id] ?? object.id} · {t.owner[object.owner]}
          </p>
          {object.income && (
            <p className="note">
              {t.income}: {costText({ [object.income.resource]: object.income.amount })} {t.perTurn}
            </p>
          )}
          {object.guarded && (
            <p className="note">
              {t.guard}: {object.guardEstimate ? t.guardSizes[object.guardEstimate] : t.guardUnknown}
            </p>
          )}
        </>
      )}
      {action && <p className="cell-info__action">{action}</p>}
    </section>
  );
}
