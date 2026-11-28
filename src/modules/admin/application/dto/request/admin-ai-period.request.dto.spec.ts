import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { AdminAiPeriodRequestDto } from './admin-ai-period.request.dto';
import { ListAdminAiGenerationsRequestDto } from './list-admin-ai-generations.request.dto';

describe('AdminAiPeriodRequestDto', () => {
  it.each(['7', '30', '90'])('accepts days=%s', async (days) => {
    const dto = plainToInstance(AdminAiPeriodRequestDto, { days });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.days).toBe(Number(days));
  });

  it('defaults to 30 days', async () => {
    const dto = plainToInstance(AdminAiPeriodRequestDto, {});

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.days).toBe(30);
  });

  it.each(['15', '0', 'all'])('rejects days=%s', async (days) => {
    const dto = plainToInstance(AdminAiPeriodRequestDto, { days });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(['days']);
  });
});

describe('ListAdminAiGenerationsRequestDto', () => {
  it('rejects an unknown status', async () => {
    const dto = plainToInstance(ListAdminAiGenerationsRequestDto, {
      status: 'DONE',
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(['status']);
  });
});
