import { Module } from '@nestjs/common';
import { UserController } from './user.controller';
import { UserService } from './user.service';
import { PrismaModule } from '../../core/database/prisma.module';
import { RolesGuard } from '../../core/common/guards/roles.guard';
import { SelfOrAdminGuard } from '../../core/common/guards/self-or-admin.guard';

@Module({
  imports: [PrismaModule],
  controllers: [UserController],
  providers: [UserService, RolesGuard, SelfOrAdminGuard],
  exports: [UserService],
})
export class UserModule {}
