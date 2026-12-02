import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { LoginDto } from './login.dto';

export class RegisterDto extends LoginDto {
  @ApiProperty({ example: 'Demo Reader' })
  @IsString()
  @Length(2, 80)
  @Matches(/\S/)
  name!: string;
}
