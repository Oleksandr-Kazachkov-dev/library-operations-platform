import { Body, Controller, Get, Header, Headers, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AccountGuard } from '../accounts';
import { GoogleCalendar } from './google-calendar';
import { TwilioVoice } from './twilio-voice';

type MemberRequest = { accountId: string };

@ApiTags('Integrations')
@Controller('api/integrations')
export class IntegrationsController {
  constructor(private readonly calendar: GoogleCalendar, private readonly voice: TwilioVoice) {}

  @Get('status')
  status() {
    return { googleCalendar: this.calendar.enabled, twilioVoice: this.voice.enabled };
  }

  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Put('google-calendar/reservations/:id')
  addCalendarReminder(@Req() req: MemberRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.calendar.addReminder(req.accountId, id);
  }

  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @Post('twilio/voice-token')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  voiceToken(@Req() req: MemberRequest) {
    return this.voice.issueToken(req.accountId);
  }

  @Post('twilio/voice')
  @HttpCode(200)
  @Header('Content-Type', 'text/xml; charset=utf-8')
  voiceWebhook(@Headers('x-twilio-signature') signature: string | undefined, @Body() form: Record<string, string>) {
    return this.voice.respond(signature, form);
  }
}
