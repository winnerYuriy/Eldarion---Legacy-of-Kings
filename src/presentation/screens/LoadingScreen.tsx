import { useEffect, useRef, useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import { IMAGES, STARTUP_ASSETS, preloadAssets } from '../assets';
import { useSettingsStore } from '../state/settingsStore';
import { useUiStore } from '../state/uiStore';

/** Мінімальна тривалість екрана, щоб завантаження не блимало на швидкому з'єднанні. */
const MIN_DURATION_MS = 1200;

const tips = strings.loading.tips;

type Phase = 'loading' | 'ready' | 'failed';

export function LoadingScreen() {
  const finishLoading = useUiStore((state) => state.finishLoading);
  const [phase, setPhase] = useState<Phase>('loading');
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [tip] = useState(() => tips[Math.floor(Math.random() * tips.length)] ?? tips[0]);
  const continueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    const startedAt = performance.now();

    preloadAssets(STARTUP_ASSETS, (fraction) => {
      if (!cancelled) setProgress(fraction);
    })
      .then(() => {
        const remaining = Math.max(0, MIN_DURATION_MS - (performance.now() - startedAt));
        window.setTimeout(() => {
          if (!cancelled) setPhase('ready');
        }, remaining);
      })
      .catch(() => {
        if (!cancelled) setPhase('failed');
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Перехід далі — лише після дії гравця: так браузер дозволить відтворити ролик зі звуком.
  useEffect(() => {
    if (phase !== 'ready') return;
    continueRef.current?.focus();
    const proceed = () => finishLoading({ playIntro: useSettingsStore.getState().showIntro });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(event.key)) return;
      event.preventDefault();
      proceed();
    };
    // Саме click, а не pointerdown: інакше той самий клік «долетить» до ролика
    // після зміни екрана й одразу його пропустить.
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('click', proceed);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('click', proceed);
    };
  }, [phase, finishLoading]);

  const retry = () => {
    setPhase('loading');
    setProgress(0);
    setAttempt((value) => value + 1);
  };

  const percent = Math.round(progress * 100);

  return (
    <main className="loading-screen" style={{ backgroundImage: `url(${IMAGES.loadingScreen})` }}>
      <div className="loading-screen__shade" />
      <div className="loading-screen__content">
        <h1 className="loading-screen__title">
          <span className="loading-screen__name">{strings.game.titleShort}</span>
          <span className="loading-screen__subtitle">{strings.game.subtitle}</span>
        </h1>

        {phase === 'failed' && (
          <div className="loading-screen__error" role="alert">
            <p>{strings.loading.errorTitle}</p>
            <p className="loading-screen__hint">{strings.loading.errorHint}</p>
            <button type="button" className="button button--primary" onClick={retry}>
              {strings.loading.retry}
            </button>
          </div>
        )}

        {phase === 'loading' && (
          <div className="loading-screen__progress">
            <div
              className="progress"
              role="progressbar"
              aria-label={strings.loading.status}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div className="progress__fill" style={{ width: `${percent}%` }} />
            </div>
            <p className="loading-screen__status">
              {percent < 100 ? strings.loading.status : strings.loading.ready} {percent}%
            </p>
          </div>
        )}

        {phase === 'ready' && (
          <button ref={continueRef} type="button" className="loading-screen__continue">
            {strings.loading.pressToContinue}
          </button>
        )}

        <p className="loading-screen__tip">{tip}</p>
      </div>
    </main>
  );
}
