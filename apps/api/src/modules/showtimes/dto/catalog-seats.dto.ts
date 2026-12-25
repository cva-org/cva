import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { SEAT_AVAILABILITIES, type SeatAvailability } from '@repo/contracts';
import type { ScreeningSeatInventory } from '#/modules/cinemas/layouts/layouts.model.js';
import { SeatBaseDto } from '#/modules/cinemas/seats/dto/seats.dto.js';

@ApiSchema({ name: 'ScreeningSeat' })
export class ScreeningSeatDto extends SeatBaseDto {
  @ApiProperty({ type: String, enum: SEAT_AVAILABILITIES })
  availability!: SeatAvailability;
}

@ApiSchema({ name: 'ScreeningSeatInventory' })
export class ScreeningSeatInventoryDto {
  @ApiProperty({ type: String, format: 'uuid' })
  showtimeId!: string;

  @ApiProperty({ type: String, format: 'uuid' })
  layoutId!: string;

  @ApiProperty({ type: 'integer' })
  version!: number;

  @ApiProperty({ type: 'integer' })
  gridRows!: number;

  @ApiProperty({ type: 'integer' })
  gridCols!: number;

  @ApiProperty({ type: 'integer' })
  capacity!: number;

  @ApiProperty({ type: [ScreeningSeatDto] })
  seats!: ScreeningSeatDto[];

  static from(inventory: ScreeningSeatInventory): ScreeningSeatInventoryDto {
    return {
      showtimeId: inventory.showtimeId,
      layoutId: inventory.layoutId,
      version: inventory.version,
      gridRows: inventory.gridRows,
      gridCols: inventory.gridCols,
      capacity: inventory.capacity,
      seats: inventory.seats.map((seat) => ({
        ...SeatBaseDto.from(seat),
        availability: seat.availability,
      })),
    };
  }
}
