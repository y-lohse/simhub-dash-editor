import { ActionIcon, Box, Group, Menu, Stack, Text } from '@mantine/core';
import { useMemo, useRef, useState } from 'react';
import type { DashboardPackage } from '../model/dashboard';
import { deleteFont, listFonts, type DashboardFont } from '../model/edit-fonts';
import { fontInfo } from '../model/font-info';
import { DeleteInUseDialog } from './DeleteInUseDialog';
import { fileSize, usesLabel } from './file-summary';
import { FontChooser } from './FontChooser';
import { weightsLabel } from './font-options';
import { SectionHeader } from './SectionHeader';
import type { OnEdit } from './use-setting-edit';

/** From here on a font is said to be large. */
const LARGE = 5 * 1024 * 1024;

interface Props {
  dashboardPackage: DashboardPackage;
  onEdit: OnEdit;
}

/** The dashboard's fonts, and what can be done with them. */
export function FontsSection({ dashboardPackage, onEdit }: Props) {
  const fonts = useMemo(() => listFonts(dashboardPackage), [dashboardPackage]);
  const [adding, setAdding] = useState(false);
  const [changing, setChanging] = useState<string | null>(null);
  // The family stays on the dialog while it closes.
  const [weightsOf, setWeightsOf] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DashboardFont | null>(null);
  const actions = useRef(new Map<string, HTMLButtonElement>());

  return (
    <>
      <SectionHeader
        title="Fonts"
        addLabel="Add a font"
        onAdd={() => {
          setAdding(true);
        }}
      />
      {fonts.length === 0 && (
        <Text size="xs" c="dimmed">
          No fonts yet. Texts use the fonts of the PC.
        </Text>
      )}
      <Stack component="ul" aria-label="Fonts" gap="xs" m={0} p={0} style={{ listStyle: 'none' }}>
        {fonts.map((font) => {
          const { family, name, joined, files, readable, uses } = font;
          const key = readable ? family.toLowerCase() : (files[0]?.path ?? family);
          const bytes = files.reduce((sum, file) => sum + file.bytes.length, 0);
          return (
            <Group key={key} component="li" gap="xs" wrap="nowrap" align="flex-start">
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Text
                  size="sm"
                  truncate
                  title={family}
                  ff={readable ? `"${name.replace(/["\\]/g, '\\$&')}"` : undefined}
                >
                  {family}
                </Text>
                <Text size="xs" c="dimmed">
                  {readable ? weights(font) : 'cannot be read as a font'}
                </Text>
                <Text size="xs" c="dimmed">
                  {`${fileSize(bytes)} · ${usesLabel(uses.length)}`}
                </Text>
                {bytes > LARGE && (
                  <Text size="xs" c="yellow">
                    Very large: the dashboard is as much slower to open and to save.
                  </Text>
                )}
                {name.toLowerCase() !== family.toLowerCase() && (
                  <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                    Texts name it “{name}”, as SimHub does.
                  </Text>
                )}
                {joined !== null && joined.toLowerCase() !== family.toLowerCase() && (
                  <Text size="xs" c="yellow" style={{ overflowWrap: 'anywhere' }}>
                    SimHub joins it with another font as “{joined}”, so a text may be drawn with
                    either of them.
                  </Text>
                )}
              </Box>
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <ActionIcon
                    ref={(button) => {
                      if (button !== null) actions.current.set(key, button);
                    }}
                    variant="subtle"
                    color="gray"
                    aria-label={`Actions for ${family}`}
                  >
                    ⋯
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {readable && (
                    <Menu.Item
                      onClick={() => {
                        setWeightsOf(family);
                        setChanging(family);
                      }}
                    >
                      Weights…
                    </Menu.Item>
                  )}
                  <Menu.Item
                    color="red"
                    onClick={() => {
                      if (uses.length > 0) setDeleting(font);
                      else onEdit((current) => deleteFont(current, font));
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
      <FontChooser
        opened={adding}
        files={dashboardPackage.fonts}
        family={null}
        applies={false}
        onClose={() => {
          setAdding(false);
        }}
        onChoose={(edit) => {
          onEdit(edit);
        }}
      />
      <FontChooser
        opened={changing !== null}
        files={dashboardPackage.fonts}
        family={weightsOf ?? ''}
        applies={false}
        onClose={() => {
          setChanging(null);
        }}
        onChoose={(edit) => {
          onEdit(edit);
        }}
      />
      <DeleteInUseDialog
        used={deleting === null ? null : { name: deleting.family, uses: deleting.uses }}
        onCancel={() => {
          setDeleting(null);
        }}
        onDelete={() => {
          const font = deleting;
          setDeleting(null);
          if (font !== null) onEdit((current) => deleteFont(current, font));
        }}
      >
        Texts keep its name, and are drawn in another font until the dashboard or the PC has it.
      </DeleteInUseDialog>
    </>
  );
}

function weights({ files }: DashboardFont): string {
  const faces = files.flatMap(({ bytes }) => fontInfo(bytes) ?? []);
  return faces
    .sort((a, b) => a.weights[0] - b.weights[0] || Number(a.italic) - Number(b.italic))
    .map((face) => weightsLabel(face.weights, face.italic))
    .join(', ');
}
