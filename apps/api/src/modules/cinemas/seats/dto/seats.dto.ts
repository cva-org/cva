import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { RejectUnknown } from '@repo/backend';
import { SEAT_STATUSES, type SeatStatus } from '@repo/contracts';
import { IsIn } from 'class-validator';
import {
  buildSeatCode,
  type LayoutSeat,
  type SeatWithDetails,
} from '../../layouts/layouts.model.js';

@ApiSchema({ name: 'UpdateSeatStatusRequest' })
@RejectUnknown()
export class UpdateSeatStatusDto {
  @ApiProperty({ type: String, enum: SEAT_STATUSES })
  @IsIn(SEAT_STATUSES)
  status!: SeatStatus;
}

/** Fields shared by the seat, the layout viewer and the public seat map. */
@ApiSchema({ name: 'RoomLayoutSeat' })
export class SeatBaseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'integer' })
  x!: number;

  @ApiProperty({ type: 'integer' })
  y!: number;

  @ApiProperty({ type: 'integer' })
  width!: number;

  @ApiProperty({ type: 'integer' })
  maxOccupancy!: number;

  @ApiProperty({ type: String })
  seatTypeCode!: string;

  @ApiProperty({ type: String })
  rowLabel!: string;

  @ApiProperty({ type: 'integer' })
  columnNumber!: number;

  @ApiProperty({ type: String })
  seatCode!: string;

  @ApiProperty({ type: String, enum: SEAT_STATUSES })
  status!: SeatStatus;

  static from(seat: LayoutSeat): SeatBaseDto {
    return {
      id: seat.id,
      x: seat.x,
      y: seat.y,
      width: seat.width,
      maxOccupancy: seat.maxOccupancy,
      seatTypeCode: seat.seatTypeCode,
      rowLabel: seat.rowLabel,
      columnNumber: seat.columnNumber,
      seatCode: buildSeatCode(seat.rowLabel, seat.columnNumber),
      status: seat.status,
    };
  }
}

@ApiSchema({ name: 'Seat' })
export class SeatDto extends SeatBaseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  layoutId!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  static override from(seat: SeatWithDetails): SeatDto {
    return {
      ...SeatBaseDto.from(seat),
      layoutId: seat.layoutId,
      createdAt: seat.createdAt.toISOString(),
      updatedAt: seat.updatedAt.toISOString(),
    };
  }
}
