// Whose settings the Properties tab shows when no item or variable has it: those of the row picked
// in the list of screens, else of the shown screen. What the user changes in a screen's, and what the
// live frame says about it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LiveState } from '../live/live-state';
import { overlayShowing, screenFormulaResult } from '../live/screen-choice';
import type { DashboardFile, DashboardPackage, Screen } from '../model/dashboard';
import { renameScreen, updateFile } from '../model/edit-dashboard';
import { fileIdentity, fileWithIdentity } from '../model/file-identity';
import { indexOfScreen, screenIdentity } from '../model/screen-identity';
import {
  setAllowOverlays,
  setAttachedLayer,
  setScreenBackgroundColor,
  setScreenBackgroundImage,
  setScreenExpression,
  setScreenKind,
  setScreenLimit,
  setScreenRole,
  type LayerKind,
  type ScreenFormulaKey,
  type ScreenKind,
  type ScreenLimitKey,
  type ScreenRole,
} from '../model/screen-settings';
import type { Gesture } from './history';
import { shownResult, type ShownResult } from './item-inspection';
import type { Edit } from './open-document';
import { screenLabel } from './ScreenList';
import { sameTarget, settingsTarget, type SettingsTarget } from './settings-target';
import type { ScreenRef } from './shown-screen';
import { isTextField } from './text-field';
import { useKeyDown } from './use-key-down';
import type { OnEdit } from './use-setting-edit';

/** A screen formula's last computation; `held` says whether it was above zero. */
export interface ScreenFormulaValue {
  readonly shown: ShownResult;
  readonly held: boolean;
}

/** What the last sampled frame says about the screen. */
export interface ScreenStatus {
  readonly enabled: ScreenFormulaValue | null;
  readonly trigger: ScreenFormulaValue | null;
  /** For an overlay of the main file. */
  readonly showing: boolean;
}

export interface InspectedScreen {
  readonly file: DashboardFile;
  readonly screenIndex: number;
  readonly screen: Screen;
  readonly identity: string;
  /** The formula the editor has open. */
  readonly formula: ScreenFormulaKey | null;
  /** Null until a frame was sampled, or when the file's formulas are not being computed. */
  readonly status: ScreenStatus | null;
}

interface Visit {
  gesture: Gesture;
  /** The file before the visit's first change; null until there is one. */
  before: DashboardFile | null;
}

export interface ScreenSettingsActions {
  readonly rename: (name: string) => void;
  readonly setKind: (kind: ScreenKind) => void;
  readonly setRole: (role: ScreenRole, on: boolean) => void;
  readonly setAllowOverlays: (on: boolean) => void;
  readonly setLayer: (layer: LayerKind, screenIndex: number | null) => void;
  /** `prepare` puts the image into the file first, in the same undo step. */
  readonly setImage: (name: string | null, prepare?: Edit) => void;
  /** As `DashboardEdit`: the changes from `start` on are one undo step. */
  readonly colour: {
    readonly start: () => void;
    readonly write: (color: string) => void;
    readonly restore: () => void;
  };
  /** As `colour`, for the two limits of the update rate. */
  readonly limits: {
    readonly start: () => void;
    readonly write: (key: ScreenLimitKey, value: number) => void;
    readonly restore: () => void;
  };
  readonly openFormula: (key: ScreenFormulaKey) => void;
  readonly write: (text: string, gesture?: Gesture) => void;
  readonly removeFormula: () => void;
  readonly closeFormula: () => void;
}

interface OpenFormula {
  readonly key: ScreenFormulaKey;
  /** Every change typed in one opening of the formula is one undo step. */
  readonly gesture: Gesture;
  /** The screen had no such key when it opened. */
  readonly added: boolean;
}

interface Opened {
  /** The file, as `fileIdentity` gives it, so that the settings stay when it is renamed. */
  readonly file: string;
  /** The screen, as `screenIdentity` gives it; null for the file's own settings. */
  readonly identity: string | null;
  readonly formula: OpenFormula | null;
}

interface Options {
  dashboardPackage: DashboardPackage;
  /** The screen on the canvas. */
  shown: ScreenRef;
  /** `SelectionControl.picks`: selecting an item leaves the settings. */
  itemPicks: number;
  preview: boolean;
  onEdit: OnEdit;
}

export function useScreenSettings({
  dashboardPackage,
  shown: { fileName: shownFileName, screenIndex: shownIndex },
  itemPicks,
  preview,
  onEdit,
}: Options) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [seenPicks, setSeenPicks] = useState(itemPicks);
  if (seenPicks !== itemPicks) {
    setSeenPicks(itemPicks);
    setOpened(null);
  }
  const openedTarget = useMemo(
    () => (opened === null ? null : targetOf(dashboardPackage, opened)),
    [dashboardPackage, opened],
  );
  const shownTarget = useMemo(() => {
    const of = fileNamed(dashboardPackage, shownFileName);
    return of === undefined ? null : settingsTarget(dashboardPackage, of, shownIndex);
  }, [dashboardPackage, shownFileName, shownIndex]);
  // The settings of what was deleted come back with undo; meanwhile the shown screen's stand there.
  const picked = openedTarget !== null;
  const target = openedTarget ?? shownTarget;
  const file = target?.file;
  const screenIndex = target?.screenIndex ?? -1;
  const screen = file?.dashboard.Screens?.[screenIndex];
  const identity = screen === undefined ? null : screenIdentity(screen, screenIndex);
  const formula = picked ? (opened?.formula ?? null) : null;
  // Shown until the next action, edit or undo.
  const [notice, setNotice] = useState<{ version: DashboardPackage; text: string } | null>(null);

  // A widget file's formulas are computed only while it is on the canvas.
  const computed =
    file !== undefined &&
    (file === dashboardPackage.main || file.fileName === shownFileName) &&
    screen !== undefined;
  // Read by the live loop's sample, so that an edit doesn't restart it.
  const current = useRef({ file, screenIndex, identity, computed });
  useEffect(() => {
    current.current = { file, screenIndex, identity, computed };
  }, [file, screenIndex, identity, computed]);
  const [sampled, setSampled] = useState<{ identity: string; status: ScreenStatus } | null>(null);
  const sample = useCallback((state: LiveState) => {
    const {
      file: of,
      screenIndex: index,
      identity: sampledScreen,
      computed: live,
    } = current.current;
    if (of === undefined || !live || sampledScreen === null) return;
    const value = (key: ScreenFormulaKey): ScreenFormulaValue | null => {
      const found = screenFormulaResult(state, of, index, key);
      return found === null
        ? null // A screen formula sets no property, so only its result is shown.
        : {
            shown: shownResult({ ...found, value: undefined }),
            held: found.value === true,
          };
    };
    const next = {
      identity: sampledScreen,
      status: {
        enabled: value('ScreenEnabledExpression'),
        trigger: value('OverlayTriggerExpression'),
        showing: overlayShowing(state, of, index),
      },
    };
    setSampled((previous) =>
      previous !== null && JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
    );
  }, []);

  const close = useCallback(() => {
    setOpened(null);
  }, []);
  /** Shows the settings of a screen, or with `screenIndex` null those of the file. */
  const open = useCallback(
    (fileName: string, index: number | null) => {
      const of = fileNamed(dashboardPackage, fileName);
      if (of === undefined) return;
      const next = {
        file: fileIdentity(of),
        identity: index === null ? null : screenIdentity(of.dashboard.Screens?.[index], index),
      };
      setOpened((previous) =>
        previous?.file === next.file && previous.identity === next.identity
          ? previous
          : { ...next, formula: null },
      );
    },
    [dashboardPackage],
  );

  // Without them the shown screen's settings stand there, so closing those would change nothing.
  const escCloses = picked && (formula !== null || !sameTarget(openedTarget, shownTarget));
  useKeyDown(
    (event) => {
      if (!picked || preview || event.key !== 'Escape') return;
      if (event.defaultPrevented || isTextField(event.target)) return;
      // Its own Esc closes it.
      if (document.querySelector('[role="menu"], [role="dialog"]') !== null) return;
      // One Esc, one level: it must not leave the opened widget too.
      if (escCloses) event.preventDefault();
      setOpened(null);
    },
    { capture: true },
  );

  const formulaKey = formula?.key ?? null;
  const inspected = useMemo((): InspectedScreen | null => {
    if (file === undefined || screen === undefined || identity === null) return null;
    return {
      file,
      screenIndex,
      screen,
      identity,
      formula: formulaKey,
      status: computed && sampled?.identity === identity ? sampled.status : null,
    };
  }, [file, screenIndex, screen, identity, formulaKey, computed, sampled]);

  const actions = useScreenSettingsActions({
    dashboardPackage,
    file,
    identity,
    formula,
    picked,
    setOpened,
    setNotice,
    onEdit,
  });

  return {
    /** Whose settings to show: what was picked in the list, else the shown screen. */
    target,
    /** The screen among them; null for a file's settings alone. */
    inspected,
    /** Whether they were picked, so that they take the place of what is selected. */
    picked,
    /** Whether Esc closes them, rather than going on to its next use. */
    escCloses,
    actions,
    open,
    close,
    sample,
    notice: notice?.version === dashboardPackage && !preview ? notice.text : null,
    dismiss: useCallback(() => {
      setNotice(null);
    }, []),
  };
}

function targetOf(dashboardPackage: DashboardPackage, opened: Opened): SettingsTarget | null {
  const file = fileWithIdentity(dashboardPackage, opened.file);
  if (file === undefined) return null;
  if (opened.identity === null) return settingsTarget(dashboardPackage, file, null);
  const index = indexOfScreen(file.dashboard.Screens ?? [], opened.identity);
  return index < 0 ? null : settingsTarget(dashboardPackage, file, index);
}

const fileNamed = ({ main, widgets }: DashboardPackage, fileName: string) =>
  [main, ...widgets].find((file) => file.fileName === fileName);

function useScreenSettingsActions({
  dashboardPackage,
  file,
  identity: screen,
  formula,
  picked,
  setOpened,
  setNotice,
  onEdit,
}: {
  dashboardPackage: DashboardPackage;
  /** The screen's file, and the screen's identity; both missing without a screen. */
  file: DashboardFile | undefined;
  identity: string | null;
  formula: OpenFormula | null;
  /** Whether the settings stay with the screen already. */
  picked: boolean;
  setOpened: (update: (previous: Opened | null) => Opened | null) => void;
  setNotice: (notice: { version: DashboardPackage; text: string } | null) => void;
  onEdit: OnEdit;
}): ScreenSettingsActions {
  const colour = useRef<Visit>({ gesture: Symbol(), before: null });
  // One for both limits: only one field has the focus.
  const limit = useRef<Visit>({ gesture: Symbol(), before: null });
  const fileName = file?.fileName ?? '';
  const fileKey = file === undefined ? '' : fileIdentity(file);
  // The same object until something it acts on changes, for the memoised panel.
  return useMemo((): ScreenSettingsActions => {
    const identity = screen ?? '';
    const indexIn = (current: DashboardPackage) => {
      const file = [current.main, ...current.widgets].find((one) => one.fileName === fileName);
      return indexOfScreen(file?.dashboard.Screens ?? [], identity);
    };
    // From the first change on they stay with the screen, whatever the canvas shows.
    const pick = () => {
      if (!picked) setOpened(() => ({ file: fileKey, identity, formula: null }));
    };
    /** An edit of the screen, wherever it is by the time the edit applies. */
    const edit = (
      change: (current: DashboardPackage, index: number) => DashboardPackage,
      gesture?: Gesture,
    ) => {
      pick();
      onEdit((current) => {
        const index = indexIn(current);
        return index < 0 ? current : change(current, index);
      }, gesture);
    };
    /** An edit of the screen that is part of a visit to one of its fields. */
    const visited = (
      visit: Visit,
      change: (current: DashboardPackage, index: number) => DashboardPackage,
    ) => {
      edit((current, index) => {
        const next = change(current, index);
        if (next !== current) {
          visit.before ??=
            [current.main, ...current.widgets].find((file) => file.fileName === fileName) ?? null;
        }
        return next;
      }, visit.gesture);
    };
    const restored = (visit: Visit) => {
      onEdit(
        (current) => updateFile(current, fileName, (file) => visit.before ?? file),
        visit.gesture,
      );
    };
    const newVisit = (): Visit => ({ gesture: Symbol(), before: null });
    const writeFormula = (text: string, gesture?: Gesture) => {
      if (formula === null) return;
      // A formula added and emptied again leaves nothing behind.
      const value = formula.added && text === '' ? null : text;
      edit((current, index) => {
        return setScreenExpression(current, fileName, index, formula.key, value);
      }, gesture ?? formula.gesture);
    };

    return {
      rename: (name) => {
        edit((current, index) => renameScreen(current, fileName, index, name));
      },
      setKind: (kind) => {
        const index = indexIn(dashboardPackage);
        if (index < 0) return;
        pick();
        const change = setScreenKind(dashboardPackage, fileName, index, kind);
        const after = change.dashboardPackage;
        // Worked out once, so that the notice names the version the edit makes.
        onEdit((current) => (current === dashboardPackage ? after : current));
        const text = detachedNotice(change, fileName, index);
        setNotice(text === null ? null : { version: after, text });
      },
      setRole: (role, on) => {
        edit((current, index) => setScreenRole(current, fileName, index, role, on));
      },
      setAllowOverlays: (on) => {
        edit((current, index) => setAllowOverlays(current, fileName, index, on));
      },
      setLayer: (layer, screenIndex) => {
        const newId = crypto.randomUUID();
        edit((current, index) =>
          setAttachedLayer(current, fileName, index, layer, screenIndex, newId),
        );
      },
      setImage: (name, prepare) => {
        edit((current, index) =>
          setScreenBackgroundImage(prepare?.(current) ?? current, fileName, index, name),
        );
      },
      colour: {
        start: () => {
          colour.current = newVisit();
        },
        write: (color) => {
          visited(colour.current, (current, index) =>
            setScreenBackgroundColor(current, fileName, index, color),
          );
        },
        restore: () => {
          restored(colour.current);
        },
      },
      limits: {
        start: () => {
          limit.current = newVisit();
        },
        write: (key, value) => {
          visited(limit.current, (current, index) =>
            setScreenLimit(current, fileName, index, key, value),
          );
        },
        restore: () => {
          restored(limit.current);
        },
      },
      openFormula: (key) => {
        if (formula?.key === key) return;
        const screens = fileNamed(dashboardPackage, fileName)?.dashboard.Screens;
        const added = screens?.[indexIn(dashboardPackage)]?.[key] === undefined;
        // The settings stay with the screen from here on, also those not picked in the list.
        setOpened(() => ({
          file: fileKey,
          identity,
          formula: { key, gesture: Symbol(), added },
        }));
      },
      write: writeFormula,
      removeFormula: () => {
        writeFormula('');
        setOpened((previous) => (previous === null ? previous : { ...previous, formula: null }));
      },
      closeFormula: () => {
        setOpened((previous) => (previous === null ? previous : { ...previous, formula: null }));
      },
    };
  }, [dashboardPackage, fileName, fileKey, screen, formula, picked, setOpened, setNotice, onEdit]);
}

/** The screens that no longer use the screen whose kind changed. */
function detachedNotice(
  { dashboardPackage, detached }: ReturnType<typeof setScreenKind>,
  fileName: string,
  screenIndex: number,
): string | null {
  if (detached.length === 0) return null;
  const file = [dashboardPackage.main, ...dashboardPackage.widgets].find(
    (one) => one.fileName === fileName,
  );
  const name = (index: number) => screenLabel(file?.dashboard.Screens?.[index]?.Name, index);
  const users = detached.map(
    ({ screenIndex: user, layer }) => `${name(user)} (as its ${layer} screen)`,
  );
  return `“${name(screenIndex)}” is no longer used by ${users.join(', ')}. Undo brings that back.`;
}
