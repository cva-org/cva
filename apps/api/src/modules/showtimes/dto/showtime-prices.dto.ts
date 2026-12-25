import { ApiProperty, ApiSchema, type ApiPropertyOptions } from '@nestjs/swagger';
import type { ScreeningPrice } from '../ports/schedule-pricing.js';

const AMOUNT = { type: 'integer', minimum: 0 } satisfies ApiPropertyOptions;

@ApiSchema({ name: 'ShowtimeSeatPrice' })
export class ShowtimeSeatPriceDto {
  @ApiProperty({ type: String })
  seatTypeCode!: string;

  @ApiProperty(AMOUNT)
  amount!: number;

  @ApiProperty({ type: 'integer', minimum: 1 })
  maxOccupancy!: number;
}

@ApiSchema({ name: 'ShowtimePriceBreakdown' })
export class ShowtimePriceBreakdownDto {
  @ApiProperty(AMOUNT)
  base!: number;

  @ApiProperty(AMOUNT)
  dimensionAmount!: number;

  @ApiProperty(AMOUNT)
  experienceAmount!: number;

  @ApiProperty(AMOUNT)
  weekdayAmount!: number;
}

@ApiSchema({ name: 'ShowtimeSeatPricePreview' })
export class ShowtimeSeatPricePreviewDto extends ShowtimeSeatPriceDto {
  @ApiProperty({ type: ShowtimePriceBreakdownDto })
  breakdown!: ShowtimePriceBreakdownDto;
}

class ShowtimePricesDto {
  @ApiProperty({ type: String, format: 'uuid' })
  showtimeId!: string;

  @ApiProperty({ type: String, enum: ['VND'] })
  currency!: 'VND';
}

@ApiSchema({ name: 'PublicShowtimePrices' })
export class PublicShowtimePricesDto extends ShowtimePricesDto {
  @ApiProperty({ type: [ShowtimeSeatPriceDto] })
  prices!: ShowtimeSeatPriceDto[];

  static from(showtimeId: string, rows: ScreeningPrice[]): PublicShowtimePricesDto {
    const prices = rows.map(({ seatTypeCode, amount, maxOccupancy }) => ({
      seatTypeCode,
      amount,
      maxOccupancy,
    }));
    return { showtimeId, currency: 'VND', prices };
  }
}

@ApiSchema({ name: 'PreviewShowtimePrices' })
export class PreviewShowtimePricesDto extends ShowtimePricesDto {
  @ApiProperty({ type: [ShowtimeSeatPricePreviewDto] })
  prices!: ShowtimeSeatPricePreviewDto[];

  static from(showtimeId: string, prices: ScreeningPrice[]): PreviewShowtimePricesDto {
    return { showtimeId, currency: 'VND', prices };
  }
}
