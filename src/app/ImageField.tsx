import { Group, Image, Select, Text } from '@mantine/core';
import { useCallback, useContext, useState } from 'react';
import { isLibraryImage } from '../model/button-item';
import type { DashboardFile } from '../model/dashboard';
import { ImagesContext } from './images-context';

interface Props {
  id: string;
  label: string;
  /** The dashboard file of the item: each has its own images. */
  fileName: string;
  /** The image's name; empty when there is none. */
  text: string;
  /** Null takes the image away. */
  onChoose: (name: string | null) => void;
  placeholder: string;
}

const NONE = 'none';
const option = (name: string) => `image:${name}`;

/** One of the dashboard's images, each shown with a thumbnail. */
export function ImageField({ id, label, fileName, text, onChoose, placeholder }: Props) {
  const source = useContext(ImagesContext);
  const file =
    source === null
      ? undefined
      : [source.main, ...source.widgets].find((candidate) => candidate.fileName === fileName);
  const [opened, setOpened] = useState(false);
  const names = (file?.dashboard.Images ?? []).flatMap(({ Name }) =>
    Name === undefined ? [] : [Name],
  );
  // SimHub writes "None" for no image.
  const chosen = text === '' || (text === 'None' && !names.includes(text)) ? null : text;
  const missing = chosen !== null && !names.includes(chosen);
  const fromSimHub = missing && isLibraryImage(chosen);
  return (
    <>
      <Select
        id={id}
        size="xs"
        aria-label={label}
        allowDeselect={false}
        placeholder={placeholder}
        data={[
          { value: NONE, label: 'No image' },
          ...(names.length === 0
            ? [{ value: 'empty', label: 'This dashboard has no images', disabled: true }]
            : []),
          ...[...names, ...(missing ? [chosen] : [])].map((name) => ({
            value: option(name),
            label: name,
          })),
        ]}
        value={chosen === null ? (text === '' ? null : NONE) : option(chosen)}
        leftSection={
          file === undefined || chosen === null || missing ? null : (
            <Thumbnail file={file} name={chosen} />
          )
        }
        leftSectionWidth={chosen === null || missing ? undefined : 36}
        renderOption={({ option: { label: name } }) => (
          <Group gap="xs" wrap="nowrap">
            {file !== undefined && names.includes(name) && <Thumbnail file={file} name={name} />}
            <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
              {name}
            </Text>
          </Group>
        )}
        dropdownOpened={opened}
        onDropdownOpen={() => {
          setOpened(true);
        }}
        onDropdownClose={() => {
          setOpened(false);
        }}
        onChange={(value) => {
          if (value === null) return;
          onChoose(value === NONE ? null : value.slice(option('').length));
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !opened) return;
          // The canvas has its own use for Esc.
          event.preventDefault();
          event.stopPropagation();
          setOpened(false);
        }}
      />
      {fromSimHub && (
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          This image comes with SimHub and is not in the dashboard, so it cannot be shown here.
        </Text>
      )}
      {missing && !fromSimHub && (
        <Text size="xs" c="yellow" style={{ overflowWrap: 'anywhere' }}>
          The dashboard has no image called “{chosen}”.
        </Text>
      )}
    </>
  );
}

/** A small picture of one of the file's images; empty when the file does not hold it. */
function Thumbnail({ file, name }: { file: DashboardFile; name: string }) {
  const extension = file.dashboard.Images?.find(({ Name }) => Name === name)?.Extension ?? '';
  const bytes = file.images?.find(({ path }) => path === `${name}${extension}`)?.bytes;
  // A ref's cleanup releases the address with the element.
  const show = useCallback(
    (element: HTMLImageElement | null) => {
      if (element === null || bytes === undefined) return undefined;
      // Without its type an SVG is not shown.
      const type = extension.toLowerCase() === '.svg' ? 'image/svg+xml' : '';
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
      element.src = url;
      return () => {
        URL.revokeObjectURL(url);
      };
    },
    [bytes, extension],
  );
  return (
    <Image ref={show} alt="" w={28} h={20} fit="contain" bg="gray.6" style={{ flexShrink: 0 }} />
  );
}
