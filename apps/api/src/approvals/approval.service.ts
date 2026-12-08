import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * B5 — ActionApproval lifecycle: PENDING → APPROVED | REJECTED → EXECUTED →
 * VERIFIED. Deny-by-default: the agent tool policy only lets an external write
 * through on an APPROVED + unexecuted row, so this service is the ONLY path
 * that can authorize one. No bypass: execution marks the row consumed
 * (executedAt + status EXECUTED) so it cannot be re-used.
 *
 * - Tenant ownership: every read/write is scoped; a row from another tenant
 *   is a 404 to a TENANT_ADMIN.
 * - Actor: approval/reject/execute/verify require SUPER_ADMIN or TENANT_ADMIN
 *   (checked by the controller's Roles guard; row ownership re-checked here).
 * - Expiry: approvals are valid APPROVAL_TTL_HOURS (default 72h) from
 *   creation; approve/execute past the TTL → 409 EXPIRED.
 * - Idempotency: creating a PENDING approval that already exists for the same
 *   (tenant, agent, business, actionType) returns the existing row.
 * - Audit history: the row itself carries the full transition record
 *   (status, approvedBy, approvedAt, rejectedReason, executedAt,
 *   verifiedAt/result) plus a `history` Json trail of every transition.
 */

export type ApprovalStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTED'
  | 'VERIFIED';

const TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['EXECUTED'],
  EXECUTED: ['VERIFIED'],
  REJECTED: [],
  VERIFIED: [],
};

@Injectable()
export class ApprovalService {
  private readonly ttlMs: number;

  constructor(private readonly prisma: PrismaService) {
    this.ttlMs = Number(process.env.APPROVAL_TTL_HOURS || '72') * 3600 * 1000;
  }

  private async loadOwned(approvalId: string, callerTenantId: string, isSuperAdmin: boolean) {
    const row = await this.prisma.client.actionApproval.findFirst({
      where: { id: approvalId },
    });
    if (!row) throw new NotFoundException('Approval not found');
    if (!isSuperAdmin && row.tenantId !== callerTenantId) {
      // Cross-tenant rows are invisible — same 404 shape as "not found".
      throw new NotFoundException('Approval not found');
    }
    return row;
  }

  /** Idempotent create: a matching PENDING row wins; otherwise a new row. */
  async create(
    tenantId: string,
    input: {
      agentId: string;
      agentName?: string;
      businessId?: string;
      actionType: string;
      actionData?: Record<string, unknown>;
      reason: string;
      riskLevel?: string;
    },
  ) {
    const agent = await this.prisma.client.agent.findFirst({
      where: { id: input.agentId, tenantId },
      select: { id: true, code: true },
    });
    if (!agent) throw new NotFoundException('Agent not found for this tenant');

    if (!input.businessId) {
      // Approvals are per-business; resolve the agent's own business if absent.
      const withBiz = await this.prisma.client.agent.findFirst({
        where: { id: input.agentId, tenantId },
        select: { businessId: true },
      });
      if (!withBiz?.businessId) {
        throw new BadRequestException('businessId is required for an approval');
      }
      input.businessId = withBiz.businessId;
    }

    const existing = await this.prisma.client.actionApproval.findFirst({
      where: {
        tenantId,
        agentId: agent.id,
        businessId: input.businessId,
        actionType: input.actionType,
        status: 'PENDING',
      },
    });
    if (existing) return { ...existing, duplicate: true };

    return this.prisma.client.actionApproval.create({
      data: {
        tenantId,
        businessId: input.businessId,
        actionType: input.actionType,
        actionData: (input.actionData || {}) as any,
        agentId: agent.id,
        agentName: input.agentName || agent.code,
        reason: input.reason,
        riskLevel: input.riskLevel || 'MEDIUM',
        status: 'PENDING',
      },
    });
  }

  async approve(
    approvalId: string,
    actorId: string,
    callerTenantId: string,
    isSuperAdmin: boolean,
  ) {
    const row = await this.loadOwned(approvalId, callerTenantId, isSuperAdmin);
    assertTransition(row.status, 'APPROVED');
    assertNotExpired(row);
    return this.transition(row, 'APPROVED', {
      approvedBy: actorId,
      approvedAt: new Date(),
    });
  }

  async reject(
    approvalId: string,
    callerTenantId: string,
    isSuperAdmin: boolean,
    rejectedReason: string,
  ) {
    const row = await this.loadOwned(approvalId, callerTenantId, isSuperAdmin);
    assertTransition(row.status, 'REJECTED');
    assertNotExpired(row);
    return this.transition(row, 'REJECTED', { rejectedReason });
  }

  /** APPROVED → EXECUTED: marks the authorization consumed (no re-use). */
  async execute(
    approvalId: string,
    callerTenantId: string,
    isSuperAdmin: boolean,
  ) {
    const row = await this.loadOwned(approvalId, callerTenantId, isSuperAdmin);
    assertTransition(row.status, 'EXECUTED');
    assertNotExpired(row);
    return this.transition(row, 'EXECUTED', { executedAt: new Date() });
  }

  /** EXECUTED → VERIFIED: records the observed outcome of the executed action. */
  async verify(
    approvalId: string,
    callerTenantId: string,
    isSuperAdmin: boolean,
    verificationResult: Record<string, unknown>,
  ) {
    const row = await this.loadOwned(approvalId, callerTenantId, isSuperAdmin);
    assertTransition(row.status, 'VERIFIED');
    return this.transition(row, 'VERIFIED', {}, verificationResult);
  }

  async history(tenantId: string, status?: string, businessId?: string) {
    const where: Record<string, unknown> = { tenantId };
    if (status) where.status = status;
    if (businessId) where.businessId = businessId;
    return this.prisma.client.actionApproval.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Rows that authorize an external write right now: APPROVED, unexecuted, unexpired. */
  async liveApprovalsFor(tenantId: string, agentId: string, businessId?: string) {
    const since = new Date(Date.now() - this.ttlMs);
    return this.prisma.client.actionApproval.findMany({
      where: {
        tenantId,
        agentId,
        status: 'APPROVED',
        createdAt: { gte: since },
        ...(businessId ? { businessId } : {}),
      },
      select: { actionType: true, executedAt: true },
    });
  }

  /** Consume the approval that authorizes a given external-write tool call. */
  async consume(
    tenantId: string,
    agentId: string,
    businessId: string,
    actionType: string,
  ) {
    const row = await this.prisma.client.actionApproval.findFirst({
      where: {
        tenantId,
        agentId,
        businessId,
        actionType,
        status: 'APPROVED',
      },
      orderBy: { approvedAt: 'asc' }, // oldest first — FIFO consumption
    });
    if (!row) return null; // nothing consumed — the write had no live approval
    return this.prisma.client.actionApproval.update({
      where: { id: row.id },
      data: { status: 'EXECUTED', executedAt: new Date() },
    });
  }

  private async transition(
    row: any,
    to: ApprovalStatus,
    fields: Record<string, unknown>,
    verificationResult?: Record<string, unknown>,
  ) {
    // The audit trail lives in the actionData Json column (the model has no
    // metadata field): keep the payload, append the transition history.
    const actionData = (typeof row.actionData === 'string' ? JSON.parse(row.actionData || '{}') : row.actionData) || {};
    const history = Array.isArray(actionData.history) ? actionData.history : [];
    history.push({ from: row.status, to, at: new Date().toISOString() });
    const data: Record<string, unknown> = {
      status: to,
      actionData: { ...actionData, history } as any,
    };
    Object.assign(data, fields);
    const updated = await this.prisma.client.actionApproval.update({
      where: { id: row.id },
      data: data as any,
    });
    if (verificationResult !== undefined && to === 'VERIFIED') {
      // Store verification evidence on the companion audit log row.
      await this.prisma.client.actionLog.create({
        data: {
          tenantId: row.tenantId,
          businessId: row.businessId,
          actionType: row.actionType,
          actionData: row.actionData as any,
          agentId: row.agentId,
          agentName: row.agentName,
          status: 'COMPLETED',
          result: verificationResult as any,
          verified: true,
          verificationResult: verificationResult as any,
        },
      });
    }
    return updated;
  }
}

function assertTransition(from: string, to: ApprovalStatus) {
  if (!TRANSITIONS[from as ApprovalStatus]?.includes(to)) {
    throw new ForbiddenException(
      `Invalid approval transition ${from} → ${to}`,
    );
  }
}

function assertNotExpired(row: { createdAt: Date }) {
  const ttlMs = Number(process.env.APPROVAL_TTL_HOURS || '72') * 3600 * 1000;
  if (Date.now() - row.createdAt.getTime() > ttlMs) {
    throw new BadRequestException(
      'APPROVAL_EXPIRED: this approval has passed its validity window and must be re-requested',
    );
  }
}
