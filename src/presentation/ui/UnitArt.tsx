import { unitArtUrl } from '../assets';
import { unitIcon } from '../settlement/armyFormat';

interface UnitArtProps {
  unitTypeId: string;
  /** Власник армії: від нього залежить набір зображень (розбійники — свої). Без нього — військо гравця. */
  ownerId?: string;
  className: string;
  /** Дзеркально: ворог у битві дивиться ліворуч, на нападника. */
  mirrored?: boolean;
}

/** Фігура юніта на повний зріст; якщо зображення немає — значок. Підпис дає сусідній текст. */
export function UnitArt({ unitTypeId, ownerId, className, mirrored = false }: UnitArtProps) {
  const url = unitArtUrl(unitTypeId, ownerId);
  if (!url) {
    return (
      <span className={`${className} unit-art--icon`} aria-hidden="true">
        {unitIcon(unitTypeId)}
      </span>
    );
  }
  return (
    <img
      className={`${className}${mirrored ? ' unit-art--mirrored' : ''}`}
      src={url}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-unit-art={unitTypeId}
    />
  );
}
