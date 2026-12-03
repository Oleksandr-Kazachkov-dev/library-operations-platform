import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { LabGuard } from '../shared/lab.guard';
import { ShotsService } from './shots.service';

class ShotsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60000)
  csv!: string;
}

@Controller('api/shots')
@UseGuards(LabGuard)
export class ShotsController {
  constructor(private readonly shots: ShotsService) {}

  @Post('summary')
  @HttpCode(200)
  summary(@Body() dto: ShotsDto) {
    return this.shots.summarize(dto.csv);
  }
}
