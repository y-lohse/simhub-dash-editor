import { Box, Text, TextInput } from '@mantine/core';
import {
  memo,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
} from 'react';
import { search } from '../formula/reference-search';
import {
  formatCodeItems,
  groupReferenceItems,
  itemSummary,
  referenceIndex,
  type Insertion,
  type ReferenceItem,
} from './reference-items';
import { ReferenceEntry, ReferenceText } from './ReferenceEntry';
import classes from './ReferencePanel.module.css';
import type { SetValues } from './test-values';
import type { ReferenceView } from './use-reference-view';

interface Props {
  items: readonly ReferenceItem[];
  view: ReferenceView;
  values: SetValues;
  /** Null when the formula cannot be changed. */
  onInsert: ((insertion: Insertion) => void) | null;
}

/** The functions, inputs and variables: searched, or browsed by purpose, and one entry of them. */
export const ReferencePanel = memo(function ReferencePanel({
  items,
  view,
  values,
  onInsert,
}: Props) {
  const { query, open, unknown, codes, scrollTop, scrolled, takeFocus } = view;
  const item = open === null ? undefined : items.find((one) => one.key === open);
  const inEntry = item !== undefined || unknown !== null;
  const searchField = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // What the keyboard goes to next; only after moving within the panel, so that looking a name up
  // leaves the cursor in the formula.
  const focusNext = useRef<'entry' | { row: string } | null>(null);
  // Typing stays ahead of the list.
  const listed = useDeferredValue(query);

  useLayoutEffect(() => {
    const element = body.current;
    if (element === null) return;
    element.scrollTop = scrollTop(inEntry ? 'entry' : 'list');
    const next = focusNext.current;
    focusNext.current = null;
    if (takeFocus()) element.querySelector<HTMLElement>('[data-row]')?.focus();
    else if (next === 'entry') element.querySelector('button')?.focus({ preventScroll: true });
    else if (next !== null) {
      element
        .querySelector<HTMLElement>(`[data-row="${CSS.escape(next.row)}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [open, unknown, inEntry, listed, codes, scrollTop, takeFocus]);

  const back = () => {
    if (open !== null) focusNext.current = { row: open };
    view.back();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.key.startsWith('Arrow')) return;
    const inField = event.target === searchField.current;
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    // In the field, left and right move its cursor; elsewhere no arrow may move the items.
    if (inField && !vertical) return;
    event.preventDefault();
    if (!vertical || inEntry) return;
    const rows = [...(body.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    const at = rows.findIndex((row) => row === event.target);
    const to = event.key === 'ArrowDown' ? at + 1 : at - 1;
    if (to < 0) searchField.current?.focus();
    else rows[to]?.focus();
  };

  return (
    <Box onKeyDown={onKeyDown} style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <TextInput
        ref={searchField}
        size="xs"
        px="sm"
        py={4}
        aria-label="Search the reference"
        placeholder="Search functions and inputs"
        value={query}
        onChange={(event) => {
          view.search(event.currentTarget.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          const first = body.current?.querySelector<HTMLElement>('[data-row]');
          if (!inEntry && listed === query && query.trim() !== '') first?.click();
        }}
      />
      {/* Another element for an entry, so that neither takes the other's scroll position. */}
      <div
        key={inEntry ? 'entry' : 'list'}
        ref={body}
        style={{ flex: 1, minHeight: 0, overflow: 'auto' }}
        onScroll={(event) => {
          scrolled(inEntry ? 'entry' : 'list', event.currentTarget.scrollTop);
        }}
      >
        {item !== undefined ? (
          <ReferenceEntry item={item} values={values} onInsert={onInsert} onBack={back} />
        ) : unknown !== null ? (
          <Box px="sm">
            <button type="button" className={classes['row']} onClick={back}>
              ‹ Back
            </button>
            <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
              The reference has no entry for “{unknown}”.
            </Text>
          </Box>
        ) : (
          <List
            items={items}
            query={listed}
            codes={codes}
            onBack={view.back}
            expanded={view.expanded}
            onToggle={view.toggle}
            onOpen={(opened) => {
              focusNext.current = 'entry';
              view.show(opened.key, opened.name);
            }}
          />
        )}
      </div>
    </Box>
  );
});

function List({
  items,
  query,
  codes,
  onBack,
  expanded,
  onToggle,
  onOpen,
}: {
  items: readonly ReferenceItem[];
  query: string;
  codes: ReferenceView['codes'];
  onBack: () => void;
  expanded: ReadonlySet<string>;
  onToggle: (group: string) => void;
  onOpen: (item: ReferenceItem) => void;
}) {
  const index = useMemo(() => referenceIndex(items), [items]);
  const groups = useMemo(() => groupReferenceItems(items), [items]);
  const found = useMemo(() => search(index, query), [index, query]);
  const row = (item: ReferenceItem) => (
    <li key={item.key}>
      <button
        type="button"
        className={classes['row']}
        data-row={item.key}
        onClick={() => {
          onOpen(item);
        }}
      >
        <div className={classes['name']}>{item.name}</div>
        <div className={classes['summary']}>
          <ReferenceText text={itemSummary(item)} />
        </div>
      </button>
    </li>
  );
  const rows = (label: string, members: readonly ReferenceItem[]) => (
    <ul aria-label={label} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {members.map(row)}
    </ul>
  );

  if (codes !== null) {
    const title = codes.of === null ? 'Format codes' : `Format codes for ${codes.of}s`;
    return (
      <>
        <button type="button" className={classes['row']} onClick={onBack}>
          ‹ Back
        </button>
        <Text component="h3" size="xs" fw={600} px="sm" m={0}>
          {title}
        </Text>
        {rows(title, formatCodeItems(items, codes.of))}
      </>
    );
  }
  if (query.trim() !== '') {
    return found.length === 0 ? (
      <Text size="xs" px="sm" role="status">
        Nothing found for “{query}”.
      </Text>
    ) : (
      rows('Search results', found)
    );
  }
  return groups.map((group) => {
    const isOpen = expanded.has(group.name);
    return (
      <div key={group.name}>
        <button
          type="button"
          className={classes['group']}
          data-row={group.name}
          aria-expanded={isOpen}
          onClick={() => {
            onToggle(group.name);
          }}
        >
          {isOpen ? '▾' : '▸'} {group.name}
        </button>
        {isOpen && rows(group.name, group.items)}
      </div>
    );
  });
}
