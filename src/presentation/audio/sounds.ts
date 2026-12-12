/**
 * Звукові ефекти, створені кодом (без аудіофайлів): кожен ефект — кілька коротких голосів.
 * Тут лише дані й відтворення в будь-якому аудіоконтексті; гучність і чергу веде audioEngine.ts.
 */

interface ToneVoice {
  readonly kind: 'tone';
  readonly wave: OscillatorType;
  /** Частота на початку й наприкінці, Гц. */
  readonly from: number;
  readonly to?: number;
  readonly at?: number;
  readonly attack?: number;
  readonly duration: number;
  readonly gain: number;
}

interface NoiseVoice {
  readonly kind: 'noise';
  readonly filter: 'lowpass' | 'bandpass' | 'highpass';
  readonly from: number;
  readonly to?: number;
  readonly q?: number;
  readonly at?: number;
  readonly attack?: number;
  readonly duration: number;
  readonly gain: number;
}

export type Voice = ToneVoice | NoiseVoice;

/** Глухий удар: низький тон, що падає, і короткий шурхіт. */
const thud = (at: number, pitch: number, gain: number): Voice[] => [
  { kind: 'tone', wave: 'sine', from: pitch, to: pitch * 0.45, at, duration: 0.16, gain },
  { kind: 'noise', filter: 'lowpass', from: 900, to: 300, at, duration: 0.06, gain: gain * 0.6 },
];

/** Удар молотка по дереву. */
const knock = (at: number, gain: number): Voice[] => [
  { kind: 'tone', wave: 'triangle', from: 420, to: 230, at, duration: 0.09, gain },
  { kind: 'noise', filter: 'bandpass', from: 1800, q: 1.2, at, duration: 0.04, gain: gain * 0.8 },
];

/** Метал: кілька негармонійних тонів, що довго згасають. */
const metal = (at: number, pitch: number, duration: number, gain: number): Voice[] => [
  { kind: 'tone', wave: 'sine', from: pitch, at, duration, gain },
  { kind: 'tone', wave: 'sine', from: pitch * 2.76, at, duration: duration * 0.6, gain: gain * 0.5 },
  { kind: 'tone', wave: 'sine', from: pitch * 5.4, at, duration: duration * 0.3, gain: gain * 0.25 },
];

/** Сурма: м'який «мідний» тон. */
const brass = (at: number, pitch: number, duration: number, gain: number): Voice[] => [
  { kind: 'tone', wave: 'sawtooth', from: pitch, at, attack: 0.04, duration, gain: gain * 0.4 },
  { kind: 'tone', wave: 'triangle', from: pitch, at, attack: 0.03, duration, gain },
];

export const SOUNDS = {
  /** Кнопка, вкладка, ділянка. */
  click: [{ kind: 'tone', wave: 'triangle', from: 620, to: 400, duration: 0.05, gain: 0.22 }],
  /** Дія неможлива. */
  error: [
    { kind: 'tone', wave: 'triangle', from: 196, to: 185, duration: 0.14, gain: 0.35 },
    { kind: 'tone', wave: 'triangle', from: 156, to: 147, at: 0.13, duration: 0.2, gain: 0.35 },
  ],
  build: [...knock(0, 0.4), ...knock(0.17, 0.45), ...knock(0.34, 0.5), ...thud(0.5, 130, 0.45)],
  demolish: [
    { kind: 'noise', filter: 'lowpass', from: 1600, to: 160, duration: 0.8, gain: 0.5 },
    ...thud(0.05, 110, 0.5),
    ...thud(0.24, 90, 0.4),
    ...knock(0.38, 0.22),
  ],
  coins: [...metal(0, 2100, 0.28, 0.16), ...metal(0.07, 2500, 0.26, 0.16), ...metal(0.16, 2250, 0.4, 0.18)],
  anvil: [...metal(0, 980, 0.5, 0.26), ...metal(0.28, 980, 0.8, 0.3)],
  recruit: [
    ...thud(0, 150, 0.4),
    ...thud(0.14, 150, 0.4),
    { kind: 'noise', filter: 'bandpass', from: 2600, to: 6200, q: 3, at: 0.26, attack: 0.05, duration: 0.3, gain: 0.35 },
    ...metal(0.34, 1500, 0.5, 0.1),
  ],
  /** Крок коня по клітині карти. */
  hoof: [...thud(0, 190, 0.2), ...thud(0.065, 160, 0.16)],
  /** Крок загону в битві. */
  step: [...thud(0, 120, 0.22), ...thud(0.12, 110, 0.18)],
  /** Новий хід — дзвін. */
  turn: [
    { kind: 'tone', wave: 'sine', from: 392, duration: 1.5, gain: 0.3 },
    { kind: 'tone', wave: 'sine', from: 784, duration: 0.9, gain: 0.12 },
    { kind: 'tone', wave: 'sine', from: 1083, duration: 0.5, gain: 0.07 },
  ],
  /** Повідомлення місії. */
  event: [
    { kind: 'noise', filter: 'bandpass', from: 2400, to: 4200, q: 0.8, attack: 0.06, duration: 0.22, gain: 0.12 },
    { kind: 'tone', wave: 'triangle', from: 587.33, at: 0.12, duration: 0.5, gain: 0.2 },
    { kind: 'tone', wave: 'triangle', from: 880, at: 0.27, duration: 0.8, gain: 0.2 },
  ],
  /** Битва починається — ріг. */
  horn: [...brass(0, 146.83, 0.5, 0.34), ...brass(0.42, 220, 1, 0.36)],
  hit: [
    { kind: 'noise', filter: 'highpass', from: 2500, duration: 0.07, gain: 0.25 },
    ...metal(0.01, 1250, 0.3, 0.16),
    ...thud(0.03, 140, 0.5),
  ],
  shot: [
    { kind: 'tone', wave: 'triangle', from: 320, to: 140, duration: 0.1, gain: 0.35 },
    { kind: 'noise', filter: 'bandpass', from: 4200, to: 1200, q: 2.5, at: 0.03, attack: 0.02, duration: 0.2, gain: 0.45 },
    ...thud(0.2, 170, 0.3),
  ],
  guard: [...thud(0, 200, 0.4), ...metal(0.02, 620, 0.35, 0.14)],
  /** Загін загинув. */
  fall: [
    { kind: 'tone', wave: 'triangle', from: 220, to: 70, duration: 0.45, gain: 0.35 },
    ...thud(0.3, 90, 0.5),
  ],
  victory: [
    ...brass(0, 293.66, 0.22, 0.3),
    ...brass(0.2, 369.99, 0.22, 0.3),
    ...brass(0.4, 440, 0.22, 0.3),
    ...brass(0.6, 587.33, 1.3, 0.3),
    ...brass(0.6, 440, 1.3, 0.18),
  ],
  defeat: [...brass(0, 220, 0.5, 0.3), ...brass(0.45, 174.61, 0.5, 0.3), ...brass(0.9, 146.83, 1.5, 0.32)],
} as const satisfies Record<string, readonly Voice[]>;

export type SoundId = keyof typeof SOUNDS;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Секунда білого шуму — спільна для всіх шумових голосів контексту. */
export function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  const ready = noiseBuffers.get(context);
  if (ready) return ready;
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffers.set(context, buffer);
  return buffer;
}

/** Обвідна удару: швидко наростає, експоненційно згасає до тиші. */
export function strike(param: AudioParam, at: number, attack: number, duration: number, gain: number): void {
  param.setValueAtTime(0.0001, at);
  param.linearRampToValueAtTime(gain, at + attack);
  param.exponentialRampToValueAtTime(0.0001, at + Math.max(duration, attack + 0.02));
}

export function playVoices(context: BaseAudioContext, output: AudioNode, voices: readonly Voice[], when: number): void {
  for (const voice of voices) {
    const at = when + (voice.at ?? 0);
    const end = at + Math.max(voice.duration, (voice.attack ?? 0) + 0.02);
    const envelope = context.createGain();
    strike(envelope.gain, at, voice.attack ?? 0.004, voice.duration, voice.gain);
    envelope.connect(output);
    if (voice.kind === 'tone') {
      const oscillator = context.createOscillator();
      oscillator.type = voice.wave;
      oscillator.frequency.setValueAtTime(voice.from, at);
      if (voice.to) oscillator.frequency.exponentialRampToValueAtTime(voice.to, end);
      oscillator.connect(envelope);
      oscillator.start(at);
      oscillator.stop(end + 0.02);
    } else {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer(context);
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = voice.filter;
      filter.Q.value = voice.q ?? 0.7;
      filter.frequency.setValueAtTime(voice.from, at);
      if (voice.to) filter.frequency.exponentialRampToValueAtTime(voice.to, end);
      source.connect(filter).connect(envelope);
      source.start(at, Math.random() * 0.5);
      source.stop(end + 0.02);
    }
  }
}
