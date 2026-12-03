import { BadGatewayException, Injectable } from '@nestjs/common';
import { JWT } from 'google-auth-library';
import { live } from '../shared/lab.guard';
import { required } from '../shared/provider-request';

type Message = { id: string; threadId: string; payload?: { headers?: { name: string; value: string }[] } };
const base = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';

@Injectable()
export class GmailService {
  private client?: JWT;

  async inbox() {
    if (!live()) {
      return [
        { id: 'm1', threadId: 't1', subject: 'Demo pilot scheduling', from: 'pilot@example.test', date: 'Wed, 2 Dec 2026 10:00:00 GMT' },
        { id: 'm2', threadId: 't2', subject: 'Booking notes for the operations team', from: 'operations@example.test', date: 'Tue, 1 Dec 2026 16:00:00 GMT' },
      ];
    }
    const client = this.client ??= new JWT({
      email: required('GMAIL_SERVICE_ACCOUNT_EMAIL'),
      key: required('GMAIL_SERVICE_ACCOUNT_PRIVATE_KEY').replaceAll('\\n', '\n'),
      subject: required('GMAIL_DELEGATED_MAILBOX'),
      scopes: ['https://www.googleapis.com/auth/gmail.metadata'],
    });
    try {
      const { data } = await client.request<{ messages?: { id: string }[] }>({
        url: base + '?maxResults=8&labelIds=INBOX', timeout: 8000, retry: false,
      });
      const messages = await Promise.all((data.messages ?? []).map(async ({ id }) => {
        const { data: item } = await client.request<Message>({
          url: base + '/' + encodeURIComponent(id) + '?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date',
          timeout: 8000, retry: false,
        });
        const headers = new Map((item.payload?.headers ?? []).map(({ name, value }) => [name.toLowerCase(), value]));
        return { id: item.id, threadId: item.threadId, subject: headers.get('subject') ?? '', from: headers.get('from') ?? '', date: headers.get('date') ?? '' };
      }));
      return messages;
    } catch {
      throw new BadGatewayException('Gmail could not read mailbox metadata.');
    }
  }
}
