import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateUserDto, UpdateUserDto, InviteUserDto } from './dto/create-user.dto';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { UserRole } from '@walkin/shared';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getUsers(page: number = 1, limit: number = 20, tenantId?: string) {
    const skip = (page - 1) * limit;
    const where = tenantId ? {
      tenantMembers: {
        some: { tenantId },
      },
    } : {};

    const [users, total] = await Promise.all([
      this.prisma.client.user.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          status: true,
          emailVerified: true,
          avatarUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.client.user.count({ where }),
    ]);

    return ApiResponseBuilder.paginated(users, page, limit, total);
  }

  async getUserById(id: string) {
    const user = await this.prisma.client.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        emailVerified: true,
        avatarUrl: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        tenantMembers: {
          include: {
            tenant: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return ApiResponseBuilder.success(user);
  }

  async getCurrentUser(userId: string) {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        emailVerified: true,
        avatarUrl: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        tenantMembers: {
          include: {
            tenant: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return ApiResponseBuilder.success(user);
  }

  async updateUser(id: string, updateUserDto: UpdateUserDto) {
    await this.ensureUserExists(id);

    const user = await this.prisma.client.user.update({
      where: { id },
      data: {
        ...(updateUserDto.email && { email: updateUserDto.email }),
        ...(updateUserDto.firstName && { firstName: updateUserDto.firstName }),
        ...(updateUserDto.lastName && { lastName: updateUserDto.lastName }),
        ...(updateUserDto.status && { status: updateUserDto.status }),
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        emailVerified: true,
        avatarUrl: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return ApiResponseBuilder.success(user, 'User updated successfully');
  }

  /**
   * Delete a user. When `callerTenantId` is given (non-super-admin callers),
   * the user must belong to that tenant — cross-tenant deletion is a 404,
   * not a destructive write across tenants.
   */
  async deleteUser(id: string, callerTenantId?: string) {
    if (!id) {
      throw new BadRequestException('User id is required');
    }
    const user = await this.prisma.client.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (callerTenantId && user.tenantId !== callerTenantId) {
      throw new NotFoundException('User not found'); // no cross-tenant destruction
    }

    await this.prisma.client.user.delete({
      where: { id },
    });

    return ApiResponseBuilder.success(null, 'User deleted successfully');
  }

  async inviteUser(tenantId: string, inviteUserDto: InviteUserDto) {
    const existing = await this.prisma.client.user.findUnique({
      where: { email: inviteUserDto.email },
    });

    const user = existing
      ? await this.prisma.client.user.update({
          where: { id: existing.id },
          data: {
            firstName: inviteUserDto.firstName,
            lastName: inviteUserDto.lastName,
            status: 'PENDING',
          },
        })
      : await this.prisma.client.user.create({
          data: {
            email: inviteUserDto.email,
            firstName: inviteUserDto.firstName,
            lastName: inviteUserDto.lastName,
            status: 'PENDING',
            tenantId,
          },
        });

    const member = await this.prisma.client.tenantMember.upsert({
      where: {
        tenantId_userId: {
          tenantId,
          userId: user.id,
        },
      },
      update: {
        role: inviteUserDto.role || 'MEMBER',
      },
      create: {
        tenantId,
        userId: user.id,
        role: inviteUserDto.role || 'MEMBER',
        permissions: {},
      },
    });

    return ApiResponseBuilder.success({ user, member }, 'User invited successfully');
  }

  async getUserTenants(userId: string) {
    const user = await this.ensureUserExists(userId);

    const memberships = await this.prisma.client.tenantMember.findMany({
      where: { userId },
      include: {
        tenant: true,
      },
    });

    return ApiResponseBuilder.success({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
      tenants: memberships.map(m => m.tenant),
    });
  }

  async updateUserStatus(id: string, status: string) {
    await this.ensureUserExists(id);

    const user = await this.prisma.client.user.update({
      where: { id },
      data: { status },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        emailVerified: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return ApiResponseBuilder.success(user, 'User status updated successfully');
  }

  private async ensureUserExists(id: string) {
    const user = await this.prisma.client.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
