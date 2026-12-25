import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext } from '#/modules/audit-logs/audit-context.js';
import {
  CreatePriceListDto,
  ListPriceListsQueryDto,
  PriceListDetailDto,
  PriceListDto,
  UpdatePriceListDto,
} from './dto/price-lists.dto.js';
import { PriceListsService } from './price-lists.service.js';

const ERRORS =
  'Returns 404 PRICE_LIST.CINEMA_NOT_FOUND for an unknown or closed cinema, 404 PRICE_LIST.SEAT_TYPE_NOT_FOUND naming every unknown seat type, ' +
  '409 PRICE_LIST.OVERLAP when another active list of the same scope (the same cinema, or chain-wide) shares a date';

const IN_USE =
  '409 PRICE_LIST.IN_USE when a published screening still on sale would be left without a base price for one of its seat types';

@Controller('admin/price-lists')
@ApiTags('Pricing')
@ApiSurface('admin')
@RequirePermission('price-lists:manage')
export class AdminPriceListsController {
  constructor(private readonly priceLists: PriceListsService) {}

  @Get()
  @Operation({
    operationId: 'listPriceLists',
    summary: 'List price lists (admin)',
    description:
      'Filters by cinemaId, scope (chain or cinema), active and a business date inside the range. Newest ranges first.',
    response: Paginated(PriceListDto),
  })
  async list(@Query() query: ListPriceListsQueryDto) {
    const { items, total } = await this.priceLists.list(query);
    return Paged.of(
      items.map((list) => PriceListDto.from(list)),
      total,
      query,
    );
  }

  @Post()
  @Operation({
    operationId: 'createPriceList',
    summary: 'Create a price list (admin)',
    description:
      'cinemaId null applies to the whole chain and validTo null never ends; both dates are inclusive business dates. ' +
      'A cinema list and the chain list may share dates; the cinema wins per component. ' +
      ERRORS +
      '.',
    status: 201,
    response: PriceListDetailDto,
    errors: [404, 409],
  })
  async create(
    @Body() { validTo, ...body }: CreatePriceListDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    const input = { ...body, validTo: validTo ?? null };
    return PriceListDetailDto.from(await this.priceLists.create(input, auditContext(auth, req)));
  }

  @Get(':id')
  @Operation({
    operationId: 'getPriceList',
    summary: 'Read a price list with its four groups (admin)',
    response: PriceListDetailDto,
    errors: [404],
  })
  async get(@Param() { id }: LowercaseIdParamsDto) {
    return PriceListDetailDto.from(await this.priceLists.get(id));
  }

  @Patch(':id')
  @Operation({
    operationId: 'updatePriceList',
    summary: 'Update a price list (admin)',
    description:
      'Missing fields and groups are kept; a sent group replaces its rows and [] clears it. ' +
      'The result is checked as a whole. Returns 404 PRICE_LIST.NOT_FOUND, 422 PRICE_LIST.INVALID_DATES when validTo ends before validFrom, ' +
      ERRORS +
      ', and ' +
      IN_USE +
      '. Prices already on orders never change.',
    response: PriceListDetailDto,
    errors: [404, 409, 422],
  })
  async update(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: UpdatePriceListDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return PriceListDetailDto.from(await this.priceLists.update(id, body, auditContext(auth, req)));
  }

  @Delete(':id')
  @Operation({
    operationId: 'deletePriceList',
    summary: 'Delete a price list (admin)',
    description:
      'Returns 404 PRICE_LIST.NOT_FOUND and ' + IN_USE + '. Deactivate it to keep the history.',
    status: 204,
    errors: [404, 409],
  })
  async delete(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    await this.priceLists.delete(id, auditContext(auth, req));
  }
}
