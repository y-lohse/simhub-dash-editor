import { describe, expect, it, vi } from 'vitest';
import { createLoadCache } from './load-cache';

function setup() {
  const load = vi.fn((source: string) => Promise.resolve({ source }));
  const release = vi.fn();
  return { load, release, cache: createLoadCache(load, release) };
}

describe('createLoadCache', () => {
  it('loads a source once while it is kept, and again after its release', async () => {
    const { load, release, cache } = setup();
    const a = await cache.get('a');
    cache.keepOnly(['a']);
    expect(await cache.get('a')).toBe(a);
    expect(load).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();

    cache.keepOnly([]);
    expect(await cache.get('a')).not.toBe(a);
  });

  it('releases what is no longer kept, once', async () => {
    const { release, cache } = setup();
    await cache.get('a');
    const b = await cache.get('b');
    cache.keepOnly(['a']);
    cache.keepOnly(['a']);
    await Promise.resolve();
    expect(release.mock.calls).toEqual([[b]]);
  });

  it('releases what was still loading once it is there', async () => {
    let finish: (loaded: string) => void = () => undefined;
    const release = vi.fn();
    const cache = createLoadCache(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
      release,
    );
    const loading = cache.get('a');
    cache.keepOnly([]);
    expect(release).not.toHaveBeenCalled();
    finish('late');
    await loading;
    expect(release.mock.calls).toEqual([['late']]);
  });

  it('has nothing to release for a load that failed', async () => {
    const release = vi.fn();
    const cache = createLoadCache(() => Promise.reject(new Error('broken')), release);
    await expect(cache.get('a')).rejects.toThrow('broken');
    cache.keepOnly([]);
    await Promise.resolve();
    expect(release).not.toHaveBeenCalled();
  });
});
