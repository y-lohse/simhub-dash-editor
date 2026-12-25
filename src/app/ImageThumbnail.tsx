import { Image } from '@mantine/core';
import { useCallback } from 'react';
import { withoutOrientation } from '../model/image-file';

interface Props {
  /** Null for an image the dashboard does not hold: the box stays empty. */
  bytes: Uint8Array | null;
  extension: string;
  width: number;
  height: number;
}

/** A small picture of an image. */
export function ImageThumbnail({ bytes, extension, width, height }: Props) {
  // A ref's cleanup releases the address with the element.
  const show = useCallback(
    (element: HTMLImageElement | null) => {
      if (element === null || bytes === null) return undefined;
      // Without its type an SVG is not shown.
      const type = extension.toLowerCase() === '.svg' ? 'image/svg+xml' : '';
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(withoutOrientation(bytes))], { type }),
      );
      element.src = url;
      return () => {
        URL.revokeObjectURL(url);
      };
    },
    [bytes, extension],
  );
  return (
    <Image
      ref={show}
      alt=""
      w={width}
      h={height}
      fit="contain"
      bg="gray.6"
      style={{ flexShrink: 0 }}
    />
  );
}
