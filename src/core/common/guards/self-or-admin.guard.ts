import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '../../../../generated/prisma/client';
import { JwtPayload } from '../types/jwt-payload.interface';

@Injectable()
export class SelfOrAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      user: JwtPayload;
      params: { id: string };
    }>();
    const { user, params } = request;

    if (user.sub === params.id || user.role === Role.ADMIN) {
      return true;
    }

    throw new ForbiddenException('You can only update your own profile');
  }
}
