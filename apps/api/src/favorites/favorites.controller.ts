/**
 * Favorites endpoints (docs/07_API.md §13).
 *
 * A customer-only feature (docs/04_UI_UX.md §10 bottom-navigation
 * baseline: الرئيسية / المفضلة / طلب خدمة / طلباتي / حسابي). The server
 * determines whether the target is favoritable (FavoritesService);
 * ownership is enforced per row (owner-only delete, no existence leak).
 */

import { paginationSchema } from '@khabir/shared-validation';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

import { CurrentUser, Roles, type RequestUser } from '../common/decorators';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { ApiEnvelopeError, ApiEnvelopeOk, ApiZodBody, ApiZodQuery } from '../common/openapi/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

import { createFavoriteSchema } from './favorites.schema';
import { FavoritesService } from './favorites.service';

import type { FavoriteSummaryDto } from './favorites.dto';
import type { CreateFavoriteBody } from './favorites.schema';
import type { ApiMeta, ApiSuccess } from '@khabir/shared-types';
@ApiTags('favorites')
@ApiBearerAuth('bearer')
@ApiEnvelopeError(400, 'Validation failed (canonical error envelope).')
@ApiEnvelopeError(401, 'Missing/malformed token or non-customer role.')
@UseGuards(JwtAuthGuard)
@Roles('customer')
@Controller('favorites')
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get()
  @ApiZodQuery(paginationSchema)
  @ApiEnvelopeOk('FavoriteSummaryDto', 200, "The caller's favorites with resolved target summaries (paginated).")
  async list(
    @CurrentUser() user: RequestUser,
    @Query(new ZodValidationPipe(paginationSchema)) query: { page: number; limit: number },
  ): Promise<ApiSuccess<FavoriteSummaryDto[]> & { meta: ApiMeta }> {
    const { items, meta } = await this.favorites.list(user.id, query);
    return { data: items, meta };
  }

  @Post()
  @HttpCode(201)
  @ApiZodBody(createFavoriteSchema)
  @ApiEnvelopeOk('FavoriteSummaryDto', 201, 'Favorite created (technician XOR merchant).')
  @ApiEnvelopeError(404, 'Target technician/merchant not found or not favoritable.')
  @ApiEnvelopeError(409, 'Target already in favorites (canonical error envelope).')
  async create(
    @CurrentUser() user: RequestUser,
    @Body(new ZodValidationPipe(createFavoriteSchema)) body: CreateFavoriteBody,
  ): Promise<ApiSuccess<FavoriteSummaryDto>> {
    return { data: await this.favorites.create(user.id, body) };
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiEnvelopeError(404, 'Favorite not found or owned by another user (canonical envelope).')
  async remove(@CurrentUser() user: RequestUser, @Param('id') id: string): Promise<void> {
    await this.favorites.remove(user.id, id);
  }
}
