import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { RoutePlanView, WorldView } from '../../application/queries/worldView';
import type { TurnReport } from '../../application/turn/endTurn';
import type { GridPosition } from '../../domain/shared/schema';
import { playSound } from '../audio/audioEngine';
import { castleAtPoint, castlesOf } from '../canvas/castles';
import { loadMapSprites, spriteOpaqueAt, type SpriteSheet } from '../canvas/sprites';
import { createFogPainter, type FogPainter } from '../canvas/fog';
import { paintTerrain } from '../canvas/terrainPainter';
import {
  cameraCenteredOn,
  cameraFollowing,
  cellAtScreen,
  clampCamera,
  renderFrame,
  tileSizeFor,
  type Camera,
  type FrameInput,
  type HeroDraw,
  type RouteDraw,
} from '../canvas/worldRenderer';
import { upgradeText } from '../campaign/difficultyFormat';
import { costText } from '../settlement/format';
import { TurnReportPanel } from '../settlement/SidePanels';
import { Minimap } from './Minimap';
import { UnitArt } from '../ui/UnitArt';

const t = strings.map;
const DRAG_THRESHOLD = 7;
const KEY_PAN_TILES = 2;
/** Тривалість одного кроку вершника, мс (як у «Богатирях»). */
const STEP_MS = 150;

const same = (a: GridPosition | null | undefined, b: GridPosition | null | undefined) => !!a && !!b && a.x === b.x && a.y === b.y;
const explored = (view: WorldView, cell: GridPosition) => view.explored[cell.y * view.width + cell.x] === '1';

/** «2 ходи», «5 ходів». */
function turnsText(n: number): string {
  const [one, few, many] = t.turnForms;
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word = mod10 === 1 && mod100 !== 11 ? one : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many;
  return `${n} ${word}`;
}

function routeSummary(route: RoutePlanView): string {
  return route.turns > 1 ? `${route.totalCost} · ${turnsText(route.turns)}` : String(route.totalCost);
}

interface Walk {
  readonly points: readonly GridPosition[];
  readonly start: number;
  done: boolean;
  /** Клітина маршруту, крок у яку вже прозвучав. */
  heard: number;
  readonly finish: () => void;
}

interface MapPanelProps {
  view: WorldView;
  settlementId: string;
  lastReport: TurnReport | null;
  /** Маршрут героя до клітини (на будь-яку відстань); null — туди не пройти. */
  planRoute: (target: GridPosition) => RoutePlanView | null;
  /** Ціль прокладеного маршруту (зберігається між вкладками й ходами). */
  routeTarget: GridPosition | null;
  onRouteTargetChange: (target: GridPosition | null) => void;
  /** Місце огляду, з якого гравець пішов із карти; null — огляд на героєві. */
  savedCamera: { readonly x: number; readonly y: number } | null;
  /** Карту закривають: місце огляду, якщо гравець сам його зсунув. */
  onLeave: (camera: { readonly x: number; readonly y: number } | null) => void;
  walking: boolean;
  onWalkingChange: (walking: boolean) => void;
  /** Команда руху на клітину, досяжну цього ходу; false — домен відмовив. */
  onMove: (target: GridPosition) => boolean;
  onNotice: (message: string) => void;
  /** Другий клік по своєму замку — перехід до вкладки «Поселення». */
  onEnterSettlement: (settlementId: string) => void;
  /** Панель цілей місії — першою в бічній колонці (Етап 7). */
  objectives?: ReactNode;
}

/**
 * Вкладка «Карта»: мальована карта 48 × 36 у стилі «Богатирів» з камерою
 * (перетягування, колесо, стрілки, «До героя») і мінімапою. Рух героя — як у «Богатирях»:
 * перший клік прокладає маршрут (зелене — цей хід, червоне — наступні), другий — герой рушає
 * й іде клітина за клітиною, скільки вистачить руху; решта маршруту чекає наступного ходу.
 */
export function MapPanel({
  view,
  settlementId,
  lastReport,
  planRoute,
  routeTarget,
  onRouteTargetChange,
  savedCamera,
  onLeave,
  walking,
  onWalkingChange,
  onMove,
  onNotice,
  onEnterSettlement,
  objectives,
}: MapPanelProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [T] = useState(() => tileSizeFor(window.innerWidth));
  const [camera, setCamera] = useState<Camera>({ x: savedCamera?.x ?? 0, y: savedCamera?.y ?? 0, viewW: 0, viewH: 0 });
  const [sprites, setSprites] = useState<SpriteSheet | null>(null);
  const [terrain, setTerrain] = useState<{ canvas: HTMLCanvasElement; pixelRatio: number } | null>(null);
  const [fog, setFog] = useState<FogPainter | null>(null);
  const [hovered, setHovered] = useState<GridPosition | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Героя вибрано кліком по ньому: наступний клік по своєму замку одразу веде його туди.
  const [heroSelected, setHeroSelected] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; camX: number; camY: number; moved: boolean } | null>(null);
  // Гравець сам зсунув огляд — тоді зміна розміру вікна вже не повертає камеру на героя.
  const userPanned = useRef(savedCamera !== null);
  const walk = useRef<Walk | null>(null);
  const face = useRef<1 | -1>(1);
  const frame = useRef<Omit<FrameInput, 'hero' | 'time' | 'still'> | null>(null);
  const [still] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  const worldW = view.width * T;
  const worldH = view.height * T;
  const heroCell = view.hero?.position ?? null;
  const selected = view.settlements.find((s) => s.id === selectedId && s.owner === 'player') ?? null;

  const reachable = useMemo(() => new Map(view.reachable.map((c) => [`${c.x},${c.y}`, c.cost])), [view.reachable]);
  const route = useMemo(() => (routeTarget ? planRoute(routeTarget) : null), [routeTarget, planRoute]);
  const hoverRoute = useMemo(() => (hovered ? planRoute(hovered) : null), [hovered, planRoute]);
  const routeDraw = useMemo<RouteDraw | null>(
    () =>
      route && heroCell
        ? {
            points: [heroCell, ...route.steps],
            turns: route.steps.map((step) => step.turn),
            attackTarget: route.attack ? route.target : null,
          }
        : null,
    [route, heroCell],
  );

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
      setFog(createFogPainter(view.width, view.height, T));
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
    fog?.update(view.explored);
    frame.current = {
      view, T, camera, terrain, fog, sprites: sprites ?? new Map(), hovered, selected: selected?.position ?? null, heroSelected, reachable, route: routeDraw, pixelRatio: ratio,
    };
  }, [view, T, camera, terrain, fog, sprites, hovered, selected, heroSelected, reachable, routeDraw]);

  // Цикл кадрів: прапор має, кільце пульсує, вершник іде маршрутом, камера стежить за ним.
  useEffect(() => {
    let handle = 0;
    const heroAt = (input: NonNullable<typeof frame.current>, time: number): HeroDraw | null => {
      const hero = input.view.hero;
      if (!hero) return null;
      const w = walk.current;
      if (!w) return { armyId: hero.armyId, x: hero.position.x, y: hero.position.y, face: face.current, moving: false };
      const steps = w.points.length - 1;
      const progress = Math.max(0, Math.min(steps, (time - w.start) / STEP_MS));
      if (!w.done && progress >= steps) {
        w.done = true;
        w.finish();
      }
      if (w.done && same(hero.position, w.points[steps])) walk.current = null;
      const i = Math.min(steps - 1, Math.floor(progress));
      if (!w.done && i > w.heard) {
        w.heard = i;
        playSound('hoof');
      }
      const a = w.points[i] ?? hero.position;
      const b = w.points[i + 1] ?? a;
      const k = w.done ? 1 : progress - i;
      if (b.x !== a.x) face.current = b.x > a.x ? 1 : -1;
      return { armyId: hero.armyId, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, face: face.current, moving: !w.done };
    };
    const tick = (time: number) => {
      handle = requestAnimationFrame(tick);
      const input = frame.current;
      const ctx = canvasRef.current?.getContext('2d');
      if (!input || !ctx || input.camera.viewW === 0) return;
      const hero = heroAt(input, time);
      if (hero?.moving) {
        const followed = cameraFollowing(input.camera, hero, input.T, input.view.width * input.T, input.view.height * input.T);
        if (Math.abs(followed.x - input.camera.x) > 0.5 || Math.abs(followed.y - input.camera.y) > 0.5) setCamera(followed);
      }
      renderFrame(ctx, { ...input, hero, time, still });
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [still]);

  // Екран карти закривають (вкладка чи меню) — запам'ятовуємо місце огляду.
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  useEffect(
    () => () => {
      const last = frame.current?.camera;
      if (last) leave.current(userPanned.current ? { x: last.x, y: last.y } : null);
    },
    [],
  );

  // Вкладку закрили посеред руху — завершуємо хід одразу, щоб не лишити гру «в дорозі».
  useEffect(
    () => () => {
      const w = walk.current;
      if (w && !w.done) {
        w.done = true;
        w.finish();
      }
      walk.current = null;
    },
    [],
  );

  /** Другий клік: герой іде частиною маршруту на цей хід, решта чекає наступного. */
  const startWalk = (plan: RoutePlanView) => {
    const hero = view.hero;
    if (!hero || walking) return;
    if (plan.steps.length === 0) {
      onRouteTargetChange(null);
      if (plan.attack) onMove(plan.target);
      return;
    }
    const today = plan.steps.filter((step) => step.turn === 1).map(({ x, y }) => ({ x, y }));
    const last = today[today.length - 1];
    if (!last) {
      onNotice(t.noMovementLeft);
      return;
    }
    const finish = () => {
      const moved = onMove(last);
      onWalkingChange(false);
      if (!moved) {
        walk.current = null;
        return;
      }
      if (today.length === plan.steps.length) {
        onRouteTargetChange(null);
        if (plan.attack) onMove(plan.target);
      } else {
        onNotice(t.tired);
      }
    };
    if (still) {
      finish();
      return;
    }
    walk.current = { points: [hero.position, ...today], start: performance.now(), done: false, heard: -1, finish };
    onWalkingChange(true);
    // Запасний таймер: якщо вкладка браузера у фоні й кадри не йдуть.
    window.setTimeout(() => {
      const w = walk.current;
      if (w && !w.done) {
        w.done = true;
        w.finish();
      }
    }, today.length * STEP_MS + 600);
  };

  /**
   * Клік по герою вибирає його; тоді клік по своєму замку одразу веде героя в замок.
   * Свій замок без вибраного героя: перший клік вибирає замок (і показує дорогу героя, якщо той
   * не в замку), другий — заходить у замок. Інші клітини: перший клік прокладає маршрут, другий — рушає.
   */
  const clickCell = (cell: GridPosition) => {
    const hero = view.hero;
    if (walking) return;
    const castle = view.settlements.find((s) => s.owner === 'player' && same(s.position, cell));
    if (castle && heroSelected && hero && !same(cell, hero.position)) {
      setHeroSelected(false);
      setSelectedId(null);
      const plan = planRoute(cell);
      if (!plan) {
        onRouteTargetChange(null);
        onNotice(t.noRoute);
        return;
      }
      onRouteTargetChange(cell);
      startWalk(plan);
      return;
    }
    setHeroSelected(false);
    if (castle) {
      if (castle.id === selectedId) {
        setSelectedId(null);
        onEnterSettlement(castle.id);
        return;
      }
      setSelectedId(castle.id);
      onRouteTargetChange(hero && !same(cell, hero.position) && planRoute(cell) ? cell : null);
      return;
    }
    setSelectedId(null);
    if (!hero) return;
    if (same(cell, hero.position)) {
      onRouteTargetChange(null);
      setHeroSelected(!heroSelected);
      return;
    }
    if (same(cell, routeTarget) && route) {
      startWalk(route);
      return;
    }
    const plan = planRoute(cell);
    if (!plan) {
      onRouteTargetChange(null);
      onNotice(explored(view, cell) ? t.noRoute : t.unexplored);
      return;
    }
    // Ворог поруч: перший клік позначає ціль, другий — атака (як і маршрут).
    onRouteTargetChange(cell);
  };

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
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const cell = cellAtScreen(camera, T, view, sx, sy);
    if (!cell || !explored(view, cell)) return cell;
    // Великий замок накриває сусідні клітини: картинка веде до нього, але загони й об'єкти — самі по собі.
    if ([...view.armies, ...view.objects, ...view.settlements].some((item) => same(item.position, cell))) return cell;
    const image = (id: Parameters<SpriteSheet['get']>[0]) => sprites?.get(id)?.[0] ?? null;
    const castle = castleAtPoint(castlesOf(view), { x: sx + camera.x, y: sy + camera.y }, T, image, (id, u, v) => {
      const found = image(id);
      return found !== null && spriteOpaqueAt(found, u, v);
    });
    return castle?.position ?? cell;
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
    } else if (event.key === 'Enter' && route) {
      event.preventDefault();
      startWalk(route);
    } else if (event.key === 'Escape' && (routeTarget || selectedId || heroSelected)) {
      event.preventDefault();
      onRouteTargetChange(null);
      setSelectedId(null);
      setHeroSelected(false);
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
          data-walking={walking ? 'true' : 'false'}
          data-hero={heroCell ? `${heroCell.x},${heroCell.y}` : ''}
          data-route={routeTarget ? `${routeTarget.x},${routeTarget.y}` : ''}
          data-selected={selected?.id ?? ''}
          data-hero-selected={heroSelected ? 'true' : 'false'}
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
            if (cell) clickCell(cell);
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
        {objectives}
        {selected && (
          <section className="panel" aria-labelledby="castle-title" data-panel="castle">
            <h2 id="castle-title" className="panel__title">
              {t.castleTitle}
            </h2>
            <p className="hero-card__name">🏰 {selected.name}</p>
            <p className="note">{heroCell && same(heroCell, selected.position) ? t.heroInCastle : null} {t.castleHint}</p>
            <div className="castle-actions">
              <button
                type="button"
                className="button button--small button--primary"
                onClick={() => {
                  setSelectedId(null);
                  onEnterSettlement(selected.id);
                }}
              >
                {t.enterCastle}
              </button>
              {route && same(routeTarget, selected.position) && (
                <button type="button" className="button button--small" disabled={walking} onClick={() => startWalk(route)}>
                  {t.leadHero}
                </button>
              )}
            </div>
          </section>
        )}
        <HeroCard view={view} selected={heroSelected} />
        <CellInfo view={view} cell={hovered} route={hoverRoute} planned={same(hovered, routeTarget) && route !== null} />
        <TurnReportPanel report={lastReport} settlementId={settlementId} />
      </aside>
    </div>
  );
}

function HeroCard({ view, selected }: { view: WorldView; selected: boolean }) {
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
      {selected && (
        <p className="note hero-card__selected" data-hero-hint>
          {t.heroSelectedHint}
        </p>
      )}
      <h3 className="section-title">{t.army}</h3>
      <ul className="army-list">
        {army?.stacks?.map((stack, index) => (
          <li key={`${stack.unitTypeId}-${index}`} className="army-list__item">
            <UnitArt className="unit-avatar" unitTypeId={stack.unitTypeId} />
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

function CellInfo({ view, cell, route, planned }: { view: WorldView; cell: GridPosition | null; route: RoutePlanView | null; planned: boolean }) {
  if (!cell) {
    return (
      <section className="panel" aria-labelledby="cell-title">
        <h2 id="cell-title" className="panel__title">{t.cellTitle}</h2>
        <p className="note">{t.cellHint}</p>
      </section>
    );
  }
  if (!explored(view, cell)) {
    return (
      <section className="panel" aria-labelledby="cell-title" data-panel="cell">
        <h2 id="cell-title" className="panel__title">
          {t.cellTitle} {cell.x}, {cell.y}
        </h2>
        <p className="note">{t.unexplored}</p>
      </section>
    );
  }
  const tile = view.tiles[cell.y * view.width + cell.x];
  const object = view.objects.find((o) => o.position.x === cell.x && o.position.y === cell.y);
  const settlement = view.settlements.find((s) => s.position.x === cell.x && s.position.y === cell.y);
  const enemy = view.armies.find((a) => a.owner === 'enemy' && a.position.x === cell.x && a.position.y === cell.y);

  let action: string | null;
  if (!view.hero || same(view.hero.position, cell)) action = null;
  else if (planned) action = enemy && route?.steps.length === 0 ? t.attackHere : t.clickToGo;
  else if (enemy) action = route ? `${t.battleRequired} · ${t.clickToPlan} (${routeSummary(route)})` : t.battleRequired;
  else if (route) action = `${t.clickToPlan} (${routeSummary(route)})`;
  else action = t.noRoute;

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
          {object.guarded && enemy?.stacks && (
            <p className="note" data-guard-intel={object.id}>
              {t.guardIntel}: {enemy.stacks.map((s) => `${strings.units[s.unitTypeId] ?? s.unitTypeId} ${s.count}`).join(', ')}
            </p>
          )}
        </>
      )}
      {enemy && !object && !settlement && (
        <p className="cell-info__object" data-enemy-army={enemy.id}>
          ⚔ {t.enemyArmy}: {enemy.sizeEstimate ? t.guardSizes[enemy.sizeEstimate] : t.guardUnknown}
        </p>
      )}
      {enemy?.hardening && (
        <p className="note" data-hardened>
          {strings.difficulty.hardenedArmy}: {upgradeText(enemy.hardening)}
        </p>
      )}
      {action && <p className="cell-info__action">{action}</p>}
    </section>
  );
}
