import { Injectable } from '@nestjs/common';
import { exhaustMap, map, takeUntil, timer } from 'rxjs';
import { NotificationsRepository } from './notifications.repository';

@Injectable()
export class NotificationsService {
  constructor(private readonly repository: NotificationsRepository) {}

  recent(accountId: string) {
    return this.repository.recent(accountId);
  }

  stream(accountId: string, expiresAt: number) {
    return timer(0, 1500).pipe(
      exhaustMap(() => this.recent(accountId)),
      map((data) => ({ data, type: 'notifications' })),
      takeUntil(timer(Math.max(0, expiresAt - Date.now()))),
    );
  }
}
