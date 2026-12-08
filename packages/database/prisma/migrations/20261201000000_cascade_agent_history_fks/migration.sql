-- Fix broken tenant/agent data-erasure: `DELETE /tenants/me` (self-service
-- erasure) and `DELETE /agents/:agentId` both threw
-- P2003 `agent_executions_agentId_fkey` because the four required agent
-- relations (tasks, agent_executions, action_approvals, action_logs →
-- agents) were ON DELETE RESTRICT, blocking the tenant cascade.
--
-- These are metadata-only FK action changes: they alter what happens when a
-- PARENT agent/tenant is deleted; they never touch existing rows. Agent-owned
-- work history cascades with its agent (correct ownership semantics), and an
-- agent's department link (SET NULL, unchanged) is untouched.
ALTER TABLE "agent_executions" DROP CONSTRAINT "agent_executions_agentId_fkey";
ALTER TABLE "agent_executions" ADD CONSTRAINT "agent_executions_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tasks" DROP CONSTRAINT "tasks_agentId_fkey";
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "action_approvals" DROP CONSTRAINT "action_approvals_agentId_fkey";
ALTER TABLE "action_approvals" ADD CONSTRAINT "action_approvals_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "action_logs" DROP CONSTRAINT "action_logs_agentId_fkey";
ALTER TABLE "action_logs" ADD CONSTRAINT "action_logs_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
