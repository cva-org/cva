import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { MAX_GRID_COLS, MAX_GRID_ROWS, MAX_LAYOUT_SEATS } from '@repo/contracts';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import { IsIsoTimestamp, LowerCase, MayBeNull, SeatTypeCodeField } from '../../dto/fields.js';
import { SeatBaseDto } from '../../seats/dto/seats.dto.js';
import {
  LAYOUT_STATUSES,
  type Layout,
  type LayoutStatus,
  type LayoutSummary,
} from '../layouts.model.js';

/** Identifies the draft revision the caller last saw. */
export class DeleteLayoutDraftQueryDto {
  @ApiProperty({ type: String, format: 'uuid' })
  @LowerCase()
  @IsUUID()
  expectedDraftId!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsIsoTimestamp()
  expectedUpdatedAt!: string;
}

@ApiSchema({ name: 'PublishLayoutDraftRequest' })
export class PublishLayoutDraftDto extends DeleteLayoutDraftQueryDto {}

@ApiSchema({ name: 'CopyLayoutDraftRequest' })
export class CopyLayoutDraftDto {
  @ApiProperty({ type: String, format: 'uuid' })
  @LowerCase()
  @IsUUID()
  sourceLayoutId!: string;
}

@ApiSchema({ name: 'LayoutDraftSeat' })
export class LayoutDraftSeatDto {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: MAX_GRID_COLS - 1 })
  @IsInt()
  @Min(0)
  @Max(MAX_GRID_COLS - 1)
  x!: number;

  @ApiProperty({ type: 'integer', minimum: 0, maximum: MAX_GRID_ROWS - 1 })
  @IsInt()
  @Min(0)
  @Max(MAX_GRID_ROWS - 1)
  y!: number;

  @SeatTypeCodeField()
  seatTypeCode!: string;
}

function BothOrNeitherExpected() {
  return ValidateBy({
    name: 'bothOrNeitherExpected',
    validator: {
      validate: (_value: unknown, args) => {
        const body = args?.object as SaveLayoutDraftDto;
        return (body.expectedDraftId === null) === (body.expectedUpdatedAt === null);
      },
      defaultMessage: () => 'Provide both draft fields or set both to null.',
    },
  });
}

@ApiSchema({ name: 'SaveLayoutDraftRequest' })
export class SaveLayoutDraftDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  @MayBeNull()
  @LowerCase()
  @IsUUID()
  expectedDraftId!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  @IsIsoTimestamp({ nullable: true })
  @BothOrNeitherExpected()
  expectedUpdatedAt!: string | null;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: MAX_GRID_ROWS })
  @IsInt()
  @Min(1)
  @Max(MAX_GRID_ROWS)
  gridRows!: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: MAX_GRID_COLS })
  @IsInt()
  @Min(1)
  @Max(MAX_GRID_COLS)
  gridCols!: number;

  @ApiProperty({ type: [LayoutDraftSeatDto], maxItems: MAX_LAYOUT_SEATS })
  @IsArray()
  @ArrayMaxSize(MAX_LAYOUT_SEATS)
  @ValidateNested({ each: true })
  @Type(() => LayoutDraftSeatDto)
  seats!: LayoutDraftSeatDto[];
}

@ApiSchema({ name: 'RoomLayoutSummary' })
export class LayoutSummaryDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  roomId!: string;

  @ApiProperty({ type: 'integer' })
  version!: number;

  @ApiProperty({ type: String, enum: LAYOUT_STATUSES })
  status!: LayoutStatus;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({ type: 'integer' })
  gridRows!: number;

  @ApiProperty({ type: 'integer' })
  gridCols!: number;

  @ApiProperty({ type: 'integer' })
  seatCount!: number;

  @ApiProperty({ type: 'integer' })
  capacity!: number;

  static from(value: LayoutSummary): LayoutSummaryDto {
    return {
      id: value.id,
      roomId: value.roomId,
      version: value.version,
      status: value.status,
      publishedAt: value.publishedAt?.toISOString() ?? null,
      createdAt: value.createdAt.toISOString(),
      updatedAt: value.updatedAt.toISOString(),
      gridRows: value.gridRows,
      gridCols: value.gridCols,
      seatCount: value.seatCount,
      capacity: value.capacity,
    };
  }
}

@ApiSchema({ name: 'RoomLayout' })
export class LayoutDto extends LayoutSummaryDto {
  @ApiProperty({ type: [SeatBaseDto] })
  seats!: SeatBaseDto[];

  static override from(value: Layout): LayoutDto {
    return {
      ...LayoutSummaryDto.from(value),
      seats: value.seats.map((seat) => SeatBaseDto.from(seat)),
    };
  }
}

@ApiSchema({ name: 'RoomLayoutDraft' })
export class LayoutDraftDto {
  @ApiProperty({ type: () => LayoutDto, nullable: true })
  draft!: LayoutDto | null;

  static from(draft: Layout | null): LayoutDraftDto {
    return { draft: draft ? LayoutDto.from(draft) : null };
  }
}
