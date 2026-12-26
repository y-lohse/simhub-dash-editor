import { ActionIcon, Alert, Box, Button, Group, Menu, Stack, Text } from '@mantine/core';
import { memo, useMemo, useRef, useState } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import {
  addImages,
  deleteImage,
  findImage,
  listImages,
  renameImage,
  replaceImage,
  type DashboardImage,
  type ImageId,
} from '../model/edit-images';
import { DeleteInUseDialog } from './DeleteInUseDialog';
import { droppedImages } from './dropped-files';
import { fileSize, usesLabel } from './file-summary';
import { FontsSection } from './FontsSection';
import { ImageThumbnail } from './ImageThumbnail';
import { readPictures } from './read-pictures';
import { RenameField } from './RenameField';
import type { OnEdit } from './use-setting-edit';

const ACCEPT = '.png,.jpg,.jpeg,.svg';

interface Props {
  dashboardPackage: DashboardPackage;
  onEdit: OnEdit;
}

/**
 * The dashboard's images and fonts, and what can be done with them. Memoised: the editor renders at every
 * frame of the live loop, and this has no part in it.
 */
export const ImagesTab = memo(function ImagesTab({ dashboardPackage, onEdit }: Props) {
  const images = useMemo(() => listImages(dashboardPackage), [dashboardPackage]);
  const [messages, setMessages] = useState<readonly string[]>([]);
  const [renaming, setRenaming] = useState<ImageId | null>(null);
  const [deleting, setDeleting] = useState<ImageId | null>(null);
  const [addingFont, setAddingFont] = useState(false);
  const adding = useRef<HTMLInputElement>(null);
  const replacing = useRef<HTMLInputElement>(null);
  const replaced = useRef<ImageId | null>(null);
  const actions = useRef(new Map<string, HTMLButtonElement>());

  const add = async (files: readonly File[]) => {
    const read = await readPictures(files);
    setMessages(read.messages);
    if (read.images.length === 0) return;
    // Into the dashboard's own file: a widget gets a copy when it uses one.
    onEdit((current) => addImages(current, current.main.fileName, read.images).dashboardPackage);
  };
  const replace = async (id: ImageId, file: File) => {
    const read = await readPictures([file]);
    setMessages(read.messages);
    const [picture] = read.images;
    if (picture === undefined) return;
    onEdit((current) => replaceImage(current, id, picture.bytes, picture.image));
  };
  const rename = (id: ImageId, to: string) => {
    const { name, formulas } = renameImage(dashboardPackage, id, to);
    onEdit((current) => renameImage(current, id, to).dashboardPackage);
    setMessages(
      formulas.length === 0
        ? []
        : [
            `Formulas that write “${id.name}” were not changed to “${name}”: ${formulas.join(', ')}.`,
          ],
    );
  };
  const remove = (id: ImageId) => {
    setDeleting(null);
    onEdit((current) => deleteImage(current, id));
  };

  const asked = deleting === null ? undefined : findImage(images, deleting);

  return (
    <Box
      data-testid="images-drop"
      style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
      onDrop={(event) => {
        const files = droppedImages(event);
        if (files !== null) void add(files);
      }}
    >
      <Box p="xs" style={{ flexShrink: 0 }}>
        <Group gap={6} grow>
          <Button
            size="xs"
            px={4}
            onClick={() => {
              adding.current?.click();
            }}
          >
            Add image…
          </Button>
          <Button
            size="xs"
            px={4}
            onClick={() => {
              setAddingFont(true);
            }}
          >
            Add font…
          </Button>
        </Group>
        <input
          ref={adding}
          type="file"
          multiple
          accept={ACCEPT}
          aria-label="Add image files"
          hidden
          onChange={(event) => {
            const files = [...(event.currentTarget.files ?? [])];
            event.currentTarget.value = '';
            void add(files);
          }}
        />
        <input
          ref={replacing}
          type="file"
          accept={ACCEPT}
          aria-label="Replacement image file"
          hidden
          onChange={(event) => {
            const [file] = event.currentTarget.files ?? [];
            event.currentTarget.value = '';
            const id = replaced.current;
            if (file !== undefined && id !== null) void replace(id, file);
          }}
        />
      </Box>
      {messages.length > 0 && (
        <Alert
          m="xs"
          mt={0}
          color="yellow"
          withCloseButton
          closeButtonLabel="Dismiss"
          onClose={() => {
            setMessages([]);
          }}
          style={{ flexShrink: 0, maxHeight: '40%', overflow: 'auto' }}
        >
          {messages.map((message) => (
            <Text key={message} size="xs" style={{ overflowWrap: 'anywhere' }}>
              {message}
            </Text>
          ))}
        </Alert>
      )}
      <Box style={{ flex: 1, minHeight: 0, overflow: 'auto' }} px="xs" pb="xs">
        <Text component="h3" size="xs" fw={600} m={0} mb={4}>
          Images
        </Text>
        {images.length === 0 && (
          <Text size="xs" c="dimmed">
            No images yet. Add one, or drop PNG, JPG or SVG files here.
          </Text>
        )}
        <Stack
          component="ul"
          aria-label="Images"
          gap="xs"
          m={0}
          p={0}
          style={{ listStyle: 'none' }}
        >
          {images.map((image) => {
            const key = `${image.fileName}/${image.name}`;
            return (
              <Group key={key} component="li" gap="xs" wrap="nowrap">
                <ImageThumbnail
                  bytes={image.bytes}
                  extension={image.extension}
                  width={40}
                  height={32}
                />
                <Box style={{ flex: 1, minWidth: 0 }}>
                  {renaming !== null && findImage([image], renaming) !== undefined ? (
                    <RenameField
                      name={image.name}
                      label="Image name"
                      emptyRefusal="An image needs a name."
                      onAccept={(to) => {
                        rename(image, to);
                      }}
                      onClose={(byKey) => {
                        setRenaming(null);
                        // The row's key changes with the name, so the button is found by place.
                        const index = images.indexOf(image);
                        if (byKey) {
                          requestAnimationFrame(() => {
                            actions.current.get(String(index))?.focus();
                          });
                        }
                      }}
                    />
                  ) : (
                    <Text size="xs" fw={500} truncate title={image.name}>
                      {image.name}
                    </Text>
                  )}
                  <Text size="xs" c="dimmed">
                    {summary(image)}
                  </Text>
                  {image.ambiguous && (
                    <Text size="xs" c="dimmed" truncate title={image.fileName}>
                      in {image.fileName}
                    </Text>
                  )}
                </Box>
                <Menu position="bottom-end" withinPortal returnFocus={false}>
                  <Menu.Target>
                    <ActionIcon
                      ref={(button) => {
                        const index = String(images.indexOf(image));
                        if (button === null) return;
                        actions.current.set(index, button);
                      }}
                      variant="subtle"
                      color="gray"
                      aria-label={`Actions for ${image.name}`}
                    >
                      ⋯
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item
                      onClick={() => {
                        setRenaming(image);
                      }}
                    >
                      Rename
                    </Menu.Item>
                    <Menu.Item
                      onClick={() => {
                        replaced.current = image;
                        replacing.current?.click();
                      }}
                    >
                      Replace…
                    </Menu.Item>
                    <Menu.Item
                      color="red"
                      onClick={() => {
                        if (image.uses.length === 0) remove(image);
                        else setDeleting(image);
                      }}
                    >
                      Delete
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              </Group>
            );
          })}
        </Stack>
        <FontsSection
          dashboardPackage={dashboardPackage}
          onEdit={onEdit}
          adding={addingFont}
          onAdded={() => {
            setAddingFont(false);
          }}
        />
      </Box>
      <DeleteInUseDialog
        used={asked ?? null}
        onCancel={() => {
          setDeleting(null);
        }}
        onDelete={() => {
          if (deleting !== null) remove(deleting);
        }}
      >
        The settings that show it will have no image.
      </DeleteInUseDialog>
    </Box>
  );
});

function summary({ size, bytes, uses }: DashboardImage): string {
  return [
    size === null ? null : `${String(size.width)} × ${String(size.height)}`,
    bytes === null ? 'file missing' : fileSize(bytes.length),
    usesLabel(uses.length),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}
