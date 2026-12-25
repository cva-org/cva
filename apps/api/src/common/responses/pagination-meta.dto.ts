import { ApiProperty, ApiSchema } from '@nestjs/swagger';

@ApiSchema({ name: 'PaginationMeta' })
export class PaginationMetaDto {
  @ApiProperty({ type: 'integer' })
  total!: number;

  @ApiProperty({ type: 'integer' })
  page!: number;

  @ApiProperty({ type: 'integer' })
  limit!: number;

  @ApiProperty({ type: 'integer' })
  totalPages!: number;

  @ApiProperty({ type: Boolean })
  hasNextPage!: boolean;

  @ApiProperty({ type: Boolean })
  hasPreviousPage!: boolean;
}
