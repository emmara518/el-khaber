import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';

import { CustomerProfileController } from './customer-profile.controller';
import { CustomerProfileService } from './customer-profile.service';
import { MeController } from './me.controller';

@Module({
  imports: [AuthModule],
  controllers: [MeController, CustomerProfileController],
  providers: [CustomerProfileService],
})
export class MeModule {}
