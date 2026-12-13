// opentype.js ships no type declarations; this covers the part this project uses.
declare module 'opentype.js' {
  /** Keyed by language code, e.g. `en`. */
  type LocalizedName = Partial<Record<string, string>>;
  /** Keyed by opentype.js's name for a name ID, e.g. `fontFamily` (1), `preferredFamily` (16). */
  type NameRecords = Partial<Record<string, LocalizedName>>;

  export interface FontNames {
    windows?: NameRecords;
    macintosh?: NameRecords;
    unicode?: NameRecords;
  }

  export class Font {
    constructor(options: {
      familyName: string;
      styleName: string;
      unitsPerEm: number;
      ascender: number;
      descender: number;
      glyphs: [];
    });
    names: FontNames;
    toArrayBuffer(): ArrayBuffer;
  }

  /** Throws when the bytes are not a font it can read. */
  export function parse(buffer: ArrayBuffer): Font;
}
