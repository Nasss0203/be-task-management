import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListAdminUserWorkspacesRequestDto } from './list-admin-user-workspaces.request.dto';

function parse(query: Record<string, string>) {
  const dto = plainToInstance(ListAdminUserWorkspacesRequestDto, query);

  return { dto, errors: validateSync(dto) };
}

describe('ListAdminUserWorkspacesRequestDto', () => {
  it('defaults to the first page of 20', () => {
    const { dto, errors } = parse({});

    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(1);
    expect(dto.limit).toBe(20);
  });

  it('turns query strings into numbers', () => {
    const { dto, errors } = parse({ page: '2', limit: '50' });

    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(50);
  });

  it.each([
    [{ limit: '500' }, 'limit'],
    [{ limit: '0' }, 'limit'],
    [{ page: '0' }, 'page'],
    [{ page: 'abc' }, 'page'],
  ])('rejects %p', (query, property) => {
    const { errors } = parse(query);

    expect(errors.map((error) => error.property)).toEqual([property]);
  });
});
