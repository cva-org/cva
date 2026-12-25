import { ValidationException, validateDto } from '@repo/backend';
import { describe, expect, it } from 'vitest';
import { ListAuditLogsQueryDto } from '#/modules/audit-logs/dto/audit-logs.dto.js';

const parse = (query: object) => validateDto(ListAuditLogsQueryDto, query);

describe('ListAuditLogsQueryDto', () => {
  const early = '2026-12-01T00:00:00Z';
  const late = '2026-12-02T00:00:00+07:00';

  it('reads from and to as dates', async () => {
    expect(await parse({ from: early, to: late })).toMatchObject({
      page: 1,
      limit: 20,
      from: new Date(early),
      to: new Date(late),
    });
  });

  it('rejects from after to, and accepts equal times', async () => {
    await expect(parse({ from: late, to: early })).rejects.toMatchObject({
      details: [{ field: 'from', message: 'Must not be after `to`' }],
    });
    await expect(parse({ from: early, to: early })).resolves.toBeDefined();
  });

  it.each([
    { action: 'user.delete' },
    { targetType: 'unknown' },
    { actorId: 'abc' },
    { targetId: 'abc' },
    { from: '2026-12-01T00:00:00' },
    { to: '2026-13-01T00:00:00Z' },
  ])('rejects %j', async (query) => {
    await expect(parse(query)).rejects.toBeInstanceOf(ValidationException);
  });
});
