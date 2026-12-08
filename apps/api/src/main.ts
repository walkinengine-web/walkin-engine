import './env';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { TenantGuard } from './common/guards/tenant.guard';
import { ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

async function bootstrap() {
  // Fail fast: a paid SaaS must never run on the default JWT secret.
  if (process.env.NODE_ENV === 'production' && !process.env.AUTH_SECRET) {
    console.error('FATAL: AUTH_SECRET must be set in production.');
    process.exit(1);
  }

  // Monitoring: initialize Sentry only when a DSN is configured.
  const sentryDsn = process.env.SENTRY_DSN;
  if (sentryDsn) {
    try {
      const Sentry = await import('@sentry/node');
      Sentry.init({ dsn: sentryDsn, environment: process.env.NODE_ENV });
      console.log('Sentry initialized');
    } catch {
      console.warn('Sentry init failed — continuing without it');
    }
  }

  // rawBody: true — exposes the true raw request buffer on `req.rawBody` so the
  // Razorpay webhook signature check hashes the exact bytes the sender signed
  // (re-serializing the parsed JSON is not byte-stable across senders).
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.use(helmet());

  // CORS_ORIGINS (comma-separated) when present — production can serve both
  // the IP-mode origin and the domain origins from a single build.
  const corsOrigins = process.env.CORS_ORIGINS?.split(',').filter(Boolean);
  app.enableCors({
    origin:
      corsOrigins && corsOrigins.length > 0
        ? corsOrigins
        : process.env.APP_URL || 'http://localhost:3000',
    credentials: true,
  });

  // Instantiate the global guards directly. Nest's DI creates them with the
  // same shared Reflector, so `new X(reflector)` is behavior-identical and
  // keeps the Jwt → Tenant → Roles ordering intact.
  const reflector = new Reflector();
  app.useGlobalGuards(
    new JwtAuthGuard(reflector),
    new TenantGuard(reflector),
    new RolesGuard(reflector),
  );
  app.useGlobalPipes(new ValidationPipe({ transform: true, forbidNonWhitelisted: false }));

  const swaggerConfig = new DocumentBuilder()
    .setTitle('WalkIn Engine API')
    .setDescription('Autonomous AI Local Business Growth Platform API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = parseInt(process.env.PORT || '3001', 10);
  await app.listen(port);

  console.log(`WalkIn Engine API running on port ${port}`);
  console.log(`API Documentation: http://localhost:${port}/api/docs`);
  console.log(`Health Check: http://localhost:${port}/health`);
}

bootstrap().catch(err => {
  console.error('Failed to start WalkIn Engine API:', err);
  process.exit(1);
});
