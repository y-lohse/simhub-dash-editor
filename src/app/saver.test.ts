import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaver, type SaveStatus } from './saver';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setUp() {
  const statuses: SaveStatus[] = [];
  const saver = createSaver((status) => statuses.push(status), 500);
  return { saver, statuses, last: () => statuses.at(-1) };
}

const succeeds = () => vi.fn(() => Promise.resolve());
const rejects = (name: string) => () => Promise.reject(new DOMException('no', name));

describe('createSaver', () => {
  it('waits for a pause and writes only the latest change', async () => {
    const { saver, last } = setUp();
    const first = succeeds();
    const second = succeeds();

    saver.change(first, false);
    await vi.advanceTimersByTimeAsync(400);
    saver.change(second, false);
    await vi.advanceTimersByTimeAsync(400);
    expect(second).not.toHaveBeenCalled();
    expect(last()).toEqual({ kind: 'saving' });
    await vi.advanceTimersByTimeAsync(100);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    expect(last()).toEqual({ kind: 'saved' });
  });

  it('writes at once on flush and when told to, and nothing when nothing waits', async () => {
    const { saver } = setUp();
    const write = succeeds();

    saver.flush();
    saver.change(write, false);
    saver.flush();
    expect(write).toHaveBeenCalledOnce();
    saver.change(write, true);
    expect(write).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('shows why a write fails until a later one succeeds', async () => {
    const { saver, last } = setUp();

    saver.change(rejects('QuotaExceededError'), true);
    await vi.runAllTimersAsync();
    expect(last()).toEqual({ kind: 'failed', reason: "the browser's storage is full" });

    saver.change(rejects('SecurityError'), false);
    expect(last()?.kind).toBe('failed');
    await vi.runAllTimersAsync();
    expect(last()).toEqual({ kind: 'failed', reason: 'the browser blocks storage for this page' });

    saver.change(succeeds(), true);
    await vi.runAllTimersAsync();
    expect(last()).toEqual({ kind: 'saved' });
  });

  it('takes a write that throws for a failed one', async () => {
    const { saver, last } = setUp();

    saver.change(() => {
      throw new Error('broken');
    }, true);
    await vi.runAllTimersAsync();

    expect(last()).toEqual({ kind: 'failed', reason: 'broken' });
  });

  it('reports only the latest write', async () => {
    const { saver, last } = setUp();
    let failFirst: (reason: Error) => void = () => undefined;

    saver.change(
      () =>
        new Promise((_, reject) => {
          failFirst = reject;
        }),
      true,
    );
    saver.change(succeeds(), true);
    await vi.runAllTimersAsync();
    failFirst(new Error('late'));
    await vi.runAllTimersAsync();

    expect(last()).toEqual({ kind: 'saved' });
  });
});
