import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { AskAiRequestDto } from './ask-ai.request.dto';

function errorsFor(pageReply: unknown): string[] {
  const dto = plainToInstance(AskAiRequestDto, {
    workspaceId: '0b6f2a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b',
    instruction: 'thêm 1 database có tên là LV',
    pageReply,
  });

  return validateSync(dto).map((error) => error.property);
}

describe('AskAiRequestDto pageReply', () => {
  it.each([
    [undefined, []],
    [null, []],
    ['Meta 2.0', []],
    ['a'.repeat(120), []],
    ['a'.repeat(121), ['pageReply']],
    ['   ', ['pageReply']],
    [42, ['pageReply']],
  ])('validates pageReply %p', (pageReply, expected) => {
    expect(errorsFor(pageReply)).toEqual(expected);
  });
});
