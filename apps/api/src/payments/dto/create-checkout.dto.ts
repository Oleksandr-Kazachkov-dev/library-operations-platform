import { ApiProperty } from '@nestjs/swagger';
import { PaymentKind, PaymentProvider } from '@prisma/client';
import { IsEnum, IsUUID } from 'class-validator';

export class CreateCheckoutDto {
  @ApiProperty({ enum: PaymentProvider })
  @IsEnum(PaymentProvider)
  provider!: PaymentProvider;

  @ApiProperty({ enum: PaymentKind })
  @IsEnum(PaymentKind)
  kind!: PaymentKind;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  idempotencyKey!: string;
}
