import { compareCodeUnits } from './compare-code-units';

describe('compareCodeUnits', () => {
  it('sorts lowercase words like the default sort', () => {
    const words = ['provider', 'model', 'result'];
    expect([...words].sort(compareCodeUnits)).toEqual([...words].sort());
  });

  it('puts uppercase before lowercase and keeps underscore between them', () => {
    expect(['b', '_x', 'a', 'B'].sort(compareCodeUnits)).toEqual([
      'B',
      '_x',
      'a',
      'b',
    ]);
  });

  it('sorts numeric strings by code unit, not by value', () => {
    expect(['10', '9', '1'].sort(compareCodeUnits)).toEqual(['1', '10', '9']);
  });

  it('returns 0 for equal strings and handles the empty string', () => {
    expect(compareCodeUnits('same', 'same')).toBe(0);
    expect(compareCodeUnits('', 'a')).toBe(-1);
    expect(compareCodeUnits('a', '')).toBe(1);
  });

  it('matches the default sort for Vietnamese and astral characters', () => {
    const words = ['ă', 'z', 'Đ', 'đ', 'a', '😀', 'ﬀ', 'é', 'e'];
    expect([...words].sort(compareCodeUnits)).toEqual([...words].sort());
  });

  it('matches the default sort for random strings', () => {
    const alphabet = 'aZ_9-ăĐé😀 .';
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    const words = Array.from({ length: 200 }, () =>
      Array.from(
        { length: next() % 6 },
        () => [...alphabet][next() % [...alphabet].length],
      ).join(''),
    );
    expect([...words].sort(compareCodeUnits)).toEqual([...words].sort());
  });
});
