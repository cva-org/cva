import { ApiHideProperty, ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { EXPERIENCES, type Experience } from '@repo/contracts';
import { Transform } from 'class-transformer';
import { ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn } from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import {
  AtLeastOneOf,
  MayBeAbsent,
  OptionalText,
  RequiredText,
  SEARCH_MAX_LENGTH,
} from '../../dto/fields.js';
import {
  ROOM_SORT_FIELDS,
  ROOM_STATUSES,
  type RoomSortField,
  type RoomStatus,
} from '../rooms.model.js';
import type { RoomDetails } from '../rooms.service.js';

const CODE_MAX_LENGTH = 50;
const NAME_MAX_LENGTH = 200;

/** Unknown keys, status, cinemaId and ids are dropped. New rooms always start in draft. */
@ApiSchema({ name: 'CreateRoomRequest' })
export class CreateRoomDto {
  @RequiredText(CODE_MAX_LENGTH)
  code!: string;

  @RequiredText(NAME_MAX_LENGTH)
  name!: string;

  @ApiPropertyOptional({
    type: String,
    enum: EXPERIENCES,
    isArray: true,
    minItems: 1,
    default: ['STANDARD'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(EXPERIENCES, { each: true })
  @ArrayUnique({ message: 'Experiences must be unique' })
  experiences: Experience[] = ['STANDARD'];

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsBoolean()
  supports3D: boolean = false;
}

/** Missing fields are kept; cinemaId is never accepted; status follows allowed transitions. */
@ApiSchema({ name: 'UpdateRoomRequest' })
export class UpdateRoomDto {
  @OptionalText(CODE_MAX_LENGTH)
  code?: string;

  @OptionalText(NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({ type: String, enum: EXPERIENCES, isArray: true, minItems: 1 })
  @MayBeAbsent()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(EXPERIENCES, { each: true })
  @ArrayUnique({ message: 'Experiences must be unique' })
  experiences?: Experience[];

  @ApiPropertyOptional({ type: Boolean })
  @MayBeAbsent()
  @IsBoolean()
  supports3D?: boolean;

  @ApiPropertyOptional({ type: String, enum: ROOM_STATUSES })
  @MayBeAbsent()
  @IsIn(ROOM_STATUSES)
  status?: RoomStatus;

  @ApiHideProperty()
  @AtLeastOneOf('code', 'name', 'experiences', 'supports3D', 'status')
  readonly body?: undefined;
}

export class ListRoomsQueryDto extends PageQueryDto {
  @OptionalText(SEARCH_MAX_LENGTH, 'Matches room code or name.')
  q?: string;

  @ApiPropertyOptional({ type: String, enum: ROOM_STATUSES })
  @MayBeAbsent()
  @IsIn(ROOM_STATUSES)
  status?: RoomStatus;

  @ApiPropertyOptional({ type: String, enum: EXPERIENCES })
  @MayBeAbsent()
  @IsIn(EXPERIENCES)
  experience?: Experience;

  @ApiPropertyOptional({ type: Boolean })
  @MayBeAbsent()
  // `Boolean('false')` is true, so only the two exact strings are read.
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  supports3D?: boolean;

  @SortField(ROOM_SORT_FIELDS, ['createdAt:desc'])
  sort: SortValue<RoomSortField>[] = ['createdAt:desc'];
}

@ApiSchema({ name: 'RoomPublishedLayout' })
export class RoomPublishedLayoutDto {
  @ApiProperty({ type: String, format: 'uuid' })
  layoutId!: string;

  @ApiProperty({ type: 'integer' })
  version!: number;

  @ApiProperty({ type: 'integer' })
  seatCount!: number;

  @ApiProperty({ type: 'integer' })
  capacity!: number;
}

@ApiSchema({ name: 'Room' })
export class RoomDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  cinemaId!: string;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, enum: EXPERIENCES, isArray: true })
  experiences!: Experience[];

  @ApiProperty({ type: Boolean })
  supports3D!: boolean;

  @ApiProperty({ type: String, enum: ROOM_STATUSES })
  status!: RoomStatus;

  @ApiProperty({ type: Boolean })
  sellable!: boolean;

  @ApiProperty({ type: () => RoomPublishedLayoutDto, nullable: true })
  publishedLayout!: RoomPublishedLayoutDto | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  /** Whitelists the response fields. */
  static from(room: RoomDetails): RoomDto {
    return {
      id: room.id,
      cinemaId: room.cinemaId,
      code: room.code,
      name: room.name,
      experiences: [...room.experiences],
      supports3D: room.supports3D,
      status: room.status,
      sellable: room.sellable,
      publishedLayout: room.publishedLayout
        ? {
            layoutId: room.publishedLayout.layoutId,
            version: room.publishedLayout.version,
            seatCount: room.publishedLayout.seatCount,
            capacity: room.publishedLayout.capacity,
          }
        : null,
      createdAt: room.createdAt.toISOString(),
      updatedAt: room.updatedAt.toISOString(),
    };
  }
}
