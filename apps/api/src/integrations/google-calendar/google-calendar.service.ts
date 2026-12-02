import { BadGatewayException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { GoogleAuth } from 'google-auth-library';
import { ReservationsRepository } from '../../reservations/reservations.repository';
import { GoogleCalendarClient } from './google-calendar.client';

const scope = 'https://www.googleapis.com/auth/calendar.events';

@Injectable()
export class GoogleCalendarService {
  private readonly client?: GoogleCalendarClient;

  constructor(private readonly reservations: ReservationsRepository) {
    const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim();
    const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
    const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replaceAll('\\n', '\n').trim();
    if (calendarId && clientEmail && privateKey) {
      const auth = new GoogleAuth({
        credentials: { client_email: clientEmail, private_key: privateKey },
        scopes: [scope],
      });
      this.client = new GoogleCalendarClient(auth, calendarId);
    }
  }

  get enabled() {
    return Boolean(this.client);
  }

  async addReminder(accountId: string, id: string) {
    if (!this.client) throw new ServiceUnavailableException('Google Calendar is not configured.');
    const reservation = await this.reservations.findReminder(accountId, id);
    if (!reservation) throw new NotFoundException('Reservation not found.');
    if (reservation.status !== 'ACTIVE') throw new ConflictException('Only active reservations can be added to the calendar.');

    try {
      return await this.client.ensureReminder(reservation.id, reservation.book.title, reservation.createdAt);
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new BadGatewayException('Google Calendar could not save the reminder.');
    }
  }
}
