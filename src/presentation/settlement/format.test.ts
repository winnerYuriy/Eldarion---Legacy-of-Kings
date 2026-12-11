import { describe, expect, it } from 'vitest';
import { costText, errorMessage, plural, turnsLeftText } from './format';

describe('форматування для інтерфейсу', () => {
  it.each([
    [1, 'хід'], [2, 'ходи'], [4, 'ходи'], [5, 'ходів'], [11, 'ходів'], [12, 'ходів'],
    [14, 'ходів'], [21, 'хід'], [22, 'ходи'], [25, 'ходів'], [0, 'ходів'],
  ])('%d %s', (count, word) => {
    expect(plural(count, 'хід', 'ходи', 'ходів')).toBe(word);
  });

  it('залишок ходів будівництва', () => {
    expect(turnsLeftText(1)).toBe('лишився 1 хід');
    expect(turnsLeftText(3)).toBe('лишилося 3 ходи');
  });

  it('вартість у постійному порядку ресурсів', () => {
    expect(costText({ stone: 10, gold: 140, wood: 50 })).toBe('🪙 140 · 🪵 50 · 🪨 10');
  });

  it('повідомлення про нестачу ресурсів містить, чого бракує', () => {
    expect(errorMessage([{ code: 'INSUFFICIENT_RESOURCES', details: { missing: { wood: 20 } } }])).toBe(
      'Не вистачає ресурсів: 🪵 20',
    );
    expect(errorMessage([{ code: 'ALREADY_BUILT_THIS_TURN' }])).toBe('Цього ходу вже будували: одна споруда за хід');
  });
});
