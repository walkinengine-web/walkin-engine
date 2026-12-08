import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ConnectIntegrationDto, UpdateIntegrationDto } from './dto/connect-integration.dto';
import { ApiResponseBuilder } from '../common/utils/api-response';
import { maskIntegrationSecrets } from '../common/utils/integration-secrets';
import { CredentialCipher } from '../common/crypto/credential-cipher.service';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: CredentialCipher,
    private readonly audit: AuditService,
  ) {}

  async getIntegrations(tenantId: string, businessId?: string) {
    const where: any = { tenantId };
    if (businessId) {
      where.businessId = businessId;
    }

    const integrations = await this.prisma.client.integration.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    return ApiResponseBuilder.success(integrations.map(maskIntegrationSecrets));
  }

  async getIntegrationById(tenantId: string, integrationId: string) {
    const integration = await this.prisma.client.integration.findFirst({
      where: { id: integrationId, tenantId },
    });

    if (!integration) {
      throw new NotFoundException('Integration not found');
    }

    return ApiResponseBuilder.success(maskIntegrationSecrets(integration));
  }

  async connectIntegration(tenantId: string, businessId: string | null, connectIntegrationDto: ConnectIntegrationDto) {
    const existing = await this.prisma.client.integration.findFirst({
      where: {
        tenantId,
        provider: connectIntegrationDto.provider,
        businessId,
      },
    });

    if (existing) {
      const updated = await this.prisma.client.integration.update({
        where: { id: existing.id },
        data: {
          name: connectIntegrationDto.name,
          status: 'CONNECTED',
          credentials: connectIntegrationDto.credentials
            ? this.cipher.encryptCredentials(connectIntegrationDto.credentials) as any
            : existing.credentials,
          config: connectIntegrationDto.config || existing.config,
          connectedAt: new Date(),
          lastError: null,
        },
      });
      return ApiResponseBuilder.success(maskIntegrationSecrets(updated), 'Integration connected successfully');
    }

    const integration = await this.prisma.client.integration.create({
      data: {
        tenantId,
        businessId,
        provider: connectIntegrationDto.provider,
        name: connectIntegrationDto.name,
        status: 'CONNECTED',
        credentials: this.cipher.encryptCredentials(connectIntegrationDto.credentials ?? {}) as any,
        config: connectIntegrationDto.config || {},
        connectedAt: new Date(),
      },
    });

    // Audit: integration connected (best-effort, non-fatal).
    this.audit?.record({
      tenantId,
      type: 'AUDIT:INTEGRATION_CHANGE',
      source: 'integrations',
      businessId: businessId ?? null,
      payload: {
        action: 'connect',
        provider: connectIntegrationDto.provider,
        integrationId: integration.id,
      },
    }).catch(() => {});

    return ApiResponseBuilder.success(maskIntegrationSecrets(integration), 'Integration connected successfully');
  }

  async disconnectIntegration(tenantId: string, integrationId: string) {
    await this.ensureIntegrationExists(tenantId, integrationId);

    const integration = await this.prisma.client.integration.update({
      where: { id: integrationId },
      data: {
        status: 'NOT_ENABLED',
        disconnectedAt: new Date(),
      },
    });

    this.audit?.record({
      tenantId,
      type: 'AUDIT:INTEGRATION_CHANGE',
      source: 'integrations',
      businessId: null,
      payload: {
        action: 'disconnect',
        integrationId,
      },
    }).catch(() => {});

    return ApiResponseBuilder.success(maskIntegrationSecrets(integration), 'Integration disconnected successfully');
  }

  async updateIntegration(tenantId: string, integrationId: string, updateIntegrationDto: UpdateIntegrationDto) {
    await this.ensureIntegrationExists(tenantId, integrationId);

    const integration = await this.prisma.client.integration.update({
      where: { id: integrationId },
      data: {
        ...(updateIntegrationDto.name && { name: updateIntegrationDto.name }),
        ...(updateIntegrationDto.config && { config: updateIntegrationDto.config }),
      },
    });

    return ApiResponseBuilder.success(maskIntegrationSecrets(integration), 'Integration updated successfully');
  }

  async getIntegrationStatus(tenantId: string, integrationId: string) {
    await this.ensureIntegrationExists(tenantId, integrationId);

    const integration = await this.prisma.client.integration.findUnique({
      where: { id: integrationId },
      select: {
        id: true,
        provider: true,
        name: true,
        status: true,
        lastSyncAt: true,
        lastError: true,
        connectedAt: true,
        disconnectedAt: true,
        updatedAt: true,
      },
    });

    return ApiResponseBuilder.success(integration);
  }

  async deleteIntegration(tenantId: string, integrationId: string) {
    await this.ensureIntegrationExists(tenantId, integrationId);

    await this.prisma.client.integration.delete({
      where: { id: integrationId },
    });

    return ApiResponseBuilder.success(null, 'Integration deleted successfully');
  }

  async getProviderStatus(tenantId: string) {
    const providers = [
      'GOOGLE_BUSINESS_PROFILE',
      'GOOGLE_ANALYTICS',
      'GOOGLE_SEARCH_CONSOLE',
      'GOOGLE_PLACES',
      'GOOGLE_MAPS',
      'OPENAI',
      'ANTHROPIC',
      'DEEPSEEK',
      'OMNIMESH',
      'DATAFORSEO',
      'SERPER',
      'SEMRUSH',
      'WHATSAPP',
      'TWILIO',
      'MSG91',
      'STRIPE',
      'RAZORPAY',
      'S3',
      'SENTRY',
    ];

    const integrations = await this.prisma.client.integration.findMany({
      where: { tenantId },
      select: { provider: true, status: true },
    });

    const statusMap = new Map(integrations.map(i => [i.provider, i.status]));

    const result = providers.map(provider => ({
      provider,
      status: statusMap.get(provider) || 'NOT_ENABLED',
      connected: statusMap.has(provider),
    }));

    return ApiResponseBuilder.success(result);
  }

  private async ensureIntegrationExists(tenantId: string, integrationId: string) {
    const integration = await this.prisma.client.integration.findFirst({
      where: { id: integrationId, tenantId },
    });

    if (!integration) {
      throw new NotFoundException('Integration not found');
    }

    return integration;
  }
}
