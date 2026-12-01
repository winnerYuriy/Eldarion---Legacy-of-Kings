import { useEffect, useRef } from 'react';
import { strings } from '../../config/content/strings.uk';
import { INTRO_VIDEO } from '../assets';
import { useSettingsStore } from '../state/settingsStore';
import { useUiStore } from '../state/uiStore';

/**
 * Якщо ролик не почав відтворюватися за цей час (повільна мережа, непідтримуваний
 * формат), гра переходить у меню сама, щоб гравець не дивився на чорний екран.
 */
const START_TIMEOUT_MS = 10_000;

const SKIP_KEYS = new Set(['Escape', ' ', 'Enter']);

export function IntroScreen() {
  const finishIntro = useUiStore((state) => state.finishIntro);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let started = false;
    let cancelled = false;

    video.volume = useSettingsStore.getState().musicVolume / 100;
    const onPlaying = () => {
      started = true;
    };
    video.addEventListener('playing', onPlaying);

    // Після кліку на екрані завантаження браузер дозволяє звук. Якщо все ж
    // заборонив (NotAllowedError) — граємо без звуку; якщо й так не вдалося — у меню.
    // Інші відмови (AbortError через pause() під час демонтажу) не чіпаємо.
    video.play().catch((error: unknown) => {
      if (cancelled) return;
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        video.muted = true;
        video.play().catch(() => {
          if (!cancelled) finishIntro();
        });
      } else {
        finishIntro();
      }
    });

    const timeout = window.setTimeout(() => {
      if (!started) finishIntro();
    }, START_TIMEOUT_MS);

    const onKeyDown = (event: KeyboardEvent) => {
      if (SKIP_KEYS.has(event.key)) {
        event.preventDefault();
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      window.removeEventListener('keydown', onKeyDown);
      video.removeEventListener('playing', onPlaying);
      video.pause();
    };
  }, [finishIntro]);

  return (
    <main className="intro-screen" data-screen="intro" aria-label={strings.intro.label}>
      <video
        ref={videoRef}
        className="intro-screen__video"
        src={INTRO_VIDEO}
        preload="auto"
        playsInline
        onEnded={finishIntro}
        onError={finishIntro}
        onClick={finishIntro}
      />
      <button type="button" className="intro-screen__skip" onClick={finishIntro}>
        {strings.intro.skip} <span className="intro-screen__hint">{strings.intro.skipHint}</span>
      </button>
    </main>
  );
}
