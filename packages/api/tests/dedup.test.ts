
import { DedupMap } from '../src/dedup.js';

describe('DedupMap', () => {
  it('shares a single in-flight promise across concurrent callers', async () => {
    const dedup = new DedupMap();
    const factory = jest.fn(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return 42;
    });

    const p1 = dedup.track('k', factory);
    const p2 = dedup.track('k', factory);
    const p3 = dedup.track('k', factory);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(dedup.has('k')).toBe(true);

    const [a, b, c] = await Promise.all([p1, p2, p3]);
    expect([a, b, c]).toEqual([42, 42, 42]);
    expect(dedup.has('k')).toBe(false);
  });

  it('runs the factory again after the previous one settles', async () => {
    const dedup = new DedupMap();
    const factory = jest.fn(async () => 'x');
    await dedup.track('k', factory);
    await dedup.track('k', factory);
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('removes the entry on rejection so a retry is possible', async () => {
    const dedup = new DedupMap();
    let attempt = 0;
    const factory = jest.fn(async () => {
      attempt++;
      if (attempt === 1) throw new Error('boom');
      return 'ok';
    });

    await expect(dedup.track('k', factory)).rejects.toThrow('boom');
    expect(dedup.has('k')).toBe(false);
    await expect(dedup.track('k', factory)).resolves.toBe('ok');
  });

  it('clear removes all in-flight entries', () => {
    const dedup = new DedupMap();
    dedup.set('a', Promise.resolve(1));
    dedup.set('b', Promise.resolve(2));
    dedup.clear();
    expect(dedup.size).toBe(0);
  });
});
