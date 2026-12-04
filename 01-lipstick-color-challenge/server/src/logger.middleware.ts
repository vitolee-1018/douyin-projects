import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';

@Injectable()
export class LoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const method = req.method || 'GET';
    const url = req.url || '/';
    const headers = req.headers || {};
    const start = Date.now();

    const meta = {
      hasOpenId: Boolean(headers['x-tt-openid']),
      hasDelegateToken: Boolean(headers['x-dy-delegatetoken']),
      logid: typeof headers['x-tt-logid'] === 'string' ? headers['x-tt-logid'] : undefined,
    };

    this.logger.log(`→ ${method} ${url} meta=${JSON.stringify(meta)}`);

    res.on('finish', () => {
      const ms = Date.now() - start;
      const statusCode = res.statusCode;
      const level = statusCode >= 400 ? 'error' : 'log';
      this.logger[level](`← ${method} ${url} ${statusCode} +${ms}ms`);
    });

    next();
  }
}
