import { useRef } from 'react';
import type { DashboardFile } from '../model/dashboard';
import {
  setDashboardSetting,
  type DashboardSettingKey,
  type DashboardSettings,
} from '../model/dashboard-settings';
import { updateFile } from '../model/edit-dashboard';
import type { Gesture } from './history';
import type { OnEdit } from './use-setting-edit';

/** As `SettingEdit`, for one setting of a dashboard file. */
export interface DashboardEdit<Value> {
  readonly start: () => void;
  readonly write: (value: Value) => void;
  readonly restore: () => void;
}

export function useDashboardEdit<K extends DashboardSettingKey>(
  fileName: string,
  key: K,
  onEdit: OnEdit,
): DashboardEdit<DashboardSettings[K]> {
  const session = useRef<{ gesture: Gesture; before: DashboardFile | null }>({
    gesture: Symbol(),
    before: null,
  });
  return {
    start: () => {
      session.current = { gesture: Symbol(), before: null };
    },
    write: (value) => {
      const started = session.current;
      onEdit((current) => {
        const next = setDashboardSetting(current, fileName, key, value);
        if (next !== current) {
          started.before ??=
            [current.main, ...current.widgets].find((file) => file.fileName === fileName) ?? null;
        }
        return next;
      }, started.gesture);
    },
    restore: () => {
      const started = session.current;
      onEdit(
        (current) => updateFile(current, fileName, (file) => started.before ?? file),
        started.gesture,
      );
    },
  };
}
