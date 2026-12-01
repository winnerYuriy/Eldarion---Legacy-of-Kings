import { useEffect, useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import { IMAGES, STARTUP_ASSETS, preloadAssets } from '../assets';
import { useUiStore } from '../state/uiStore';

/** Мінімальна тривалість екрана, щоб завантаження не блимало на швидкому з'єднанні. */
const MIN_DURATION_MS = 1200;

const tips = strings.loading.tips;

export function LoadingScreen() {
  const finishLoading = useUiStore((state) => state.finishLoading);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tip] = useState(() => tips[Math.floor(Math.random() * tips.length)] ?? tips[0]);

  useEffect(() => {
    let cancelled = false;
    const startedAt = performance.now();

    preloadAssets(STARTUP_ASSETS, (fraction) => {
      if (!cancelled) setProgress(fraction);
    })
      .then(() => {
        const remaining = Math.max(0, MIN_DURATION_MS - (performance.now() - startedAt));
        window.setTimeout(() => {
          if (!cancelled) finishLoading();
        }, remaining);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt, finishLoading]);

  const retry = () => {
    setFailed(false);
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

        {failed ? (
          <div className="loading-screen__error" role="alert">
            <p>{strings.loading.errorTitle}</p>
            <p className="loading-screen__hint">{strings.loading.errorHint}</p>
            <button type="button" className="button button--primary" onClick={retry}>
              {strings.loading.retry}
            </button>
          </div>
        ) : (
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

        <p className="loading-screen__tip">{tip}</p>
      </div>
    </main>
  );
}
