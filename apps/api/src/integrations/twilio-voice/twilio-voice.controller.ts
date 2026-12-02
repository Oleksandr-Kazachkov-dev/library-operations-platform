import { Body, Controller, Header, Headers, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountGuard, AccountRequest } from '../../accounts/account.guard';
import { TwilioVoiceService } from './twilio-voice.service';

@ApiTags('Integrations')
@Controller('api/integrations/twilio')
export class TwilioVoiceController {
  constructor(private readonly service: TwilioVoiceService) {}

  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Post('voice-token')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  issueToken(@Req() req: AccountRequest) {
    return this.service.issueToken(req.accountId);
  }

  @Post('voice')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  voiceWebhook(@Headers('x-twilio-signature') signature: string | undefined, @Body() form: Record<string, string>) {
    return this.service.respond(signature, form);
  }
}
