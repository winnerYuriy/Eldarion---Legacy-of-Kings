import { describe, expect, it } from 'vitest';
import { checkSettlementInvariants } from '../../src/domain/settlement/invariants';
import { createInitialSettlement } from '../../src/domain/settlement/initialSettlement';
import { settlementSchema } from '../../src/domain/settlement/settlement';
import { GameConfigError, loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import { rawConfigCopy } from '../fixtures/config';

describe('стартовий стан: конфігурація → домен (MVP_ROADMAP.md Етап 1)', () => {
  it('конфігурація MVP завантажується й валідується', () => {
    expect(() => loadGameConfig()).not.toThrow();
  });

  it('некоректна конфігурація зупиняє запуск зрозумілою помилкою', () => {
    const raw = rawConfigCopy();
    raw.units.push({ ...raw.units[0]! });
    expect(() => loadGameConfig(raw)).toThrow(GameConfigError);
  });

  it('стартове поселення проходить JSON round-trip без втрат (P-03)', () => {
    const config = loadGameConfig();
    const settlement = createInitialSettlement(config);

    const restored: unknown = JSON.parse(JSON.stringify(settlement));

    expect(restored).toEqual(settlement);
    const parsed = settlementSchema.safeParse(restored);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(checkSettlementInvariants(parsed.data, config)).toEqual([]);
    }
  });
});
