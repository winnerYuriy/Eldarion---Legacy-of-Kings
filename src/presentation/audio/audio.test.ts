import { describe, expect, it } from 'vitest';
import type { BattleLogEntry, BattleState } from '../../domain/battle/battle';
import { levelOf, playSound, setMusic } from './audioEngine';
import { battleSounds, commandSound } from './gameSounds';
import { chordOf, midiOf, parseMelody, SCORES, trackOf, type TrackId } from './music';
import { SOUNDS, type Voice } from './sounds';

const TRACKS = Object.keys(SCORES) as TrackId[];

describe('ноти', () => {
  it('назва ноти перетворюється на номер MIDI', () => {
    expect([midiOf('A4'), midiOf('C4'), midiOf('F#4'), midiOf('Bb4')]).toEqual([69, 60, 66, 70]);
    expect(() => midiOf('H4')).toThrow();
  });

  it('акорд: мажорний і мінорний', () => {
    expect(chordOf('C')).toEqual([48, 52, 55]);
    expect(chordOf('Am')).toEqual([57, 60, 64]);
  });

  it.each(TRACKS)('%s: кожен такт повний і має акорд', (id) => {
    const score = SCORES[id];
    for (const [name, section] of Object.entries(score.sections)) {
      expect(section.chords.split(' '), name).toHaveLength(section.melody.length);
      for (const bar of section.melody) {
        expect(parseMelody(bar).reduce((sum, note) => sum + note.beats, 0), bar).toBe(score.beatsPerBar);
      }
    }
  });

  it.each(TRACKS)('%s: сильна доля мелодії збігається з акордом або сусідня з ним', (id) => {
    for (const section of Object.values(SCORES[id].sections)) {
      section.chords.split(' ').forEach((chord, i) => {
        const first = parseMelody(section.melody[i]!)[0]!.midi!;
        const tones = chordOf(chord).map((midi) => midi % 12);
        const distance = Math.min(...tones.map((tone) => Math.min((first - tone + 120) % 12, (tone - first + 120) % 12)));
        expect(distance, `${chord}: ${section.melody[i]}`).toBeLessThanOrEqual(2);
      });
    }
  });

  it.each(TRACKS)('%s: мелодія довша за хвилину, події впорядковані й у межах кола', (id) => {
    const track = trackOf(id);
    expect(track.length).toBeGreaterThan(60);
    const times = track.events.map((event) => event.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBeLessThan(track.length);
  });
});

describe('ефекти', () => {
  it.each(Object.entries(SOUNDS))('%s: короткий, з додатними частотами й помірною гучністю', (_id, voices: readonly Voice[]) => {
    for (const voice of voices) {
      expect((voice.at ?? 0) + voice.duration).toBeLessThanOrEqual(2.5);
      expect(voice.from).toBeGreaterThan(20);
      expect(voice.to ?? voice.from).toBeGreaterThan(20);
      expect(voice.gain).toBeGreaterThan(0);
      expect(voice.gain).toBeLessThanOrEqual(0.5);
    }
  });

  it('гучність: 0 — тиша, 100 — повна, середина тихіша за половину', () => {
    expect([levelOf(0), levelOf(50), levelOf(100), levelOf(140)]).toEqual([0, 0.25, 1, 1]);
  });

  it('без Web Audio звук просто мовчить', () => {
    expect(() => {
      playSound('click');
      setMusic('menu');
      setMusic(null);
    }).not.toThrow();
  });
});

describe('звуки ігрових подій', () => {
  it('команда поселення має свій звук, невідома — жодного', () => {
    expect(commandSound('StartConstruction')).toBe('build');
    expect(commandSound('TradeResource')).toBe('coins');
    expect(commandSound('AssignWorker')).toBeNull();
    expect(commandSound('toString')).toBeNull();
  });

  const attack = (ranged: boolean): BattleLogEntry =>
    ({ kind: 'attack', stackId: 'a', targetId: 'b', ranged, retaliation: false, flank: false, damage: 5, killed: 1 }) as BattleLogEntry;
  const battle = (log: BattleLogEntry[], id = 'battle-1') => ({ id, log }) as unknown as BattleState;
  const ids = (...args: Parameters<typeof battleSounds>) => battleSounds(...args).map((s) => s.sound);

  it('нова битва починається рогом, а дії звучать після нього', () => {
    const sounds = battleSounds(null, battle([{ kind: 'round', round: 1 }, attack(true)]), 'attacker');
    expect(sounds.map((s) => s.sound)).toEqual(['horn', 'shot']);
    expect(sounds[1]!.delay).toBeGreaterThanOrEqual(1);
  });

  it('звучать лише нові записи журналу, один за одним', () => {
    const before = battle([attack(false)]);
    const after = battle([attack(false), attack(false), { kind: 'destroyed', stackId: 'b' }, { kind: 'defend', stackId: 'a' }]);
    const sounds = battleSounds(before, after, 'attacker');
    expect(sounds.map((s) => s.sound)).toEqual(['hit', 'fall', 'guard']);
    expect(sounds.map((s) => s.delay)).toEqual([0, 0.26, 0.52]);
  });

  it('кінець битви: перемога або поразка — навіть після довгої відповіді суперника', () => {
    const end: BattleLogEntry = { kind: 'end', winner: 'attacker', reason: 'destroyed' };
    const long = battle([...Array.from({ length: 20 }, () => attack(false)), end]);
    expect(ids(battle([]), long, 'attacker')).toEqual([...Array.from({ length: 8 }, () => 'hit'), 'victory']);
    expect(ids(battle([]), battle([end]), 'defender')).toEqual(['defeat']);
  });

  it('закрита битва мовчить', () => {
    expect(battleSounds(battle([attack(true)]), null, 'attacker')).toEqual([]);
  });
});
