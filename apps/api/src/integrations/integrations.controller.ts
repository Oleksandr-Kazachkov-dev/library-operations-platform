import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GoogleCalendarService } from './google-calendar/google-calendar.service';
import { TwilioVoiceService } from './twilio-voice/twilio-voice.service';

@ApiTags('Integrations')
@Controller('api/integrations')
export class IntegrationsController {
  constructor(private readonly calendar: GoogleCalendarService, private readonly voice: TwilioVoiceService) {}

  @Get('status')
  status() {
    return { googleCalendar: this.calendar.enabled, twilioVoice: this.voice.enabled };
  }
}
