export const NO_WIDGETS = {
  widgets: new Map<string, never>(),
  widgetScreens: new Map<string, never>(),
  layerCopies: new Map<string, never>(),
  layerScreens: { below: [], above: [] },
  createSurface(): never {
    throw new Error('An opaque screen should not create a surface');
  },
};
