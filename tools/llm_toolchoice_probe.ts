/**
 * LLM tool-choice probe (#4): does a REAL LLM, given the `dispatch_agent`
 * tool, actually CHOOSE to call it when told to delegate?
 *
 * Faithful but contained: reuses the production LLMProviderService (real tool
 * schema, real system prompt) and a recording executor — so the real tool-
 * calling loop runs, but no worker task is ever enqueued and no DB is
 * touched. Reads keys from .env (dotenv). Reports OBSERVED vs NOT_OBSERVED.
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
// Load the repo-root .env (this probe is run from tools/, so root is ../.env).
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
// FORCE_OPENAI empties the DeepSeek key so LLMProviderService.selectClient()
// falls through to the OpenAI channel (the service only knows these two).
if (process.env.FORCE_OPENAI === '1') process.env.DEEPSEEK_API_KEY = '';
import { LLMProviderService } from '../apps/api/src/llm/llm-provider.service';
import { ToolRegistry } from '../apps/api/src/tools/tool-registry.service';
import { AGENT_DEFINITIONS, ToolDefinition } from '@walkin/shared';

const AGENT_CODE = 'WALKIN_AI';

function fakeConfig(): any {
  const get = (k: string, d?: unknown) =>
    k in process.env && process.env[k] ? process.env[k] : d;
  return { get } as any;
}

function dispatchTool(): ToolDefinition {
  // Mirrors the registry's real schema so the probe stays faithful. The
  // parameters block below is replaced by registry.resolveToolDefinition().
  return {
    name: 'dispatch_agent',
    description:
      'Delegate a specific task to one or more specialist agents in your team. Pass agent codes and a clear task brief.',
    parameters: {
      type: 'object',
      properties: {
        agentCodes: {
          type: 'array',
          description:
            'Agent code(s) to delegate to, e.g. ["REVIEW_MANAGEMENT", "LOCAL_SEO"]. Use the exact codes of agents that exist in your team.',
        },
        task: { type: 'string', description: 'Clear task brief for the delegated agent(s)' },
      },
      required: ['agentCodes', 'task'],
    },
  };
}

async function main() {
  const llm = new LLMProviderService(fakeConfig());
  // ToolRegistry only reads Prisma in getToolsForAgent; resolveToolDefinition
  // is pure. Use a bare instance with a no-op Prisma to build the schema.
  const registry = new ToolRegistry({ client: {} } as any);

  // Real, seeded tool row shape for the chief.
  const chiefAgentTool: any = {
    name: 'dispatch_agent',
    description: dispatchTool().description,
    provider: 'orchestrator',
    config: {},
    permissions: null,
    isActive: true,
  };
  const dispatchDef = await registry.resolveToolDefinition(chiefAgentTool, []);
  if (!dispatchDef) {
    console.error('Could not build dispatch_agent tool definition — probe invalid.');
    process.exit(2);
  }

  const called: Array<{ name: string; args: Record<string, unknown> }> = [];
  const recordingExecutor = {
    execute: async (name: string, args: Record<string, unknown>) => {
      called.push({ name, args });
      return {
        callId: 'probe',
        name,
        success: true,
        output: {
          success: true,
          note: 'PROBE — delegation recorded, no real worker was enqueued.',
        },
      };
    },
  };

  const context = {
    agentId: 'probe-agent',
    agentCode: AGENT_CODE,
    taskId: 'probe-task',
    tenantId: 'probe-tenant',
    businessId: 'probe-business',
    input: {
      message:
        'Our pet grooming shop wants a full local-marketing push this week. ' +
        'Delegate the review-reply and local-SEO work to your specialist agents. ' +
        'Use the dispatch tool to hand off each piece to the right agent.',
    },
    conversationHistory: [] as any[],
    availableTools: [dispatchDef],
    availableIntegrations: [] as any[],
  };

  const t0 = Date.now();
  let result: any;
  try {
    result = await llm.executeAgentRun(context, recordingExecutor as any, async () => []);
  } catch (e: any) {
    console.error('PROBE ERROR:', e?.message || e);
    process.exit(1);
  }

  const dispatchCalls = called.filter((c) => c.name === 'dispatch_agent');
  const observed = dispatchCalls.length > 0;

  console.log('=== LLM TOOL-CHOICE PROBE (' + AGENT_CODE + ') ===');
  console.log('model: deepseek-reasoner (WALKIN_AI is a reasoning agent)');
  console.log('tool offered: dispatch_agent (real seeded schema, real prompt)');
  console.log('success:', result.success, '· iterations/tokens:', result.tokensUsed, '· ' + (Date.now() - t0) + 'ms');
  console.log('tools actually called:', JSON.stringify(called, null, 2));
  console.log('DISPATCH CHOSEN:', observed ? 'OBSERVED' : 'NOT_OBSERVED');
  if (dispatchCalls[0]) {
    console.log('first dispatch args:', JSON.stringify(dispatchCalls[0].args));
    const codes: string[] = dispatchCalls[0].args.agentCodes || [];
    console.log(
      'codes valid:',
      codes.length > 0 && codes.every((c) => (AGENT_DEFINITIONS as any)[c] ? true : false),
      '· codes:', codes.join(', ') || '(none)',
    );
  }
  if (result.error) console.log('llm error:', result.error);
  console.log('final output (truncated):', String(result.output || '').slice(0, 400));
  process.exit(observed ? 0 : 3);
}

main();
