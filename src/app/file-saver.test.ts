import { expect, it } from 'vitest';
import { fileFailureReason } from './file-saver';

it('distinguishes a locked file from a full disk', () => {
  expect(fileFailureReason(new DOMException('', 'NoModificationAllowedError'))).toContain(
    'another program',
  );
  expect(fileFailureReason(new DOMException('', 'QuotaExceededError'))).toContain('disk is full');
});
