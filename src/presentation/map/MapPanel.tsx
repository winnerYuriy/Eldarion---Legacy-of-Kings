import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { WorldView } from '../../application/queries/worldView';
import type { TurnReport } from '../../application/turn/endTurn';
import type { GridPosition } from '../../domain/shared/schema';
import { loadMapSprites, type SpriteSheet } from '../canvas/sprites';
import { paintTerrain } from '../canvas/terrainPainter';
import {
  cameraCenteredOn,
  cameraFollowing,
  cellAtScreen,
  clampCamera,
  renderFrame,
  tileSizeFor,
  type Camera,
} from '../canvas/worldRenderer';
import { costText } from '../settlement/format';
import { TurnReportPanel, type CompletedTask } from '../settlement/SidePanels';
import { Minimap } from './Minimap';

const t = strings.map;
const DRAG_THRESHOLD = 7;
const KEY_PAN_TILES = 2;

interface MapPanelProps {
  view: WorldView;
  settlementId: string;
  lastReport: TurnReport | null;
  describeTask: (task: CompletedTask) => string;
  onMove: (target: GridPosition) => void;
}

/**
 * Вкладка «Карта»: мальована карта 48 × 36 у стилі «Богатирів» з камерою
 * (перетягування, колесо, стрілки, «До героя»), мінімапою й показом шляху.
 */
export function MapPanel({ view, settlementId, lastReport, describeTask, onMove }: MapPanelProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [T] = useState(() => tileSizeFor(window.innerWidth));
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, viewW: 0, viewH: 0 });
  const [sprites, setSprites] = useState<SpriteSheet | null>(null);
  const [terrain, setTerrain] = useState<{ canvas: HTMLCanvasElement; pixelRatio: number } | null>(null);
  const [hovered, setHovered] = useState<GridPosition | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; camX: number; camY: number; moved: boolean } | null>(null);
  // Гравець сам зсунув огляд — тоді зміна розміру вікна вже не повертає камеру на героя.
  const userPanned = useRef(false);

  const worldW = view.width * T;
  const worldH = view.height * T;
  const heroCell = view.hero?.position ?? null;

  const reachable = useMemo(() => new Map(view.reachable.map((c) => [`${c.x},${c.y}`, c.cost])), [view.reachable]);
  const previous = useMemo(() => new Map(view.reachable.map((c) => [`${c.x},${c.y}`, c.from])), [view.reachable]);
  const path = useMemo(() => {
    if (!hovered || !reachable.has(`${hovered.x},${hovered.y}`)) return [];
    const steps: GridPosition[] = [];
    let cell: GridPosition | null = hovered;
    while (cell && reachable.has(`${cell.x},${cell.y}`) && steps.length < 200) {
      steps.unshift(cell);
      cell = previous.get(`${cell.x},${cell.y}`) ?? null;
    }
    return steps;
  }, [hovered, reachable, previous]);

  // Ключ нерухомої частини карти: клітини та позиції об'єктів.
  const occupiedKey = useMemo(
    () => [...view.objects.map((o) => o.position), ...view.settlements.map((s) => s.position)].map((p) => `${p.x},${p.y}`).join(';'),
    [view.objects, view.settlements],
  );

  useEffect(() => {
    let alive = true;
    void loadMapSprites().then((sheet) => {
      if (alive) setSprites(sheet);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Земля малюється один раз (≈0.5 с) після завантаження спрайтів — асинхронно, щоб не блокувати UI.
  useEffect(() => {
    if (!sprites) return;
    const handle = window.setTimeout(() => {
      setTerrain(
        paintTerrain(
          { width: view.width, height: view.height, tiles: view.tiles, occupied: new Set(occupiedKey.split(';')) },
          T,
          sprites,
        ),
      );
    }, 30);
    return () => window.clearTimeout(handle);
  }, [sprites, view.tiles, view.width, view.height, occupiedKey, T]);

  // Розмір видимої області: одразу при монтуванні й при зміні розміру вікна.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      setCamera((cam) => clampCamera({ ...cam, viewW: Math.floor(rect.width), viewH: Math.floor(rect.height) }, worldW, worldH));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [worldW, worldH]);

  // Перший показ і зміна розміру області — центр на героя, доки гравець сам не зсунув огляд.
  useEffect(() => {
    if (!heroCell || camera.viewW === 0 || userPanned.current) return;
    setCamera((cam) => cameraCenteredOn(cam, heroCell, T, worldW, worldH));
  }, [camera.viewW, camera.viewH, T, worldW, worldH]); // eslint-disable-line react-hooks/exhaustive-deps

  // Герой пішов — камера стежить, щоб він не виходив за край (оновлення під час рендеру, без ефекту).
  const heroKey = heroCell ? `${heroCell.x},${heroCell.y}` : '';
  const [followedHero, setFollowedHero] = useState(heroKey);
  if (heroKey !== followedHero) {
    setFollowedHero(heroKey);
    if (heroCell && camera.viewW > 0) setCamera(cameraFollowing(camera, heroCell, T, worldW, worldH));
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || camera.viewW === 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(camera.viewW * ratio);
    const ph = Math.round(camera.viewH * ratio);
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    renderFrame(ctx, { view, T, camera, terrain, sprites: sprites ?? new Map(), hovered, reachable, path, pixelRatio: ratio });
  }, [view, T, camera, terrain, sprites, hovered, reachable, path]);

  const pan = (dx: number, dy: number) => {
    userPanned.current = true;
    setCamera((cam) => clampCamera({ ...cam, x: cam.x + dx, y: cam.y + dy }, worldW, worldH));
  };
  const centerOnHero = () => {
    if (!heroCell) return;
    userPanned.current = false;
    setCamera((cam) => cameraCenteredOn(cam, heroCell, T, worldW, worldH));
  };
  const screenCell = (event: PointerEvent<HTMLCanvasElement>): GridPosition | null => {
    const rect = event.currentTarget.getBoundingClientRect();
    return cellAtScreen(camera, T, view, event.clientX - rect.left, event.clientY - rect.top);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const step = T * KEY_PAN_TILES;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      pan(move[0], move[1]);
    } else if (event.key === 'h' || event.key === 'H' || event.key === 'р' || event.key === 'Р') {
      event.preventDefault();
      centerOnHero();
    }
  };

  return (
    <div className="map-layout">
      <div ref={wrapRef} className="map-canvas-wrap">
        <canvas
          ref={canvasRef}
          className="map-canvas"
          role="img"
          tabIndex={0}
          aria-label={t.canvasLabel}
          style={{ width: camera.viewW, height: camera.viewH }}
          data-tile={T}
          data-cam-x={Math.round(camera.x)}
          data-cam-y={Math.round(camera.y)}
          data-ready={terrain ? 'true' : 'false'}
          onKeyDown={onKeyDown}
          onPointerDown={(event) => {
            drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, camX: camera.x, camY: camera.y, moved: false };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const d = drag.current;
            if (d && d.id === event.pointerId) {
              const dx = event.clientX - d.x;
              const dy = event.clientY - d.y;
              if (!d.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) d.moved = true;
              if (d.moved) {
                userPanned.current = true;
                setCamera((cam) => clampCamera({ ...cam, x: d.camX - dx, y: d.camY - dy }, worldW, worldH));
                return;
              }
            }
            if (event.pointerType !== 'touch') {
              const cell = screenCell(event);
              setHovered((prev) => (prev?.x === cell?.x && prev?.y === cell?.y ? prev : cell));
            }
          }}
          onPointerUp={(event) => {
            const d = drag.current;
            drag.current = null;
            if (!d || d.id !== event.pointerId || d.moved) return;
            const cell = screenCell(event);
            if (cell) onMove(cell);
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onPointerLeave={() => {
            if (!drag.current) setHovered(null);
          }}
          onWheel={(event) => {
            if (event.shiftKey && !event.deltaX) pan(event.deltaY, 0);
            else pan(event.deltaX, event.deltaY);
          }}
        />
        {!terrain && <p className="map-loading">{t.loading}</p>}
        <div className="map-toolbar">
          <button type="button" className="button button--small" onClick={centerOnHero} title={t.toHeroHint}>
            🎯 {t.toHero}
          </button>
        </div>
      </div>

      <aside className="side-panels map-side">
        <section className="panel" aria-labelledby="minimap-title">
          <h2 id="minimap-title" className="panel__title">
            {t.minimapTitle}
          </h2>
          <Minimap
            view={view}
            camera={camera}
            T={T}
            onJump={(wx, wy) => {
              userPanned.current = true;
              setCamera((cam) => clampCamera({ ...cam, x: wx - cam.viewW / 2, y: wy - cam.viewH / 2 }, worldW, worldH));
            }}
          />
          <p className="note">{t.controlsHint}</p>
        </section>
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
