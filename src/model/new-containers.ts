// The keys SimHub writes on a container, in its order: docs/format/simhub-item-model.md,
// "Serialisation details".
import type { GroupItem, Layer } from './dashboard';
import type { Box } from './geometry';

const MODELS = 'SimHub.Plugins.OutputPlugins.GraphicalDash.Models';

/** An empty layer, to put in place with `insertItems`; `moveItems` then moves items into it. */
export function newLayer(name: string): Layer {
  return {
    kind: 'Layer',
    props: {
      $type: `${MODELS}.Layer, SimHub.Plugins`,
      Group: false,
      Repetitions: 0,
      Childrens: [],
      Visible: true,
      BlinkPhasisInverted: false,
      Name: name,
      RenderingSkip: 0,
      MinimumRefreshIntervalMS: 0,
    },
  };
}

/** As `newLayer`, for a group that leaves its items where they are and draws nothing itself. */
export function newGroupItem(name: string, { left, top, width, height }: Box): GroupItem {
  return {
    kind: 'GroupItem',
    props: {
      $type: `${MODELS}.GroupItem, SimHub.Plugins`,
      ChildsPositioning: 0,
      ChildsPositioningAlignment: 0,
      GroupPadding: {},
      ChildsMargin: {},
      ChildAlignmentHorizontal: 0,
      ChildAlignmentVertical: 0,
      Childrens: [],
      BackgroundColor: '#00FFFFFF',
      Height: height,
      Left: left,
      Top: top,
      Visible: true,
      BlinkPhasisInverted: false,
      Width: width,
      Name: name,
      RenderingSkip: 0,
      MinimumRefreshIntervalMS: 0,
    },
  };
}
