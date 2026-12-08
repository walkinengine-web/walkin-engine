import { ExceptionFilter, Catch, ArgumentsHost, HttpException } from '@nestjs/common';
import { Request, Response } from 'express';
import * as Sentry from '@sentry/node';

@Catch(HttpException)
export class SentryExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status = exception.getStatus();
    const message = exception.getResponse() || exception.message;

    Sentry.captureException(exception, {
      extra: {
        url: request.url,
        method: request.method,
        body: request.body,
        user: request.user,
      },
    });

    response.status(status).json({
      success: false,
      statusCode: status,
      message: typeof message === 'string' ? message : message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
