import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { strings } from '../../src/config/content/strings.uk';

// Smoke-тест Етапу 0: перевіряє, що тестове середовище, TypeScript-імпорти
// та ключові залежності працюють. Видалити, коли з'являться доменні тести.
describe('toolchain', () => {
  it('імпортує модулі застосунку', () => {
    expect(strings.game.title).toBe('Ельдаріон: Спадок Королів');
  });

  it('валідує дані через Zod', () => {
    const schema = z.object({ id: z.string().min(1), amount: z.number().int().nonnegative() });
    expect(schema.safeParse({ id: 'gold', amount: 500 }).success).toBe(true);
    expect(schema.safeParse({ id: 'gold', amount: -1 }).success).toBe(false);
  });
});
