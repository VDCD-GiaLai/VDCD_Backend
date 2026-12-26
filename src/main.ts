import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { WinstonModule } from 'nest-winston';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { loggerConfig } from './config/logger.config';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { json, NextFunction, Request, Response } from 'express';

import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';

async function bootstrap() {
  const logger = WinstonModule.createLogger(loggerConfig);

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger,
    // Cần nguyên văn body để kiểm chữ ký webhook Zalo
    rawBody: true,
  });

  // Trust reverse proxy (Caddy) so rate-limiting & client IP detection use X-Forwarded-For
  app.set('trust proxy', 1);

  // Security
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());
  // Nội dung dán từ Word lớn hơn giới hạn 100kb mặc định. Phải bọc hàm: nếu gắn
  // thẳng json() thì Nest tưởng đã có jsonParser và bỏ bộ đọc JSON của mọi API khác
  const largeJson = json({ limit: '2mb' });
  app.use(
    '/api/v1/admin/ai/smart-import',
    (req: Request, res: Response, next: NextFunction) =>
      largeJson(req, res, next),
  );
  app.enableCors({
    origin: (origin, callback) => {
      const allowedOrigins = process.env.CORS_ORIGINS?.split(',') ?? [];
      // Allow requests with no origin (server-to-server, curl, etc.)
      if (!origin) {
        callback(null, true);
        return;
      }
      // In non-production, allow all origins (reflect the request origin)
      if (process.env.NODE_ENV !== 'production') {
        callback(null, origin);
        return;
      }
      // In production, only allow whitelisted origins
      if (allowedOrigins.includes(origin)) {
        callback(null, origin);
      } else {
        callback(null, false);
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  // Serve static files (uploads)
  app.useStaticAssets(join(__dirname, '..', 'public'), {
    prefix: '/public/',
  });

  // Global prefix
  app.setGlobalPrefix('api/v1');

  // Pipes
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Filters & interceptors
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new TransformInterceptor(),
  );

  // Graceful shutdown
  app.enableShutdownHooks();

  // Swagger — only enable in development mode
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('VDCD API')
      .setDescription('VDCD Backend API Documentation')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = process.env.PORT ?? 3001;
  // Mặc định Node cắt request sau 5 phút, clip 200MB qua mạng chậm cần lâu hơn
  const server = await app.listen(port);
  server.requestTimeout = 30 * 60 * 1000;

  logger.log(`🚀 API running on http://localhost:${port}/api/v1`, 'Bootstrap');
  logger.log(`📋 Environment: ${process.env.NODE_ENV}`, 'Bootstrap');
  logger.log(
    '🏢 Organization module ready with full about-us support',
    'Bootstrap',
  );
}

bootstrap().catch((err) => {
  new Logger('Bootstrap').error('Failed to start application', err);
  process.exit(1);
});
