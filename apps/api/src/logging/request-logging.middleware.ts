import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

type Request = IncomingMessage & { route?: { path?: string } };

@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: ServerResponse, next: () => void) {
    const requestId = randomUUID();
    const started = process.hrtime.bigint();
    res.setHeader('X-Request-Id', requestId);

    res.once('close', () => {
      const status = res.writableFinished ? res.statusCode : 499;
      const entry = {
        event: 'http.request', requestId, method: req.method,
        route: req.route?.path ?? 'unmatched', status,
        durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
      };
      if (status >= 500) this.logger.error(entry);
      else this.logger.log(entry);
    });

    next();
  }
}
