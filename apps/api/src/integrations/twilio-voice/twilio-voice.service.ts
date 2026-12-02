import { ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import twilio from 'twilio';

function readConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const apiKeySid = process.env.TWILIO_API_KEY_SID?.trim();
  const apiKeySecret = process.env.TWILIO_API_KEY_SECRET?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const appSid = process.env.TWILIO_TWIML_APP_SID?.trim();
  const webhookUrl = process.env.TWILIO_VOICE_WEBHOOK_URL?.trim();
  if (accountSid && apiKeySid && apiKeySecret && authToken && appSid && webhookUrl) {
    return { accountSid, apiKeySid, apiKeySecret, authToken, appSid, webhookUrl };
  }
}

@Injectable()
export class TwilioVoiceService {
  private readonly config = readConfig();

  get enabled() {
    return Boolean(this.config);
  }

  issueToken(accountId: string) {
    const { accountSid, apiKeySid, apiKeySecret, appSid } = this.requireConfig();
    const { AccessToken } = twilio.jwt;
    const token = new AccessToken(accountSid, apiKeySid, apiKeySecret, { identity: 'library-' + accountId, ttl: 300 });
    token.addGrant(new AccessToken.VoiceGrant({ outgoingApplicationSid: appSid }));
    return { token: token.toJwt() };
  }

  respond(signature: string | undefined, form: Record<string, string>) {
    const config = this.requireConfig();
    if (!signature || form?.AccountSid !== config.accountSid ||
        !twilio.validateRequest(config.authToken, signature, config.webhookUrl, form)) {
      throw new ForbiddenException('Invalid Twilio signature.');
    }

    const response = new twilio.twiml.VoiceResponse();
    response.say('Welcome to the Library Operations desk. You can manage reservations in your library dashboard.');
    response.hangup();
    return response.toString();
  }

  private requireConfig() {
    if (!this.config) throw new ServiceUnavailableException('Twilio Voice is not configured.');
    return this.config;
  }
}
