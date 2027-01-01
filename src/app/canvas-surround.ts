// The area around the screen: docs/decisions/0047-items-outside-the-screen.md.

const COLOUR = 'var(--mantine-color-dark-8)';

/** Squares of 8 CSS pixels at every zoom, seen only when looked for. */
export const SURROUND = `repeating-conic-gradient(rgb(255 255 255 / 1.5%) 0 25%, transparent 0 50%) 0 0 / 16px 16px ${COLOUR}`;

/** Behind the screen, which shows it where its own background is see-through. */
export const BEHIND_SCREEN = COLOUR;
