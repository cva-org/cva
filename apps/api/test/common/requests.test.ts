import { validateDto } from '@repo/backend';
import { describe, expect, it } from 'vitest';
import {
  PageQueryDto,
  SortField,
  type SortValue,
  toOffset,
  toOrderBy,
} from '#/common/requests/index.js';

class ListQueryDto extends PageQueryDto {
  @SortField(['name', 'createdAt'], ['createdAt:desc'])
  sort!: SortValue<'name' | 'createdAt'>[];
}

describe('list queries', () => {
  it('fills in the defaults', async () => {
    const query = await validateDto(ListQueryDto, {});
    expect(query).toEqual({ page: 1, limit: 20, sort: ['createdAt:desc'] });
  });

  it('reads one or more sort values', async () => {
    const one = await validateDto(ListQueryDto, { page: '3', limit: '10', sort: 'name:asc' });
    expect(one.sort).toEqual(['name:asc']);
    expect(toOffset(one)).toEqual({ limit: 10, offset: 20 });
    expect(toOrderBy(one.sort, { name: 'title', createdAt: 'created_at' })).toEqual([
      { column: 'title', order: 'asc' },
    ]);
  });

  it.each([{ page: '0' }, { limit: '101' }, { page: '1.5' }, { page: 'x' }, { sort: 'name' }])(
    'refuses %o',
    async (query) => {
      await expect(validateDto(ListQueryDto, query)).rejects.toMatchObject({ code: 'VALIDATION' });
    },
  );
});
