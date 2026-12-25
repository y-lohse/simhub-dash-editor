// What the selected widget item passes to its widget, and what the widget has of its own.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { bindingResult } from '../live/item-inspection';
import type { LiveState } from '../live/live-state';
import { widgetValue } from '../live/received-values';
import type { DashboardFile } from '../model/dashboard';
import { receivedValues, type ReceivedValues } from '../model/received-values';
import { widgetFileNamed } from '../model/widget-files';
import { shownResult, type ShownResult } from './item-inspection';
import type { InspectedItem } from './use-item-inspection';

export interface ShownReceivedValues extends ReceivedValues {
  /** The widget file; undefined when the item names none that the dashboard has. */
  readonly file: DashboardFile | undefined;
  /** The widget's own values as last computed, by their place in its list. */
  readonly own: Readonly<Record<number, ShownResult>>;
}

interface Sampled {
  readonly key: string;
  /** The file name a formula gives; null without one. */
  readonly fileName: string | null;
  readonly own: ShownReceivedValues['own'];
}

export function useReceivedValues(
  inspected: InspectedItem | null,
  widgets: readonly DashboardFile[],
): {
  /** Null when no widget item is selected. */
  readonly received: ShownReceivedValues | null;
  readonly sample: (state: LiveState) => void;
} {
  const [sampled, setSampled] = useState<Sampled | null>(null);
  const now = sampled !== null && sampled.key === inspected?.key ? sampled : null;
  const item = inspected?.item.kind === 'WidgetItem' ? inspected.item : null;
  const computedName = item?.props.Bindings?.['FileName'] === undefined ? null : now?.fileName;
  const file = widgetFileNamed(widgets, computedName ?? item?.props.FileName);
  const values = useMemo(() => (item === null ? null : receivedValues(item, file)), [item, file]);
  const own = now?.own;

  // Read by the live loop's sample, so that an edit doesn't restart it.
  const current = useRef({ inspected, file, values });
  useEffect(() => {
    current.current = { inspected, file, values };
  }, [inspected, file, values]);
  const sample = useCallback((state: LiveState) => {
    const { inspected: source, file: shown, values: listed } = current.current;
    if (source === null || listed === null) return;
    const name = bindingResult(state, source.location, 'FileName')?.value;
    const results: Record<number, ShownResult> = {};
    for (const { declaredAt } of listed.received) {
      if (declaredAt === null || shown === undefined) continue;
      const computed = widgetValue(state, source.location, shown, declaredAt);
      if (computed === undefined) continue;
      const { value: result, failure } = computed;
      results[declaredAt] = shownResult({
        ...(failure === undefined ? { result } : {}),
        problems: failure === undefined ? [] : [failure.reason],
      });
    }
    const next: Sampled = {
      key: source.key,
      fileName: typeof name === 'string' ? name : null,
      own: results,
    };
    setSampled((previous) => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
  }, []);

  const received = useMemo(
    () => (values === null ? null : { ...values, file, own: own ?? {} }),
    [values, file, own],
  );
  return { received, sample };
}
