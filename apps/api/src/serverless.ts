import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { configureApp } from './bootstrap/configure-app';

import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';

let cached: Promise<(req: Request, res: Response) => void> | null = null;

async function createApp(): Promise<(req: Request, res: Response) => void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
  });
  configureApp(app);
  await app.init();
  return app.getHttpAdapter().getInstance() as (req: Request, res: Response) => void;
}

export async function createServerlessApp(): Promise<(req: Request, res: Response) => void> {
  if (cached === null) {
    cached = createApp();
  }
  return cached;
}

export async function handler(req: Request, res: Response): Promise<void> {
  const app = await createServerlessApp();
  app(req, res);
}
