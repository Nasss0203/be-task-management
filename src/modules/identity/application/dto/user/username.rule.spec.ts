import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateAccountDto } from '../account/update-account.dto';
import { RegisterUserDto } from './create-user.dto';
import { USERNAME_LETTER_MESSAGE } from './username.rule';

const validateRegister = (username: unknown) =>
  validate(
    plainToInstance(RegisterUserDto, {
      email: 'nam@example.test',
      password: 'secret',
      username,
    }),
  );

const validateUpdate = (username: unknown) =>
  validate(plainToInstance(UpdateAccountDto, { username }));

describe('username rule', () => {
  it.each(['nam123', '123nam', 'Nguyễn Nam', 'ăâđêô', 'a'.repeat(32)])(
    'accepts %p when registering and renaming',
    async (username) => {
      expect(await validateRegister(username)).toEqual([]);
      expect(await validateUpdate(username)).toEqual([]);
    },
  );

  it.each(['12345', '123_456', '-----', '     1'])(
    'rejects %p because it has no letter',
    async (username) => {
      for (const errors of [
        await validateRegister(username),
        await validateUpdate(username),
      ]) {
        expect(errors).toHaveLength(1);
        expect(errors[0].property).toBe('username');
        expect(errors[0].constraints?.matches).toBe(USERNAME_LETTER_MESSAGE);
      }
    },
  );

  it.each(['abcd', 'a'.repeat(33), 12345, undefined])(
    'rejects %p when registering',
    async (username) => {
      const errors = await validateRegister(username);

      expect(errors.map((error) => error.property)).toEqual(['username']);
    },
  );

  it('keeps the 2-100 character range when renaming', async () => {
    expect(await validateUpdate('an')).toEqual([]);
    expect(await validateUpdate('a'.repeat(100))).toEqual([]);
    expect(await validateUpdate('a')).toHaveLength(1);
    expect(await validateUpdate('a'.repeat(101))).toHaveLength(1);
  });
});
