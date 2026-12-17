export const NO_WIDGETS = {
  files: new Map<string, never>(),
  createSurface(): never {
    throw new Error('A screen without widgets should not create a widget surface');
  },
};
