import { formatCodeReferenceEntries } from './reference-format-codes';
import { functionReferenceEntries } from './reference-functions';
import { languageReferenceEntries } from './reference-language';
import { leaderboardReferenceEntries } from './reference-leaderboard';
import type { ReferenceEntry } from './reference-types';

export * from './reference-types';

export const referenceEntries: readonly ReferenceEntry[] = [
  ...functionReferenceEntries,
  ...leaderboardReferenceEntries,
  ...languageReferenceEntries,
  ...formatCodeReferenceEntries,
];
