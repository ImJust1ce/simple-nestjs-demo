import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import fastifyCors from '@fastify/cors';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from '@fastify/helmet';
import compression from '@fastify/compress';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule, 
    new FastifyAdapter()
  );

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.port', 3000);
  const apiPrefix = configService.get<string>('app.apiPrefix', 'api');
  
  // Security and performance middlewares
  await app.register(helmet);
  await app.register(compression);
  
  // Enable CORS
  await app.register(fastifyCors, {
    origin: configService.get<string>('app.frontendUrl', 'http://localhost:3000'),
    credentials: true,
  });

  // Enable validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Set global prefix
  app.setGlobalPrefix(apiPrefix);

  // Start listening
  await app.listen(port, '0.0.0.0', () => {
    console.log(`Application is running on http://localhost:${port}/${apiPrefix}`);
  });
}

bootstrap();