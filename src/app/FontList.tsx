import { Box, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { useElementSize, useMergedRef } from '@mantine/hooks';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { KINDS, sampleUrl, type CatalogueFont } from './google-fonts';
import { useSampleFont } from './sample-fonts';

interface Props {
  fonts: readonly CatalogueFont[];
  /** The families of the dashboard, lowercased. */
  held: ReadonlySet<string>;
  onPick: (font: CatalogueFont) => void;
}

const ALL = 'all';
const ROW = 60;

/**
 * The families to choose from. The search box keeps the focus and moves the active row, and only
 * the rows in view exist, as there are about 2,000.
 */
export function FontList({ fonts, held, onPick }: Props) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<string>(ALL);
  const [active, setActive] = useState(0);
  const [scrolled, setScrolled] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const { ref: sized, height } = useElementSize();
  const viewportRef = useMergedRef(viewport, sized);
  const found = useMemo(() => foundFonts(fonts, search, kind), [fonts, search, kind]);

  const top = Math.max(0, Math.min(scrolled, found.length * ROW - height));
  const first = Math.floor(top / ROW);
  const shown = found.slice(first, Math.ceil((top + height) / ROW));
  const activeShown = active >= first && active < first + shown.length;

  const restart = () => {
    setActive(0);
    viewport.current?.scrollTo(0, 0);
  };
  const activate = (index: number) => {
    const next = Math.max(0, Math.min(found.length - 1, index));
    setActive(next);
    const element = viewport.current;
    if (element === null) return;
    if (next * ROW < element.scrollTop) element.scrollTop = next * ROW;
    const below = (next + 1) * ROW - element.clientHeight;
    if (below > element.scrollTop) element.scrollTop = below;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const page = Math.max(1, Math.floor(height / ROW) - 1);
    const steps: Partial<Record<string, number>> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: page,
      PageUp: -page,
    };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      activate(active + step);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const font = found[active];
      if (font !== undefined) onPick(font);
    }
  };

  return (
    <Stack gap="xs">
      <Group gap="xs" align="flex-end">
        <TextInput
          label="Search"
          // The list comes after the dialog opened, which is too late for its own focus.
          autoFocus
          autoComplete="off"
          spellCheck={false}
          style={{ flex: '2 1 160px' }}
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            restart();
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded
          aria-autocomplete="list"
          aria-controls={`${id}-list`}
          aria-activedescendant={activeShown ? `${id}-${String(active)}` : undefined}
        />
        <Select
          label="Kind"
          allowDeselect={false}
          style={{ flex: '1 1 120px' }}
          data={[
            { value: ALL, label: 'All kinds' },
            ...Object.entries(KINDS).map(([value, label]) => ({ value, label })),
          ]}
          value={kind}
          onChange={(value) => {
            setKind(value ?? ALL);
            restart();
          }}
        />
      </Group>
      <Text size="xs" c="dimmed" role="status">
        {found.length === 0
          ? 'No font matches.'
          : `${found.length.toLocaleString('en')} ${found.length === 1 ? 'font' : 'fonts'}`}
      </Text>
      <Box
        ref={viewportRef}
        id={`${id}-list`}
        role="listbox"
        aria-label="Fonts"
        // The search box has the keys.
        tabIndex={-1}
        h="min(420px, 45vh)"
        style={{ overflowY: 'auto', overscrollBehavior: 'contain' }}
        onScroll={(event) => {
          setScrolled(event.currentTarget.scrollTop);
        }}
      >
        <Box role="presentation" h={found.length * ROW} pos="relative">
          {shown.map((font, i) => (
            <FontRow
              key={font.id}
              id={`${id}-${String(first + i)}`}
              font={font}
              index={first + i}
              count={found.length}
              active={first + i === active}
              held={held.has(font.family.toLowerCase())}
              onPick={onPick}
            />
          ))}
        </Box>
      </Box>
    </Stack>
  );
}

/** Those of the kind with every word searched for in their name; names starting with it first. */
export function foundFonts(
  fonts: readonly CatalogueFont[],
  search: string,
  kind: string,
): readonly CatalogueFont[] {
  const wanted = search.trim().toLowerCase();
  const words = wanted.split(/\s+/);
  const matching = fonts.filter((font) => {
    const family = font.family.toLowerCase();
    return (kind === ALL || font.kind === kind) && words.every((word) => family.includes(word));
  });
  const starts = (font: CatalogueFont) => font.family.toLowerCase().startsWith(wanted);
  return [...matching.filter(starts), ...matching.filter((font) => !starts(font))];
}

function FontRow({
  id,
  font,
  index,
  count,
  active,
  held,
  onPick,
}: {
  id: string;
  font: CatalogueFont;
  index: number;
  count: number;
  active: boolean;
  held: boolean;
  onPick: (font: CatalogueFont) => void;
}) {
  return (
    <Box
      id={id}
      role="option"
      aria-selected={active}
      aria-setsize={count}
      aria-posinset={index + 1}
      aria-label={[font.family, KINDS[font.kind], held ? 'in this dashboard' : null]
        .filter((part) => part !== null)
        .join(', ')}
      px="xs"
      py={4}
      bg={active ? 'var(--mantine-primary-color-light)' : undefined}
      style={{
        position: 'absolute',
        top: index * ROW,
        left: 0,
        right: 0,
        height: ROW,
        overflow: 'hidden',
        cursor: 'pointer',
      }}
      // The focus stays in the search box.
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => {
        onPick(font);
      }}
    >
      <Group gap="xs" wrap="nowrap" justify="space-between">
        <Text size="xs" c="dimmed" truncate>
          {font.family}
        </Text>
        <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
          {held ? 'In this dashboard' : KINDS[font.kind]}
        </Text>
      </Group>
      <FontSample font={font} size={22} text={`${font.family} 0123456789`} />
    </Box>
  );
}

/** `text` in the font itself, once that is loaded. */
export function FontSample({
  font,
  size,
  text,
}: {
  font: CatalogueFont;
  size: number;
  text: string;
}) {
  const { family, failed } = useSampleFont(sampleUrl(font));
  return (
    <Text
      data-sample={family === null ? (failed ? 'failed' : 'waiting') : 'loaded'}
      lh={1.4}
      fz={size}
      truncate
      c={family === null ? 'dimmed' : undefined}
      ff={family === null ? undefined : `"${family}"`}
    >
      {failed ? <Text span size="xs">{`No preview`}</Text> : text}
    </Text>
  );
}
