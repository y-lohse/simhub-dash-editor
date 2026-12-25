import { Group, Select, Text } from '@mantine/core';
import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isLibraryImage } from '../model/button-item';
import { addImages, imageInFile, listImages, type DashboardImage } from '../model/edit-images';
import { ImagesContext } from './images-context';
import { ImageThumbnail } from './ImageThumbnail';
import type { Edit } from './open-document';
import { readPictures } from './read-pictures';

interface Props {
  id: string;
  label: string;
  /** The dashboard file of the item: it gets a copy of an image it does not hold yet. */
  fileName: string;
  /** The image's name; empty when there is none. */
  text: string;
  /**
   * Null takes the image away. `prepare` puts the image into the file, and belongs to the same
   * undo step as the choice.
   */
  onChoose: (name: string | null, prepare?: Edit) => void;
  placeholder: string;
}

const NONE = 'none';
const ADD = 'add';
const MISSING = 'missing';
const PREFIX = 'image:';

/** One of the dashboard's images, each shown with a thumbnail, or a new one. */
export function ImageField({ id, label, fileName, text, onChoose, placeholder }: Props) {
  const source = useContext(ImagesContext);
  // Picking a file takes a while, in which the images may change.
  const latest = useRef(source);
  useLayoutEffect(() => {
    latest.current = source;
  }, [source]);
  const input = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState(false);
  const [messages, setMessages] = useState<readonly string[]>([]);
  const images = useMemo(() => (source === null ? [] : listImages(source)), [source]);
  // SimHub writes "None" for no image.
  const chosen =
    text === '' || (text === 'None' && !images.some(({ name }) => name === text)) ? null : text;
  const own = images.findIndex((image) => image.name === chosen && image.files.includes(fileName));
  const missing = chosen !== null && own < 0;
  const fromSimHub = missing && isLibraryImage(chosen);
  const labelOf = (image: DashboardImage) =>
    image.ambiguous ? `${image.name} — ${image.fileName}` : image.name;
  const thumbnail = (image: DashboardImage) => (
    <ImageThumbnail bytes={image.bytes} extension={image.extension} width={28} height={20} />
  );
  const shown = images[own];
  const imageOf = (value: string) =>
    value.startsWith(PREFIX) ? images[Number(value.slice(PREFIX.length))] : undefined;

  const add = async (files: readonly File[]) => {
    const read = await readPictures(files);
    setMessages(read.messages);
    const current = latest.current;
    if (current === null || read.images.length === 0) return;
    const [name] = addImages(current, fileName, read.images).names;
    if (name === undefined) return;
    onChoose(name, (edited) => addImages(edited, fileName, read.images).dashboardPackage);
  };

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
          ...(images.length === 0
            ? [{ value: 'empty', label: 'This dashboard has no images', disabled: true }]
            : []),
          ...images.map((image, index) => ({
            value: `${PREFIX}${String(index)}`,
            label: labelOf(image),
          })),
          ...(missing ? [{ value: MISSING, label: chosen }] : []),
          { value: ADD, label: 'Add image…' },
        ]}
        value={
          chosen === null
            ? text === ''
              ? null
              : NONE
            : missing
              ? MISSING
              : `${PREFIX}${String(own)}`
        }
        leftSection={shown === undefined ? null : thumbnail(shown)}
        leftSectionWidth={shown === undefined ? undefined : 36}
        renderOption={({ option }) => {
          const image = imageOf(option.value);
          return (
            <Group gap="xs" wrap="nowrap">
              {image !== undefined && thumbnail(image)}
              <Text size="xs" style={{ overflowWrap: 'anywhere' }}>
                {option.label}
              </Text>
            </Group>
          );
        }}
        dropdownOpened={opened}
        onDropdownOpen={() => {
          setOpened(true);
        }}
        onDropdownClose={() => {
          setOpened(false);
        }}
        onChange={(value) => {
          if (value === null || value === MISSING) return;
          setMessages([]);
          if (value === ADD) {
            input.current?.click();
            return;
          }
          if (value === NONE) {
            onChoose(null);
            return;
          }
          const image = imageOf(value);
          if (source === null || image === undefined) return;
          const { name } = imageInFile(source, fileName, image);
          onChoose(name, (current) => imageInFile(current, fileName, image).dashboardPackage);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !opened) return;
          // The canvas has its own use for Esc.
          event.preventDefault();
          event.stopPropagation();
          setOpened(false);
        }}
      />
      <input
        ref={input}
        type="file"
        accept=".png,.jpg,.jpeg,.svg"
        aria-label={`Add a file to ${label.toLowerCase()}`}
        hidden
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          // Reset so that choosing the same file again still fires a change.
          event.currentTarget.value = '';
          void add(files);
        }}
      />
      {messages.map((message) => (
        <Text key={message} size="xs" c="yellow" role="alert" style={{ overflowWrap: 'anywhere' }}>
          {message}
        </Text>
      ))}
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
