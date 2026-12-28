import { Group, Slider, type SliderProps } from '@mantine/core';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

/** A slider and, after it, the field with its number. */
export function WithSlider({
  slider,
  children,
}: {
  slider: SliderProps &
    Omit<ComponentPropsWithoutRef<'div'>, keyof SliderProps> & {
      /** See `hasOwnEsc`. */
      'data-own-esc'?: true;
    };
  children: ReactNode;
}) {
  return (
    <Group gap="sm" wrap="nowrap">
      <Slider style={{ flex: 1, minWidth: 0 }} label={null} {...slider} />
      {children}
    </Group>
  );
}
