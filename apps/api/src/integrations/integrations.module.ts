import { Module } from '@nestjs/common';
import { GoogleCalendarModule } from './google-calendar/google-calendar.module';
import { IntegrationsController } from './integrations.controller';
import { TwilioVoiceModule } from './twilio-voice/twilio-voice.module';

@Module({ imports: [GoogleCalendarModule, TwilioVoiceModule], controllers: [IntegrationsController] })
export class IntegrationsModule {}
