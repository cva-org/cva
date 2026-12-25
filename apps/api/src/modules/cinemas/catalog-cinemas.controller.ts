import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '#/common/auth/index.js';
import { ApiSurface, Operation, Paginated } from '#/common/openapi/index.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { CatalogCinemasService } from './catalog-cinemas.service.js';
import { CinemaException } from './cinemas.errors.js';
import {
  CinemaPublicDetailDto,
  CinemaPublicDto,
  CinemaSlugParamsDto,
  ListCatalogCinemasQueryDto,
  ListPublicCinemaConcessionsQueryDto,
  PublicCinemaConcessionDto,
} from './dto/catalog-cinemas.dto.js';
import { CINEMA_SLUG_PATTERN } from './dto/fields.js';
import { CatalogConcessions } from './ports/catalog-concessions.js';

const VISIBILITY =
  'Only active cinemas, chain-wide and never restricted by staff cinema scope; draft, inactive and closed cinemas never appear. ';

@Controller('catalog/cinemas')
@ApiSurface('user')
export class CatalogCinemasController {
  constructor(
    private readonly cinemas: CatalogCinemasService,
    private readonly concessions: CatalogConcessions,
  ) {}

  @ApiTags('Cinemas')
  @Get()
  @Public()
  @Operation({
    operationId: 'listCatalogCinemas',
    summary: 'List public cinemas',
    description:
      VISIBILITY +
      'Filters by q (name, slug, street address, ward or province) and exact province before counting. ' +
      'Sort by name or province (defaults to name:asc).',
    response: Paginated(CinemaPublicDto),
  })
  async list(@Query() query: ListCatalogCinemasQueryDto) {
    const page = await this.cinemas.list({
      ...query,
      q: query.q || undefined,
      province: query.province || undefined,
    });
    return Paged.of(
      page.items.map((item) => CinemaPublicDto.from(item)),
      page.total,
      query,
    );
  }

  @ApiTags('Cinemas')
  @Get(':slug')
  @Public()
  @Operation({
    operationId: 'getCatalogCinema',
    summary: 'Get a public cinema by slug',
    description:
      VISIBILITY +
      'Includes address, contact phone, id/slug for screening lookup, and active auditorium summaries without seat layouts or internal codes. ' +
      'Returns 404 CINEMA.NOT_FOUND for hidden or unknown slugs.',
    response: CinemaPublicDetailDto,
    errors: [404],
  })
  async getBySlug(@Param() { slug }: CinemaSlugParamsDto) {
    if (!CINEMA_SLUG_PATTERN.test(slug)) {
      throw new CinemaException('CINEMA.NOT_FOUND', 'Cinema not found');
    }
    return CinemaPublicDetailDto.from(await this.cinemas.getBySlug(slug));
  }

  @ApiTags('Concessions')
  @Get(':id/concessions')
  @Public()
  @Operation({
    operationId: 'listCatalogCinemaConcessions',
    summary: 'List public concession offerings for an active cinema',
    description:
      'Optionally filter by type (food, drink or combo). Returns active catalog concessions with active offerings at an active cinema, including server-computed `effectivePrice` (0 is valid; null override inherits catalog price). ' +
      'Returns 404 CONCESSION.NOT_FOUND when the cinema does not exist or is not active.',
    response: Paginated(PublicCinemaConcessionDto),
    errors: [404],
  })
  async listConcessions(
    @Param() { id }: LowercaseIdParamsDto,
    @Query() query: ListPublicCinemaConcessionsQueryDto,
  ) {
    const page = await this.concessions.listPublic(id, query);
    return Paged.of(
      page.items.map((item) => PublicCinemaConcessionDto.from(item)),
      page.total,
      query,
    );
  }
}
