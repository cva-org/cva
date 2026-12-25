import type { Type } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '#/common/responses/pagination-meta.dto.js';
import { schemaNameOf } from './schema-name.js';

export type EnvelopeKind = 'single' | 'list' | 'page';

/** Published names that do not follow `<Dto>Response`, `<Dto>sResponse` or `<Dto>Page`. */
const NAMES: Readonly<Record<string, string>> = {
  'page:RoomLayoutSummary': 'RoomLayoutPage',
  'single:BulkShowtimesResult': 'BulkShowtimesResponse',
  'single:RegisteredEmail': 'RegisterResponse',
};

const envelopes = new Map<string, { dto: Type<unknown>; envelope: Type<unknown> }>();

/** One named class per envelope, so generated clients keep names such as `CinemaAdminPage`. */
export function envelopeOf(dto: Type<unknown>, kind: EnvelopeKind, name?: string): Type<unknown> {
  const schemaName = name ?? defaultName(schemaNameOf(dto), kind);
  const known = envelopes.get(schemaName);
  if (known) {
    if (known.dto !== dto) throw new Error(`Envelope ${schemaName} is used for two DTOs`);
    return known.envelope;
  }
  const envelope = createEnvelope(schemaName, dto, kind);
  envelopes.set(schemaName, { dto, envelope });
  return envelope;
}

function defaultName(dto: string, kind: EnvelopeKind): string {
  const suffix = { single: 'Response', list: 'sResponse', page: 'Page' }[kind];
  return NAMES[`${kind}:${dto}`] ?? `${dto}${suffix}`;
}

function createEnvelope(name: string, dto: Type<unknown>, kind: EnvelopeKind): Type<unknown> {
  class Envelope {
    @ApiProperty({ type: Boolean, enum: [true] })
    success!: true;

    @ApiProperty({ type: String })
    message!: string;

    @ApiProperty({ type: String, format: 'date-time' })
    timestamp!: string;
  }
  ApiProperty({ type: () => dto, isArray: kind !== 'single' })(Envelope.prototype, 'data');
  if (kind === 'page') {
    ApiProperty({ type: () => PaginationMetaDto })(Envelope.prototype, 'meta');
  }
  Object.defineProperty(Envelope, 'name', { value: name });
  return Envelope;
}
