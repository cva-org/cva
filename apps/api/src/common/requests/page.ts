import { ApiPropertyOptional } from '@nestjs/swagger';
import type { Page } from '@repo/contracts';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** `?page=1&limit=20`, limit at most 100. */
export class PageQueryDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit: number = DEFAULT_PAGE_SIZE;
}

export type PageQuery = Pick<PageQueryDto, 'page' | 'limit'>;

/** What a repository returns for a list. */
export type { Page };

export function toOffset({ page, limit }: PageQuery) {
  return { limit, offset: (page - 1) * limit };
}
