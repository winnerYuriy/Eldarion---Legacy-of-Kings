import type { ReactElement } from 'react';
import type { ResourceType } from '../../domain/economy/resources';

export type ResourceIconKind = ResourceType | 'population';

/** Темно-коричневий контур, як у дерев'яній панелі ресурсів (ART_PROMPTS §6.6). */
const OUTLINE = '#3a2210';
const STROKE = { stroke: OUTLINE, strokeWidth: 1.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

function LogEnd({ cx, cy }: { cx: number; cy: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={6.6} fill="#8a5426" {...STROKE} />
      <circle cx={cx} cy={cy} r={4.6} fill="#f0cf8f" />
      <circle cx={cx} cy={cy} r={2.7} fill="none" stroke="#c4904d" strokeWidth={1} />
      <circle cx={cx} cy={cy} r={0.9} fill="#a8713a" />
    </g>
  );
}

function Grain({ x, y, rotate }: { x: number; y: number; rotate: number }) {
  return <ellipse cx={x} cy={y} rx={2.1} ry={3.4} transform={`rotate(${rotate} ${x} ${y})`} fill="#f3c23e" {...STROKE} strokeWidth={1.2} />;
}

function Coin({ y }: { y: number }) {
  return (
    <g>
      <ellipse cx={16} cy={y + 2} rx={10} ry={4} fill="#c98f22" {...STROKE} />
      <ellipse cx={16} cy={y} rx={10} ry={4} fill="#ffd94a" {...STROKE} />
      <ellipse cx={16} cy={y} rx={6} ry={2.2} fill="none" stroke="#e0a92a" strokeWidth={1} />
    </g>
  );
}

const ICONS: Record<ResourceIconKind, () => ReactElement> = {
  gold: () => (
    <>
      <Coin y={23} />
      <Coin y={18} />
      <Coin y={13} />
      <Coin y={8} />
      <path d="M10 7.2 q3 -1.6 6 -1.4" fill="none" stroke="#fff6c8" strokeWidth={1.3} strokeLinecap="round" />
    </>
  ),
  wood: () => (
    <>
      <LogEnd cx={9.5} cy={22} />
      <LogEnd cx={22.5} cy={22} />
      <LogEnd cx={16} cy={11} />
    </>
  ),
  stone: () => (
    <>
      <path d="M4.5 23 L7.5 12 L15 6.5 L24.5 8.5 L28 17.5 L25 25.5 L11 27.5 Z" fill="#8f979e" {...STROKE} />
      <path d="M7.5 12 L15 6.5 L24.5 8.5 L19 14 L10 15.5 Z" fill="#cfd5da" />
      <path d="M19 14 L24.5 8.5 L28 17.5 L22 19 Z" fill="#aab2b8" />
      <path d="M14 19 l3 2.5 l-1 3" fill="none" stroke="#5d656b" strokeWidth={1.1} strokeLinecap="round" />
      <path d="M4.5 23 L7.5 12 L15 6.5 L24.5 8.5 L28 17.5 L25 25.5 L11 27.5 Z" fill="none" {...STROKE} />
    </>
  ),
  iron: () => (
    <>
      <path d="M3.5 21 L9 13 L26 13 L28.5 21 Z" fill="#e4eaef" {...STROKE} />
      <path d="M3.5 21 L28.5 21 L28.5 25 L3.5 25 Z" fill="#8e9aa4" {...STROKE} />
      <path d="M9 15.5 L22 15.5" stroke="#ffffff" strokeWidth={1.4} strokeLinecap="round" />
    </>
  ),
  food: () => (
    <>
      <path d="M16 29 C15.5 22 14 15 9 6" fill="none" stroke="#b8862a" strokeWidth={1.6} strokeLinecap="round" />
      <path d="M16 29 C16.5 22 18 15 23 6" fill="none" stroke="#b8862a" strokeWidth={1.6} strokeLinecap="round" />
      <path d="M16 29 L16 4" fill="none" stroke="#b8862a" strokeWidth={1.6} strokeLinecap="round" />
      <Grain x={16} y={5} rotate={0} />
      <Grain x={13.6} y={9.5} rotate={-28} />
      <Grain x={18.4} y={9.5} rotate={28} />
      <Grain x={13.6} y={14.5} rotate={-28} />
      <Grain x={18.4} y={14.5} rotate={28} />
      <Grain x={8.5} y={8} rotate={-40} />
      <Grain x={23.5} y={8} rotate={40} />
      <Grain x={9.5} y={13.5} rotate={-55} />
      <Grain x={22.5} y={13.5} rotate={55} />
      <rect x={12} y={19} width={8} height={3.2} rx={1.2} fill="#d9a441" {...STROKE} strokeWidth={1.2} />
    </>
  ),
  population: () => (
    <>
      <path d="M2.5 29 C3 22 6.5 19.5 11 19.5 C15.5 19.5 18.5 22 19 29 Z" fill="#4f7fbf" {...STROKE} />
      <circle cx={11} cy={13} r={5} fill="#f2c48a" {...STROKE} />
      <path d="M6 12 C6.5 6.5 15.5 6.5 16 12 C14 9.5 8 9.5 6 12 Z" fill="#2f5a94" {...STROKE} strokeWidth={1.2} />
      <path d="M13 29 C13.5 22.5 17 20 21.5 20 C26 20 29 22.5 29.5 29 Z" fill="#5f9a3c" {...STROKE} />
      <circle cx={21.5} cy={14} r={4.6} fill="#f6cf9c" {...STROKE} />
      <path d="M16.6 14 C16.5 8 26.5 8 26.4 14 C25 11 18 11 16.6 14 Z" fill="#7cb24a" {...STROKE} strokeWidth={1.2} />
    </>
  ),
};

/**
 * Іконка ресурсу для дерев'яної панелі: товстий контур, яскраві кольори.
 * Тимчасова, доки немає намальованих зображень (ART_PROMPTS §6.6).
 */
export function ResourceIcon({ kind }: { kind: ResourceIconKind }) {
  const Icon = ICONS[kind];
  return (
    <svg className="resource__icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <Icon />
    </svg>
  );
}
