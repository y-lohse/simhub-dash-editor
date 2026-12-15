import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const modelsType = (name: string) =>
  `SimHub.Plugins.OutputPlugins.GraphicalDash.Models.${name}, SimHub.Plugins`;

const box = { Left: 0, Top: 0, Width: 200, Height: 100, Visible: true };

/**
 * A small `.simhubdash` with one problem of each kind the app reports: a font it does not bundle,
 * items of a type the editor does not know, a text shadow and a screen background image.
 */
export const problemsDashboard = {
  name: 'Problems.simhubdash',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(
    zipSync({
      'Problems\\Problems.djson': strToU8(
        JSON.stringify({
          Version: 2,
          BaseWidth: 800,
          BaseHeight: 480,
          BackgroundColor: '#FF000000',
          Screens: [
            {
              Name: 'Main',
              BackgroundColor: '#FF000000',
              Background: 'track-map',
              Items: [
                {
                  $type: modelsType('TextItem'),
                  Name: 'label',
                  ...box,
                  Font: 'Arial',
                  FontSize: 30,
                  Text: 'FUEL',
                  TextColor: '#FFFFFFFF',
                  ShadowDepth: 2,
                },
                { $type: modelsType('DialGaugeItem'), Name: 'rpm', ...box },
                { $type: modelsType('DialGaugeItem'), Name: 'speed', ...box },
              ],
            },
          ],
        }),
      ),
      'Problems\\_SHFonts\\TurretRoad-Regular.ttf': readFileSync(
        new URL('../src/model/test-fixtures/TurretRoad-Regular.ttf', import.meta.url),
      ),
    }),
  ),
};
