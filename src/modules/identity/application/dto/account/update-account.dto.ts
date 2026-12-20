import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

import {
  USERNAME_LETTER_MESSAGE,
  USERNAME_LETTER_PATTERN,
} from '../user/username.rule';

export class UpdateAccountDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(USERNAME_LETTER_PATTERN, { message: USERNAME_LETTER_MESSAGE })
  username: string;
}
