import { unitArt } from '../assets';
import { unitIcon } from '../settlement/armyFormat';

interface UnitArtProps {
  unitTypeId: string;
  /** Власник армії: від нього залежить набір зображень (розбійники — свої). Без нього — військо гравця. */
  ownerId?: string;
  className: string;
  /** Дзеркально: ворог у битві дивиться ліворуч, на нападника. */
  mirrored?: boolean;
}

/** Фігура юніта на повний зріст; якщо зображення немає — значок, а покращений воїн без власного — базовий із зіркою. Підпис дає сусідній текст. */
export function UnitArt({ unitTypeId, ownerId, className, mirrored = false }: UnitArtProps) {
  const art = unitArt(unitTypeId, ownerId);
  if (!art) {
    return (
      <span className={`${className} unit-art--icon`} aria-hidden="true">
        {unitIcon(unitTypeId)}
      </span>
    );
  }
  if (art.starred) {
    return (
      <span className={`${className} unit-art--starred${mirrored ? ' unit-art--mirrored' : ''}`} aria-hidden="true">
        <img src={art.url} alt="" draggable={false} data-unit-art={unitTypeId} />
        <span className="unit-art__star">★</span>
      </span>
    );
  }
  return (
    <img
      className={`${className}${mirrored ? ' unit-art--mirrored' : ''}`}
      src={art.url}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-unit-art={unitTypeId}
    />
  );
}
