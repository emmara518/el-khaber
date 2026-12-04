/**
 * Favorites module (docs/07_API.md §13).
 */

import { Module } from '@nestjs/common';

import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';

import { FavoritesController } from './favorites.controller';
import { FavoritesService } from './favorites.service';

@Module({
  // AuthModule provides JwtModule for the controllers' JwtAuthGuard;
  // AuditModule provides the shared audit logger (Task 10I foundation).
  imports: [AuthModule, AuditModule],
  controllers: [FavoritesController],
  providers: [FavoritesService],
  exports: [FavoritesService],
})
export class FavoritesModule {}
