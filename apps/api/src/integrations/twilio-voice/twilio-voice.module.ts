import { Module } from '@nestjs/common';
import { AccountsModule } from '../../accounts/accounts.module';
import { TwilioVoiceController } from './twilio-voice.controller';
import { TwilioVoiceService } from './twilio-voice.service';

@Module({
  imports: [AccountsModule],
  controllers: [TwilioVoiceController],
  providers: [TwilioVoiceService],
  exports: [TwilioVoiceService],
})
export class TwilioVoiceModule {}
