import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Runtime permission enforcement for agent tool execution.
 *
 * The existing `Agent.permissionLevel` + `AgentTool` grants + `ActionApproval`
 * rows were stored but never enforced — any agent could run any tool through
 * `ToolExecutor.execute` regardless of its own level, ownership, or approval.
 * This service closes that: every tool call is gated here, deny by default.
 *
 * Enforcement per call, in order (first failure wins):
 *   1. BOUND AGENT   — no executing agent in context → deny.
 *   2. OWNERSHIP     — agent must belong to the caller's tenantId (and, when the
 *                      call carries a businessId, that business). Cross-tenant /
 *                      cross-business → deny.
 *   3. ACTIVE        — an inactive agent cannot act.
 *   4. GRANTED       — the tool must be in the agent's granted allowlist
 *                      (agent tools). An LLM-hallucinated or un-granted tool → deny.
 *   5. LEVEL         — tool risk class must be ≤ the agent's permission level.
 *                      This blocks permission escalation (an L0/L1 agent cannot
 *                      reach an external-write tool even if somehow granted).
 *   6. APPROVAL      — external-write tools additionally require a live APPROVED
 *                      `ActionApproval` row for this agent+tenant+business. Blocks
 *                      "no approval, no external write" bypasses.
 *
 * Anything not in the tool→risk-class map is DENIED (default deny).
 */

export const RISK_CLASS = {
  READ: 0, // read-only / observe, no mutation
  GENERATE: 1, // local mutation (content, CRM rows, notifications, delegation) — no external write
  EXTERNAL_WRITE: 2, // publishes/mutates external state (GBP posts/replies, GBP business info)
  RESTRICTED: 3, // never granted to a shipped agent; ceiling, effectively deny
} as const;
export type RiskClass = (typeof RISK_CLASS)[keyof typeof RISK_CLASS];

// Numeric order of the stored `permissionLevel` values. A missing/unknown value
// resolves to the least-privileged floor (L0_READ) — deny by default.
const LEVEL_ORDER: Record<string, number> = {
  L0_READ: 0,
  L1_GENERATE: 1,
  L2_EXECUTE: 2,
  L3_RESTRICTED: 3,
};

// Tool → risk class. Not listed = DENIED (unknown tool / default deny).
const TOOL_RISK: Record<string, RiskClass> = {
  // READ — observe, no mutation.
  web_search: RISK_CLASS.READ,
  search: RISK_CLASS.READ,
  get_business_info: RISK_CLASS.READ,
  get_analytics: RISK_CLASS.READ,
  generate_report: RISK_CLASS.READ,
  get_reviews: RISK_CLASS.READ,
  audit_website: RISK_CLASS.READ,
  analyze_keywords: RISK_CLASS.READ,
  track_rankings: RISK_CLASS.READ,
  // GENERATE — local mutation only, no external publish.
  generate_content: RISK_CLASS.GENERATE,
  generate_image: RISK_CLASS.GENERATE,
  create_lead: RISK_CLASS.GENERATE,
  update_crm: RISK_CLASS.GENERATE,
  send_notification: RISK_CLASS.GENERATE,
  send_whatsapp: RISK_CLASS.GENERATE,
  dispatch_agent: RISK_CLASS.GENERATE,
  // §3 — REVIEW_SYNC's writer: persists live reviews (+ classified sentiment)
  // into the local Review store. Reads Google but only WRITES local rows, so
  // GENERATE (publishing a reply is the separate approval-gated
  // `reply_to_review`, never this).
  sync_reviews: RISK_CLASS.GENERATE,
  // §3 — CITATION_BUILDER: runs the NAP citation audit (seeds PLANNED
  // baselines, re-classifies observed rows — local mutation only; a GATED
  // source makes zero external calls).
  citation_audit: RISK_CLASS.GENERATE,
  // Review-Growth Engine (GBP Review Growth) — new tools map to already-built
  // capability, not no-ops. All local mutation only, never an external write:
  // review campaign reads/analytics are READ; keyword-opportunity +
  // review-insight + reply-draft writes are local rows (Recommendation /
  // ReviewInsight / Review.aiReplyDraft) behind the existing approval gate.
  review_campaign_analyze: RISK_CLASS.READ,
  review_insights_run: RISK_CLASS.GENERATE,
  keyword_opportunities: RISK_CLASS.GENERATE,
  review_reply_draft: RISK_CLASS.GENERATE,
  // Read-only view of orchestrated child-task state (no external write, no
  // mutation) — so L0 agents may collect results once they've been granted it.
  collect_results: RISK_CLASS.READ,
  // EXTERNAL_WRITE — mutates external (Google) state; always approval-gated.
  publish_post: RISK_CLASS.EXTERNAL_WRITE,
  reply_to_review: RISK_CLASS.EXTERNAL_WRITE,
  update_business_info: RISK_CLASS.EXTERNAL_WRITE,
};

export interface PolicySnapshot {
  agentId: string | null;
  agentCode: string | null;
  tenantId: string;
  businessId: string | null;
  active: boolean;
  permissionLevel: string;
  grantedToolNames: string[];
  approvedExternalActions: string[];
  // B10: customer's recorded express consent for automated GBP actions.
  automatedActionsConsent: boolean;
}

export interface PolicyDecision {
  allowed: boolean;
  tool: string;
  riskClass: RiskClass | null;
  requiredLevel: string | null;
  actualLevel: string | null;
  reason: string | null;
}

@Injectable()
export class ToolPolicyService {
  private readonly logger = new Logger(ToolPolicyService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Load the enforcement snapshot from the DB (agent + granted tools + approvals). */
  async buildSnapshot(
    tenantId: string,
    agentId: string,
    businessId?: string,
  ): Promise<PolicySnapshot> {
    // Ownership is re-verified at decision time by matching tenantId on the agent
    // row; loading scoped to the caller's tenant means a foreign agent → null → deny.
    const agent = await this.prisma.client.agent.findFirst({
      where: { id: agentId, tenantId },
      select: {
        id: true,
        code: true,
        businessId: true,
        isActive: true,
        permissionLevel: true,
      },
    });

    if (!agent) {
      return {
        agentId: null,
        agentCode: null,
        tenantId,
        businessId: businessId ?? null,
        active: false,
        permissionLevel: 'L0_READ',
        grantedToolNames: [],
        approvedExternalActions: [],
        automatedActionsConsent: false,
      };
    }

    const grants = await this.prisma.client.agentTool.findMany({
      where: { agentId: agent.id, isActive: true },
      select: { name: true },
    });

    // Approvals expire: only an APPROVED row within the TTL authorizes a run.
    const ttlMs = Number(process.env.APPROVAL_TTL_HOURS || '72') * 3600 * 1000;
    const approvals = await this.prisma.client.actionApproval.findMany({
      where: {
        tenantId,
        agentId: agent.id,
        status: 'APPROVED',
        createdAt: { gte: new Date(Date.now() - ttlMs) },
        ...(businessId ? { businessId } : {}),
      },
      select: { actionType: true, executedAt: true },
    });
    // Only an un-executed approval authorizes a future run (no single-use reuse
    // after execution; a re-approval is required to re-run).
    const approvedExternalActions = approvals
      .filter(a => !a.executedAt)
      .map(a => a.actionType);

    // B10 (Google policy): automated GBP actions also require the customer's
    // express consent, recorded at onboarding (Event type CONSENT_*, payload
    // automatedActionsConsent). No consent on record → external writes denied.
    const consentEvent = await this.prisma.client.event.findFirst({
      where: { tenantId, type: { in: ['CONSENT_GRANTED', 'CONSENT_UPDATED', 'CONSENT_OPT_OUT'] } },
      orderBy: { createdAt: 'desc' },
    });
    let consentPayload: Record<string, unknown> = {};
    if (consentEvent) {
      consentPayload =
        typeof consentEvent.payload === 'string'
          ? JSON.parse(consentEvent.payload || '{}')
          : ((consentEvent.payload as Record<string, unknown>) || {});
    }
    const automatedActionsConsent = Boolean(consentPayload.automatedActionsConsent);

    return {
      agentId: agent.id,
      agentCode: agent.code,
      tenantId,
      businessId: businessId ?? agent.businessId ?? null,
      active: agent.isActive,
      permissionLevel: agent.permissionLevel,
      automatedActionsConsent,
      grantedToolNames: grants.map(g => g.name),
      approvedExternalActions,
    };
  }

  /** Pure decision for one tool call against a snapshot. No I/O — unit-testable. */
  evaluate(snapshot: PolicySnapshot, tool: string): PolicyDecision {
    const risk = TOOL_RISK[tool] ?? null; // null = unknown tool → denied

    if (!snapshot.agentId) {
      return deny(tool, risk, null, 'NO_AGENT', 'No executing agent bound to this call — tool execution requires an agent.');
    }
    if (!snapshot.active) {
      return deny(tool, risk, null, 'INACTIVE_AGENT', 'Agent is not active.');
    }

    // 4. Granted allowlist — an agent may only run tools it was given.
    const granted = (snapshot.grantedToolNames || []).map(n => n.toLowerCase());
    if (!granted.includes(tool.toLowerCase())) {
      return deny(tool, risk, null, 'NOT_GRANTED', `Agent is not granted tool '${tool}'.`);
    }

    // 5. Level ceiling — the tool's risk class must not exceed the agent's level.
    if (risk === null) {
      return deny(tool, null, null, 'UNKNOWN_TOOL', `Tool '${tool}' has no defined risk class and is denied by default.`);
    }
    const actual = snapshot.permissionLevel;
    const actualOrder = LEVEL_ORDER[actual] ?? LEVEL_ORDER.L0_READ; // unknown level → lowest
    const minLevelForClass: Record<RiskClass, string> = {
      [RISK_CLASS.READ]: 'L0_READ',
      [RISK_CLASS.GENERATE]: 'L1_GENERATE',
      [RISK_CLASS.EXTERNAL_WRITE]: 'L2_EXECUTE',
      [RISK_CLASS.RESTRICTED]: 'L3_RESTRICTED',
    };
    if (actualOrder < risk) {
      return deny(tool, risk, minLevelForClass[risk], 'LEVEL_INSUFFICIENT',
        `Agent level ${actual} is below the required ${minLevelForClass[risk]} for '${tool}'.`);
    }

    // 6. Consent + approval gates for external writes (B10 Google policy:
    // automated GBP actions need the customer's express consent AND an
    // approval row — both enforced here, deny by default).
    if (risk === RISK_CLASS.EXTERNAL_WRITE) {
      if (snapshot.automatedActionsConsent !== true) {
        return deny(tool, risk, minLevelForClass[risk], 'CONSENT_REQUIRED',
          `Automated GBP action '${tool}' requires the customer's express consent (Google policy). Enable it in Settings → consent, or act directly in Google.`);
      }
      const approved = (snapshot.approvedExternalActions || []).map(a => a.toLowerCase());
      if (!approved.includes(tool.toLowerCase())) {
        return deny(tool, risk, minLevelForClass[risk], 'APPROVAL_REQUIRED',
          `External write '${tool}' requires an approved ActionApproval for this agent — none found.`);
      }
    }

    this.logger.debug(
      `ToolPolicy ALLOW '${tool}' for agent ${snapshot.agentId} (${snapshot.permissionLevel}) [risk ${risk}]`,
    );
    return {
      allowed: true,
      tool,
      riskClass: risk,
      requiredLevel: minLevelForClass[risk],
      actualLevel: actual,
      reason: null,
    };
  }
}

function deny(
  tool: string,
  risk: RiskClass | null,
  requiredLevel: string | null,
  code: string,
  reason: string,
): PolicyDecision {
  return { allowed: false, tool, riskClass: risk, requiredLevel, actualLevel: null, reason: `[${code}] ${reason}` };
}
