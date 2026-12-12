/**
 * Фонова музика, створена кодом: власні мелодії записано нотами, акомпанемент будується з акордів.
 * Тут лише ноти й «інструменти»; програвання по колу й гучність — audioEngine.ts.
 */
import { noiseBuffer, strike } from './sounds';

export type TrackId = 'menu' | 'campaign' | 'battle';

type Instrument = 'flute' | 'lute' | 'horn' | 'harp' | 'pad' | 'bass' | 'drum' | 'tap';

export interface NoteEvent {
  /** Час від початку мелодії та тривалість, секунди. */
  readonly at: number;
  readonly duration: number;
  readonly frequency: number;
  readonly instrument: Instrument;
  readonly gain: number;
}

export interface Track {
  readonly length: number;
  /** За зростанням часу. */
  readonly events: readonly NoteEvent[];
}

const SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** «F#4» → номер ноти MIDI. */
export function midiOf(note: string): number {
  const match = /^([A-G])([#b]?)(\d)$/.exec(note);
  const base = SEMITONES[match?.[1] ?? ''];
  if (!match || base === undefined) throw new Error(`Невідома нота: ${note}`);
  const shift = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0;
  return base + shift + 12 * (Number(match[3]) + 1);
}

const frequencyOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** «D5:1.5 R:0.5» → ноти з тривалістю в долях; R — пауза. */
export function parseMelody(text: string): { readonly midi: number | null; readonly beats: number }[] {
  return text
    .trim()
    .split(/\s+/)
    .map((token) => {
      const [note = '', beats = ''] = token.split(':');
      const length = Number(beats);
      if (!(length > 0)) throw new Error(`Невідома тривалість: ${token}`);
      return { midi: note === 'R' ? null : midiOf(note), beats: length };
    });
}

/** «Gm» → [соль, сі-бемоль, ре] від малої октави. */
export function chordOf(name: string): readonly [number, number, number] {
  const minor = name.endsWith('m');
  const root = midiOf(`${minor ? name.slice(0, -1) : name}3`);
  return [root, root + (minor ? 3 : 4), root + 7];
}

interface Section {
  /** Один акорд на такт. */
  readonly chords: string;
  /** Один рядок на такт. */
  readonly melody: readonly string[];
}

interface Score {
  readonly bpm: number;
  readonly beatsPerBar: number;
  readonly lead: Instrument;
  readonly leadGain: number;
  readonly sections: Readonly<Record<string, Section>>;
  /** Порядок частин; велика літера — з мелодією, мала — лише акомпанемент. */
  readonly form: string;
  readonly style: 'waltz' | 'road' | 'march';
}

export const SCORES: Readonly<Record<TrackId, Score>> = {
  menu: {
    bpm: 76,
    beatsPerBar: 3,
    lead: 'flute',
    leadGain: 0.125,
    form: 'aABA',
    style: 'waltz',
    sections: {
      A: {
        chords: 'Dm C Dm Am Dm C Am Dm',
        melody: ['A4:1 D5:1 E5:1', 'E5:2 C5:1', 'D5:1 F5:1 E5:1', 'C5:2 A4:1', 'A4:1 D5:1 E5:1', 'G5:2 E5:1', 'C5:1 E5:1 C5:1', 'D5:3'],
      },
      B: {
        chords: 'F C Dm Am Bb F C Dm',
        melody: ['A5:2 F5:1', 'G5:1 E5:1 C5:1', 'F5:2 D5:1', 'E5:1 C5:1 A4:1', 'D5:2 F5:1', 'C5:2 A4:1', 'E5:1 D5:1 C5:1', 'D5:3'],
      },
    },
  },
  campaign: {
    bpm: 88,
    beatsPerBar: 4,
    lead: 'lute',
    leadGain: 0.3,
    form: 'aABAbA',
    style: 'road',
    sections: {
      A: {
        chords: 'G D Em C G D C G',
        melody: [
          'D5:1 B4:1 G4:1 A4:1', 'A4:1.5 F#4:0.5 A4:2', 'B4:1 G4:1 E4:1 G4:1', 'C5:1.5 B4:0.5 G4:2',
          'D5:1 B4:1 D5:1 E5:1', 'D5:1 A4:1 F#4:2', 'E4:1 G4:1 C5:1 B4:1', 'G4:3 R:1',
        ],
      },
      B: {
        chords: 'Em Bm C G Am Em C D',
        melody: [
          'E5:2 D5:1 B4:1', 'D5:2 B4:1 F#4:1', 'G4:1 C5:1 E5:1 D5:1', 'B4:3 R:1',
          'C5:2 B4:1 A4:1', 'B4:2 G4:1 E4:1', 'E4:1 G4:1 C5:1 E5:1', 'D5:3 R:1',
        ],
      },
    },
  },
  battle: {
    bpm: 126,
    beatsPerBar: 4,
    lead: 'horn',
    leadGain: 0.105,
    form: 'aABAB',
    style: 'march',
    sections: {
      A: {
        chords: 'Dm Dm Bb C Dm Dm Bb A',
        melody: [
          'D5:1.5 E5:0.5 F5:2', 'E5:1 D5:1 A4:2', 'Bb4:1.5 C5:0.5 D5:2', 'E5:1 D5:1 C5:2',
          'D5:1.5 E5:0.5 F5:2', 'A5:1 F5:1 D5:2', 'F5:1 D5:1 Bb4:2', 'C#5:2 E5:2',
        ],
      },
      B: {
        chords: 'Gm Dm Bb A Gm Dm A A',
        melody: [
          'G5:1.5 F5:0.5 D5:2', 'F5:1.5 E5:0.5 D5:2', 'D5:1 F5:1 Bb4:2', 'E5:2 C#5:2',
          'G5:1.5 F5:0.5 G5:2', 'A5:2 F5:2', 'E5:1 C#5:1 A4:2', 'E5:2 A4:2',
        ],
      },
    },
  },
};

type Beat = readonly [beat: number, beats: number, midi: number, instrument: Instrument, gain: number];

/** Акомпанемент одного такту. */
function accompaniment(style: Score['style'], [root, third, fifth]: readonly [number, number, number]): Beat[] {
  const octave = root + 12;
  if (style === 'march') {
    const line = [root, root, fifth, root, octave, root, fifth, root].map(
      (midi, i): Beat => [i / 2, 0.5, midi - 12, 'bass', i % 4 === 0 ? 0.36 : 0.25],
    );
    const drums = [0, 1.5, 2, 3].map((beat): Beat => [beat, 0.5, 38, 'drum', beat === 0 ? 0.42 : 0.28]);
    const taps = [1, 2.5, 3, 3.5].map((beat): Beat => [beat, 0.2, 60, 'tap', 0.4]);
    return [...line, ...drums, ...taps, ...[root, third, fifth].map((midi): Beat => [0, 3.8, midi, 'pad', 0.035])];
  }
  const beats = style === 'waltz' ? 3 : 4;
  const figure = style === 'waltz' ? [root, fifth, octave, third + 12, octave, fifth] : [root, fifth, octave, fifth, third + 12, octave, fifth, octave];
  return [
    ...figure.map((midi, i): Beat => [i / 2, 1.5, midi, 'harp', i === 0 ? 0.22 : 0.15]),
    [0, beats, root - 12, 'bass', 0.26],
    ...[root, third, fifth].map((midi): Beat => [0, beats, midi, 'pad', 0.032]),
  ];
}

export function composeTrack(score: Score): Track {
  const beat = 60 / score.bpm;
  const events: NoteEvent[] = [];
  let bar = 0;
  for (const letter of score.form) {
    const section = score.sections[letter.toUpperCase()];
    if (!section) throw new Error(`Невідома частина: ${letter}`);
    const withMelody = letter === letter.toUpperCase();
    section.chords.split(' ').forEach((chord, i) => {
      const start = bar * score.beatsPerBar;
      const add = ([at, beats, midi, instrument, gain]: Beat) =>
        events.push({ at: (start + at) * beat, duration: beats * beat, frequency: frequencyOf(midi), instrument, gain });
      accompaniment(score.style, chordOf(chord)).forEach(add);
      if (withMelody) {
        let at = 0;
        for (const note of parseMelody(section.melody[i] ?? '')) {
          if (note.midi !== null) add([at, note.beats, note.midi, score.lead, score.leadGain]);
          at += note.beats;
        }
      }
      bar += 1;
    });
  }
  return { length: bar * score.beatsPerBar * beat, events: events.sort((a, b) => a.at - b.at) };
}

const composed = new Map<TrackId, Track>();

export function trackOf(id: TrackId): Track {
  const ready = composed.get(id) ?? composeTrack(SCORES[id]);
  composed.set(id, ready);
  return ready;
}

interface Timbre {
  readonly wave: OscillatorType;
  /** Другий тон: кратність частоти й частка гучності. */
  readonly second: { readonly wave: OscillatorType; readonly ratio: number; readonly gain: number } | null;
  /** Зріз високих частот, кратність частоти ноти. */
  readonly cutoff: number;
  /** `pluck` — щипок, що згасає; `hold` — тон, що тягнеться. */
  readonly shape: 'pluck' | 'hold';
  readonly attack: number;
  /** Щипок звучить довше за ноту, с. */
  readonly ring: number;
}

const TIMBRES: Readonly<Record<Exclude<Instrument, 'drum' | 'tap'>, Timbre>> = {
  flute: { wave: 'sine', second: { wave: 'triangle', ratio: 2, gain: 0.12 }, cutoff: 6, shape: 'hold', attack: 0.07, ring: 0 },
  lute: { wave: 'triangle', second: { wave: 'sawtooth', ratio: 1, gain: 0.16 }, cutoff: 5, shape: 'pluck', attack: 0.004, ring: 0.9 },
  horn: { wave: 'sawtooth', second: { wave: 'triangle', ratio: 1, gain: 0.9 }, cutoff: 3, shape: 'hold', attack: 0.05, ring: 0 },
  harp: { wave: 'triangle', second: { wave: 'sine', ratio: 2, gain: 0.3 }, cutoff: 6, shape: 'pluck', attack: 0.004, ring: 0.7 },
  pad: { wave: 'triangle', second: { wave: 'triangle', ratio: 1.004, gain: 1 }, cutoff: 3, shape: 'hold', attack: 0.5, ring: 0 },
  bass: { wave: 'triangle', second: { wave: 'sine', ratio: 2, gain: 0.25 }, cutoff: 5, shape: 'pluck', attack: 0.008, ring: 0.25 },
};

/** Грає одну ноту мелодії. */
export function playNote(context: BaseAudioContext, output: AudioNode, note: NoteEvent, when: number): void {
  const envelope = context.createGain();
  envelope.connect(output);

  if (note.instrument === 'tap') {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer(context);
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1900;
    strike(envelope.gain, when, 0.002, 0.07, note.gain);
    source.connect(filter).connect(envelope);
    source.start(when, Math.random() * 0.5);
    source.stop(when + 0.1);
    return;
  }
  if (note.instrument === 'drum') {
    const skin = context.createOscillator();
    skin.frequency.setValueAtTime(note.frequency * 2, when);
    skin.frequency.exponentialRampToValueAtTime(note.frequency * 0.7, when + 0.2);
    strike(envelope.gain, when, 0.003, 0.28, note.gain);
    skin.connect(envelope);
    skin.start(when);
    skin.stop(when + 0.3);
    return;
  }

  const timbre = TIMBRES[note.instrument];
  let end: number;
  if (timbre.shape === 'pluck') {
    end = when + note.duration + timbre.ring;
    strike(envelope.gain, when, timbre.attack, end - when, note.gain);
  } else {
    const release = Math.min(0.35, note.duration * 0.5);
    end = when + note.duration + release;
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(note.gain, when + Math.min(timbre.attack, note.duration * 0.5));
    envelope.gain.setValueAtTime(note.gain, when + note.duration);
    envelope.gain.linearRampToValueAtTime(0, end);
  }
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = Math.min(9000, note.frequency * timbre.cutoff);
  filter.connect(envelope);
  const layer = (wave: OscillatorType, ratio: number, gain: number) => {
    const oscillator = context.createOscillator();
    oscillator.type = wave;
    oscillator.frequency.value = note.frequency * ratio;
    const level = context.createGain();
    level.gain.value = gain;
    oscillator.connect(level).connect(filter);
    oscillator.start(when);
    oscillator.stop(end + 0.02);
  };
  layer(timbre.wave, 1, 1);
  if (timbre.second) layer(timbre.second.wave, timbre.second.ratio, timbre.second.gain);
}

/** Відлуння невеликої зали — щоб ноти не звучали «в порожнечі». */
export function hallImpulse(context: BaseAudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 1.6);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  return buffer;
}
