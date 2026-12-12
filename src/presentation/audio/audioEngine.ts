import { hallImpulse, playNote, trackOf, type TrackId } from './music';
import { playVoices, SOUNDS, type SoundId } from './sounds';

/**
 * Відтворення звуку через Web Audio API. Браузер дозволяє звук лише після дії гравця,
 * тож контекст створюється в `unlock()`; доти (і там, де Web Audio немає) усі виклики нічого не роблять.
 */

const FADE = 1.2;
/** Ноти плануються наперед із запасом: важкий кадр не рве мелодію. */
const LOOKAHEAD = 1.5;
const TICK_MS = 300;
/** Той самий ефект не накладається сам на себе. */
const REPEAT_GAP = 0.04;
const EFFECTS_LEVEL = 0.9;
const MUSIC_LEVEL = 0.75;

interface Output {
  readonly context: AudioContext;
  readonly effects: GainNode;
  readonly music: GainNode;
}

interface Playing {
  readonly id: TrackId;
  readonly level: GainNode;
  loopStart: number;
  next: number;
  timer: number;
}

let output: Output | null = null;
let wanted: TrackId | null = null;
let playing: Playing | null = null;
let musicVolume = 0;
let effectsVolume = 0;
const lastPlayed = new Map<SoundId, number>();

/** Повзунок 0–100 → гучність; квадрат відповідає тому, як гучність чує вухо. */
export function levelOf(volume: number): number {
  return (Math.min(100, Math.max(0, volume)) / 100) ** 2;
}

function createOutput(): Output | null {
  if (typeof AudioContext === 'undefined') return null;
  try {
    const context = new AudioContext();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.connect(context.destination);
    const effects = context.createGain();
    effects.gain.value = levelOf(effectsVolume) * EFFECTS_LEVEL;
    effects.connect(limiter);
    const music = context.createGain();
    music.gain.value = levelOf(musicVolume) * MUSIC_LEVEL;
    music.connect(limiter);
    const hall = context.createConvolver();
    hall.buffer = hallImpulse(context);
    const send = context.createGain();
    send.gain.value = 0.35;
    music.connect(send).connect(hall).connect(limiter);
    // Контекст запускається не миттєво — музика чекає на нього.
    context.addEventListener('statechange', syncMusic);
    return { context, effects, music };
  } catch {
    return null;
  }
}

/** Викликається на кожну дію гравця: перша з них дозволяє звук. */
export function unlock(): void {
  output ??= createOutput();
  if (output?.context.state === 'suspended' && !document.hidden) void output.context.resume().catch(() => undefined);
  syncMusic();
}

/** Згорнута вкладка мовчить і не витрачає процесор. */
export function setHidden(hidden: boolean): void {
  if (!output) return;
  void (hidden ? output.context.suspend() : output.context.resume()).catch(() => undefined);
}

export function setVolumes(volumes: { readonly music: number; readonly effects: number }): void {
  musicVolume = volumes.music;
  effectsVolume = volumes.effects;
  if (!output) return;
  const now = output.context.currentTime;
  output.music.gain.setTargetAtTime(levelOf(musicVolume) * MUSIC_LEVEL, now, 0.05);
  output.effects.gain.setTargetAtTime(levelOf(effectsVolume) * EFFECTS_LEVEL, now, 0.02);
  syncMusic();
}

export function playSound(id: SoundId, delay = 0): void {
  if (!output || output.context.state !== 'running' || effectsVolume === 0) return;
  const at = output.context.currentTime + delay;
  const last = lastPlayed.get(id);
  if (last !== undefined && Math.abs(at - last) < REPEAT_GAP) return;
  lastPlayed.set(id, at);
  playVoices(output.context, output.effects, SOUNDS[id], at + 0.005);
}

/** Яка мелодія має звучати; null — тиша. */
export function setMusic(id: TrackId | null): void {
  wanted = id;
  syncMusic();
}

function stopPlaying(context: AudioContext): void {
  if (!playing) return;
  const { level, timer } = playing;
  window.clearInterval(timer);
  playing = null;
  const now = context.currentTime;
  level.gain.cancelScheduledValues(now);
  level.gain.setValueAtTime(level.gain.value, now);
  level.gain.linearRampToValueAtTime(0, now + FADE);
  window.setTimeout(() => level.disconnect(), (FADE + 0.3) * 1000);
}

function schedule(context: AudioContext, current: Playing): void {
  const track = trackOf(current.id);
  const now = context.currentTime;
  for (;;) {
    const event = track.events[current.next];
    if (!event) {
      current.loopStart += track.length;
      current.next = 0;
      continue;
    }
    const at = current.loopStart + event.at;
    if (at > now + LOOKAHEAD) return;
    current.next += 1;
    // Пропущене (вкладка «спала») не доганяємо.
    if (at >= now - 0.05) playNote(context, current.level, event, Math.max(at, now));
  }
}

function syncMusic(): void {
  if (!output) return;
  const { context, music } = output;
  const target = musicVolume > 0 ? wanted : null;
  if (playing && playing.id !== target) stopPlaying(context);
  if (target && !playing && context.state === 'running') {
    const now = context.currentTime;
    const level = context.createGain();
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(1, now + FADE);
    level.connect(music);
    const current: Playing = { id: target, level, loopStart: now + 0.15, next: 0, timer: 0 };
    current.timer = window.setInterval(() => schedule(context, current), TICK_MS);
    playing = current;
    schedule(context, current);
  }
  // Видно ззовні, яка мелодія звучить: для браузерних тестів і налагодження.
  document.documentElement.dataset['music'] = playing?.id ?? 'none';
}
