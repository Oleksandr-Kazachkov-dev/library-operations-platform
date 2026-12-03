import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { IsJWT, MaxLength } from 'class-validator';
import { LabGuard } from '../shared/lab.guard';
import { FirebaseService } from './firebase.service';

class VerifyIdentityDto {
  @IsJWT()
  @MaxLength(8192)
  idToken!: string;
}

@Controller('api/identity')
@UseGuards(LabGuard)
export class IdentityController {
  constructor(private readonly firebase: FirebaseService) {}

  @Post('verify')
  @HttpCode(200)
  verify(@Body() dto: VerifyIdentityDto) {
    return this.firebase.verify(dto.idToken);
  }
}
