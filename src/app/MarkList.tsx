import { Box, Text, UnstyledButton } from '@mantine/core';

export interface ListedMark {
  readonly from: number;
  readonly to: number;
  readonly severity: 'error' | 'hint';
  /** With its kind and, in a formula of several lines, its line. */
  readonly text: string;
}

interface Props {
  id: string;
  marks: readonly ListedMark[];
  onSelect: (mark: ListedMark) => void;
}

/** What is marked in the text, in words: for the keyboard and screen readers too. */
export function MarkList({ id, marks, onSelect }: Props) {
  return (
    // There before it has anything to say, so that what appears in it is announced.
    <Box id={id} aria-live="polite" mah="45%" style={{ overflow: 'auto', flexShrink: 0 }}>
      {marks.length > 0 && (
        <Box
          component="ul"
          aria-label="Problems in this formula"
          m={0}
          px="sm"
          py={4}
          fz="xs"
          style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
        >
          {marks.map((mark, index) => (
            <Box component="li" key={index} style={{ listStyle: 'none' }}>
              <UnstyledButton
                fz="inherit"
                ta="left"
                onClick={() => {
                  onSelect(mark);
                }}
              >
                <Text span inherit c={mark.severity === 'error' ? 'red' : 'cyan.3'}>
                  {mark.text}
                </Text>
              </UnstyledButton>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
