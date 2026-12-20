import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { InviteAdminUserRequestDto } from './invite-admin-user.request.dto';

const parse = async (accountName?: unknown) => {
  const dto = plainToInstance(InviteAdminUserRequestDto, {
    email: 'nam@example.test',
    systemRole: 'SYSTEM_ADMIN',
    accountName,
  });
  return { dto, errors: await validate(dto) };
};

describe('InviteAdminUserRequestDto', () => {
  it.each([
    [undefined, undefined],
    ['  ', undefined],
    [' Nam.Nguyen-2 ', 'nam.nguyen-2'],
    ['a'.repeat(50), 'a'.repeat(50)],
  ])('accepts %p as %p', async (value, expected) => {
    const { dto, errors } = await parse(value);

    expect(errors).toEqual([]);
    expect(dto.accountName).toBe(expected);
  });

  it.each([
    'ab',
    'a'.repeat(51),
    '.nam',
    'nam-',
    'nam..nguyen',
    'nam@admin.taskmanly.app',
    'nam nguyen',
    123,
  ])('rejects %p', async (value) => {
    const { errors } = await parse(value);

    expect(errors.map((error) => error.property)).toEqual(['accountName']);
  });
});
