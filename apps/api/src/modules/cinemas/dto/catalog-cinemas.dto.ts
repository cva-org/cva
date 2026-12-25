import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import {
  CONCESSION_TYPES,
  EXPERIENCES,
  type ConcessionType,
  type Experience,
} from '@repo/contracts';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { PageQueryDto, SortField, type SortValue } from '#/common/requests/index.js';
import {
  CATALOG_CINEMA_SORT_FIELDS,
  type CatalogCinema,
  type CatalogCinemaDetail,
  type CatalogCinemaRoom,
  type CatalogCinemaSortField,
} from '../catalog-cinemas.model.js';
import type { PublicCinemaConcession } from '../ports/catalog-concessions.js';
import {
  MayBeAbsent,
  NoNulCharacter,
  SEARCH_MAX_LENGTH,
  SLUG_MAX_LENGTH,
  Trimmed,
} from './fields.js';

/** The controller returns the same 404 for malformed and hidden slugs. */
export class CinemaSlugParamsDto {
  @ApiProperty({ type: String, maxLength: SLUG_MAX_LENGTH })
  @IsString()
  @MaxLength(SLUG_MAX_LENGTH)
  slug!: string;
}

export class ListCatalogCinemasQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    type: String,
    maxLength: SEARCH_MAX_LENGTH,
    description:
      'Matches cinema name, slug, street address, ward or province. Blank lists every active cinema.',
  })
  @MayBeAbsent()
  @Trimmed()
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH)
  @NoNulCharacter()
  q?: string;

  @ApiPropertyOptional({
    type: String,
    maxLength: SEARCH_MAX_LENGTH,
    description: 'Exact province match. Blank lists every province.',
  })
  @MayBeAbsent()
  @Trimmed()
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH)
  @NoNulCharacter()
  province?: string;

  @SortField(CATALOG_CINEMA_SORT_FIELDS, ['name:asc'])
  sort: SortValue<CatalogCinemaSortField>[] = ['name:asc'];
}

export class ListPublicCinemaConcessionsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, enum: CONCESSION_TYPES })
  @MayBeAbsent()
  @IsIn(CONCESSION_TYPES)
  type?: ConcessionType;
}

@ApiSchema({ name: 'CinemaPublic' })
export class CinemaPublicDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String })
  slug!: string;

  @ApiProperty({ type: String })
  streetAddress!: string;

  @ApiProperty({ type: String })
  ward!: string;

  @ApiProperty({ type: String })
  province!: string;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  /** Whitelists public cinema fields; operational status and timestamps are never exposed. */
  static from(cinema: CatalogCinema): CinemaPublicDto {
    return {
      id: cinema.id,
      name: cinema.name,
      slug: cinema.slug,
      streetAddress: cinema.streetAddress,
      ward: cinema.ward,
      province: cinema.province,
      phone: cinema.phone,
    };
  }
}

@ApiSchema({ name: 'CinemaPublicRoom' })
export class CinemaPublicRoomDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, enum: EXPERIENCES, isArray: true })
  experiences!: Experience[];

  @ApiProperty({ type: Boolean })
  supports3D!: boolean;

  static from(room: CatalogCinemaRoom): CinemaPublicRoomDto {
    return {
      id: room.id,
      name: room.name,
      experiences: [...room.experiences],
      supports3D: room.supports3D,
    };
  }
}

@ApiSchema({ name: 'CinemaPublicDetail' })
export class CinemaPublicDetailDto extends CinemaPublicDto {
  @ApiProperty({
    type: [CinemaPublicRoomDto],
    description: 'Active auditoriums ordered by name, without seat layouts or internal codes.',
  })
  rooms!: CinemaPublicRoomDto[];

  static override from(cinema: CatalogCinemaDetail): CinemaPublicDetailDto {
    return {
      ...CinemaPublicDto.from(cinema),
      rooms: cinema.rooms.map((room) => CinemaPublicRoomDto.from(room)),
    };
  }
}

@ApiSchema({ name: 'PublicCinemaConcession' })
export class PublicCinemaConcessionDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, enum: CONCESSION_TYPES })
  type!: ConcessionType;

  @ApiProperty({ type: String })
  code!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, nullable: true })
  imageUrl!: string | null;

  @ApiProperty({ type: 'integer', description: 'Effective selling price in VND (0 is valid).' })
  effectivePrice!: number;

  /** Whitelists the public cinema concession catalog fields. */
  static from(concession: PublicCinemaConcession): PublicCinemaConcessionDto {
    return {
      id: concession.id,
      type: concession.type,
      code: concession.code,
      name: concession.name,
      description: concession.description,
      imageUrl: concession.imageUrl,
      effectivePrice: concession.effectivePrice,
    };
  }
}
