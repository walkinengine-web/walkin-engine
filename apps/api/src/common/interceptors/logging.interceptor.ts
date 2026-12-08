import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { TenantId } from '../decorators/tenant.decorator';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url } = request;
    const tenantId = request.tenantId || 'anonymous';

    console.log(`[${tenantId}] ${method} ${url} - Request started`);

    return next.handle().pipe(
      tap(() => {
        console.log(`[${tenantId}] ${method} ${url} - Request completed`);
      }),
    );
  }
}
