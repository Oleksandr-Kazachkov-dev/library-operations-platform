import { BadGatewayException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { GoogleAuth } from 'google-auth-library';
import { Database } from '../database';

const scope = 'https://www.googleapis.com/auth/calendar.events';
const dayMs = 24 * 60 * 60 * 1000;
type CalendarEvent = { id: string; htmlLink?: string; status?: string };
type CalendarTransport = {
  request<T>(options: { url: string; method: 'GET' | 'POST'; data?: object; timeout: number; retry: boolean }): Promise<{ data: T }>;
};

function statusOf(error: unknown) {
  return (error as { response?: { status?: number } } | undefined)?.response?.status;
}

export class GoogleCalendarClient {
  constructor(private readonly transport: CalendarTransport, private readonly calendarId: string) {}

  async ensureReminder(reservationId: string, title: string, createdAt: Date) {
    // Google Calendar accepts base32hex characters for client-generated event IDs.
    const id = 'lib' + reservationId.replaceAll('-', '').toLowerCase();
    const due = new Date(createdAt.getTime() + 14 * dayMs);
    const date = due.toISOString().slice(0, 10);
    const nextDate = new Date(due.getTime() + dayMs).toISOString().slice(0, 10);
    const url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(this.calendarId) + '/events';
    let event: CalendarEvent;

    try {
      const response = await this.transport.request<CalendarEvent>({
        url, method: 'POST', timeout: 8000, retry: false,
        data: {
          id, summary: 'Return: ' + title, description: 'Due date from Library Operations.',
          start: { date }, end: { date: nextDate },
        },
      });
      event = response.data;
    } catch (error) {
      if (statusOf(error) !== 409) throw error;
      const response = await this.transport.request<CalendarEvent>({
        url: url + '/' + id, method: 'GET', timeout: 8000, retry: false,
      });
      event = response.data;
    }

    if (event.status === 'cancelled') {
      throw new ConflictException('This reminder was deleted in Google Calendar. Restore it there to use it again.');
    }

    return { eventId: event.id, htmlLink: event.htmlLink, dueDate: date };
  }
}

@Injectable()
export class GoogleCalendar {
  private readonly client?: GoogleCalendarClient;

  constructor(private readonly database: Database) {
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
    const reservation = await this.database.reservation.findFirst({
      where: { accountId, id },
      select: { id: true, createdAt: true, status: true, book: { select: { title: true } } },
    });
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
