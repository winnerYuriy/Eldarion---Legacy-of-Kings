import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { WorldView } from '../../application/queries/worldView';
import type { TerrainType } from '../../domain/world/world';
import type { Camera } from '../canvas/worldRenderer';

const COLORS: Record<TerrainType, string> = {
  plain: '#7ea24c',
  forest: '#3c6a38',
  hill: '#9a9a5c',
  swamp: '#6a6f45',
  mountain: '#9a907c',
  water: '#3d84ae',
  ford: '#6aa0b8',
  bridge: '#a8743f',
};

interface MinimapProps {
  view: WorldView;
  camera: Camera;
  T: number;
  /** Центрувати камеру на точці світу (у пікселях карти). */
  onJump: (worldX: number, worldY: number) => void;
}

/** Мінімапа (як у «Богатирях»): розвідана частина карти, об'єкти, герой і рамка видимої області. */
export function Minimap({ view, camera, T, onJump }: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const dragging = useRef(false);
  const scale = width > 0 ? width / view.width : 0;
  const height = Math.round(view.height * scale);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const measure = () => setWidth(Math.floor(canvas.getBoundingClientRect().width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || scale === 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    view.tiles.forEach((tile, i) => {
      const x = i % view.width;
      const y = Math.floor(i / view.width);
      ctx.fillStyle = tile.road && tile.terrain !== 'bridge' ? '#cfae72' : COLORS[tile.terrain];
      ctx.fillRect(x * scale, y * scale, scale + 0.5, scale + 0.5);
    });
    const mark = (x: number, y: number, color: string, size: number) => {
      ctx.fillStyle = color;
      ctx.fillRect((x + 0.5 - size / 2) * scale, (y + 0.5 - size / 2) * scale, size * scale, size * scale);
    };
    ctx.fillStyle = '#1b2330';
    for (let i = 0; i < view.width * view.height; i++) {
      if (view.explored[i] !== '1') ctx.fillRect((i % view.width) * scale, Math.floor(i / view.width) * scale, scale + 0.5, scale + 0.5);
    }
    for (const s of view.settlements) mark(s.position.x, s.position.y, s.owner === 'player' ? '#3c6fd8' : '#b8562e', 2.4);
    for (const o of view.objects) mark(o.position.x, o.position.y, o.owner === 'player' ? '#3c6fd8' : o.owner === 'enemy' ? '#b8562e' : '#f4efe0', 1.6);
    if (view.hero) {
      ctx.fillStyle = '#e0ad4f';
      ctx.strokeStyle = '#2b2219';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc((view.hero.position.x + 0.5) * scale, (view.hero.position.y + 0.5) * scale, Math.max(2.5, scale * 0.9), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,248,220,.9)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect((camera.x / T) * scale, (camera.y / T) * scale, (camera.viewW / T) * scale, (camera.viewH / T) * scale);
  }, [view, camera, T, width, height, scale]);

  const jump = (event: PointerEvent<HTMLCanvasElement>) => {
    if (scale === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    onJump(((event.clientX - rect.left) / scale) * T, ((event.clientY - rect.top) / scale) * T);
  };

  return (
    <canvas
      ref={canvasRef}
      className="minimap"
      aria-label={strings.map.minimap}
      style={height > 0 ? { height } : undefined}
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current) jump(event);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
    />
  );
}
