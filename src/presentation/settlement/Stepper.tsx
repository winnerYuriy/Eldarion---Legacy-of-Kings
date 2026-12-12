import { strings } from '../../config/content/strings.uk';

const t = strings.army;

interface StepperProps {
  value: number;
  min: number;
  max: number;
  label: string;
  onChange: (value: number) => void;
}

/** Вибір кількості кнопками −, + і «макс.» та полем вводу в межах [min, max]. */
export function Stepper({ value, min, max, label, onChange }: StepperProps) {
  const disabled = max < min;
  const clamp = (n: number) => Math.min(Math.max(Number.isFinite(n) ? Math.round(n) : min, min), Math.max(max, min));
  return (
    <span className="stepper">
      <button
        type="button"
        className="slot__worker-button"
        aria-label={`${t.less}: ${label}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - 1))}
      >
        −
      </button>
      <input
        type="number"
        className="stepper__input"
        aria-label={`${t.count}: ${label}`}
        min={min}
        max={Math.max(max, min)}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(clamp(Number(event.target.value)))}
      />
      <button
        type="button"
        className="slot__worker-button"
        aria-label={`${t.more}: ${label}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
      >
        +
      </button>
      <button
        type="button"
        className="stepper__max"
        aria-label={`${t.max}: ${label}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(max)}
      >
        {t.maxShort}
      </button>
    </span>
  );
}
