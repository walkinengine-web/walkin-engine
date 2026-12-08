import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ApiResponseBuilder } from '../common/utils/api-response';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getNotifications(tenantId: string, userId: string, page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    const [notifications, total] = await Promise.all([
      this.prisma.client.notification.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        where: { tenantId, userId },
      }),
      this.prisma.client.notification.count({ where: { tenantId, userId } }),
    ]);

    return ApiResponseBuilder.paginated(notifications, page, limit, total);
  }

  async getUnreadNotifications(tenantId: string, userId: string) {
    const notifications = await this.prisma.client.notification.findMany({
      where: { tenantId, userId, isRead: false },
      orderBy: { createdAt: 'desc' },
    });

    return ApiResponseBuilder.success(notifications);
  }

  async markAsRead(tenantId: string, notificationId: string, userId: string) {
    const notification = await this.prisma.client.notification.findFirst({
      where: { id: notificationId, tenantId, userId },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    const updated = await this.prisma.client.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: new Date() },
    });

    return ApiResponseBuilder.success(updated, 'Notification marked as read');
  }

  async markAllAsRead(tenantId: string, userId: string) {
    await this.prisma.client.notification.updateMany({
      where: { tenantId, userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    return ApiResponseBuilder.success(null, 'All notifications marked as read');
  }

  async getUnreadCount(tenantId: string, userId: string) {
    const count = await this.prisma.client.notification.count({
      where: { tenantId, userId, isRead: false },
    });

    return ApiResponseBuilder.success({ count });
  }
}
