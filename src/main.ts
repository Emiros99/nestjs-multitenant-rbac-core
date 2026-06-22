import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // Secure HTTP headers (CSP, HSTS, etc.).
  app.use(helmet());

  // Global input validation and transformation. `forbidNonWhitelisted`
  // rejects any payload carrying properties not declared on the DTO, which
  // is a strong defence against mass-assignment style attacks.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const configService = app.get(ConfigService);
  const nodeEnv = configService.get<string>('NODE_ENV');
  const port = configService.get<number>('PORT', 3000);

  // Only expose interactive API docs outside of production.
  if (nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('NestJS Multi-Tenant RBAC Core')
      .setDescription(
        'Production-ready multi-tenant boilerplate with RBAC, JWT auth and tenant isolation.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);
  }

  await app.listen(port);
}

// Surface any bootstrap failure and exit non-zero so process managers restart it.
bootstrap().catch((error) => {
  console.error('Application bootstrap failed:', error);
  process.exit(1);
});
