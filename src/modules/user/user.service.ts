import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { JwtPayload } from '../../core/common/types/jwt-payload.interface';
import { Role } from '../../../generated/prisma/client';
import * as bcrypt from 'bcrypt';

const USER_PUBLIC_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UserService {
  constructor(private prisma: PrismaService) {}

  async findAllPaginated(query: QueryUsersDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: USER_PUBLIC_SELECT,
      }),
      this.prisma.user.count(),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_PUBLIC_SELECT,
    });

    if (!user) {
      throw new NotFoundException(`User with id ${id} not found`);
    }

    return user;
  }

  async create(data: CreateUserDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      throw new ConflictException('Email already in use');
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

    return this.prisma.user.create({
      data: {
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        password: hashedPassword,
        role: data.role ?? Role.USER,
        emailVerified: new Date(),
      },
      select: USER_PUBLIC_SELECT,
    });
  }

  async update(id: string, data: UpdateUserDto, actor: JwtPayload) {
    const isAdmin = actor.role === Role.ADMIN;
    const updateData: UpdateUserDto = {};

    if (data.firstName !== undefined) {
      updateData.firstName = data.firstName;
    }
    if (data.lastName !== undefined) {
      updateData.lastName = data.lastName;
    }
    if (isAdmin && data.role !== undefined) {
      updateData.role = data.role;
    }

    if (Object.keys(updateData).length === 0) {
      throw new BadRequestException('No valid fields to update');
    }

    try {
      return await this.prisma.user.update({
        where: { id },
        data: updateData,
        select: USER_PUBLIC_SELECT,
      });
    } catch (error) {
      if (this.isPrismaNotFound(error)) {
        throw new NotFoundException(`User with id ${id} not found`);
      }
      throw error;
    }
  }

  async delete(id: string, actor: JwtPayload) {
    if (actor.sub === id) {
      throw new BadRequestException('You cannot delete your own account');
    }

    try {
      return await this.prisma.user.delete({
        where: { id },
        select: USER_PUBLIC_SELECT,
      });
    } catch (error) {
      if (this.isPrismaNotFound(error)) {
        throw new NotFoundException(`User with id ${id} not found`);
      }
      throw error;
    }
  }

  private isPrismaNotFound(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2025'
    );
  }
}
