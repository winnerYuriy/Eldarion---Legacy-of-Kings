import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { strings } from '../../config/content/strings.uk';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface WindowProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'medium' | 'large' | 'small';
  /** Ідентифікатор для тестів і стилів. */
  name: string;
  /** false — вікно закривається лише кнопками всередині (вибір у події, фінал місії). */
  closable?: boolean;
  /**
   * Куди ставити фокус на початку: на першу кнопку чи на саме вікно. «dialog» — коли вікно
   * відкривають клавішею Enter, а перша кнопка щось витрачає: повторний Enter її не натисне.
   */
  initialFocus?: 'first' | 'dialog';
}

/**
 * Модальне вікно гри: закривається клавішею Esc, кнопкою ✕ або кліком поза вікном;
 * тримає фокус усередині й повертає його туди, звідки вікно відкрили.
 */
export function Window({ title, onClose, children, footer, size = 'medium', name, closable = true, initialFocus = 'first' }: WindowProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const first = dialog?.querySelector<HTMLElement>(`.window__body ${FOCUSABLE}, .window__footer ${FOCUSABLE}`);
    (initialFocus === 'dialog' ? dialog : (first ?? dialog))?.focus();
    return () => previouslyFocused?.focus();
    // Лише під час відкриття вікна.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Кнопка, на якій був фокус, могла стати вимкненою після дії (наприклад, «Покращити»):
  // тоді фокус лишається на вимкненій кнопці або падає на сторінку, і Esc та Tab перестають
  // працювати. Повертаємо його у вікно.
  useEffect(() => {
    const active = document.activeElement;
    if (active === document.body || (active instanceof HTMLButtonElement && active.disabled && dialogRef.current?.contains(active))) {
      dialogRef.current?.focus();
    }
  });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (closable) onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="window-backdrop"
      onMouseDown={(event) => {
        if (closable && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`window window--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-window={name}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <header className="window__header">
          <h2 id={titleId} className="window__title">
            {title}
          </h2>
          {closable && (
            <button type="button" className="window__close" aria-label={strings.common.close} onClick={onClose}>
              ✕
            </button>
          )}
        </header>
        <div className="window__body">{children}</div>
        {footer && <footer className="window__footer">{footer}</footer>}
      </div>
    </div>
  );
}
