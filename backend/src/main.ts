
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

  // 1. Security headers
  app.use(helmet());

  // 2. CORS configuration
  // Native mobile apps and server-to-server webhooks
  // do not depend on browser CORS.
  const allowedOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
    ],
  });

  // 3. Global validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  // 4. Global exception handling
  app.useGlobalFilters(new AllExceptionsFilter());

  // 5. Listen on all network interfaces
  const port = Number(process.env.PORT ?? 3000);
  const host = '0.0.0.0';

  await app.listen(port, host);

  Logger.log(
    `Chowlin API listening at http://${host}:${port}`,
    'Bootstrap',
  );

  Logger.log(
    `Local network address: http://10.213.127.131:${port}`,
    'Bootstrap',
  );
}

void bootstrap();
