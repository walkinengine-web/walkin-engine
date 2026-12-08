import { PrismaClient } from '@prisma/client';
import { TenantStatus, TenantPlan, AGENT_DEFINITIONS } from '@walkin/shared';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding WalkIn Engine database...\n');

  const demoTenant = await prisma.tenant.upsert({
    where: { id: 'tenant-demo-001' },
    update: {},
    create: {
      id: 'tenant-demo-001',
      name: 'Demo Business',
      slug: 'demo-business',
      email: 'admin@demobusiness.com',
      status: TenantStatus.ACTIVE,
      plan: TenantPlan.PRO,
      settings: {
        brandColor: '#00e5a0',
        brandName: 'Demo Business',
        timezone: 'America/New_York',
        language: 'en',
      },
    },
  });

  console.log('✅ Created tenant:', demoTenant.name);

  const adminUser = await prisma.user.upsert({
    where: { id: 'user-admin-001' },
    update: {},
    create: {
      id: 'user-admin-001',
      tenantId: demoTenant.id,
      email: 'admin@demobusiness.com',
      firstName: 'Demo',
      lastName: 'Admin',
      // Demo seed only: a non-usable placeholder (NOT a credential — never use
      // this login in production).
      password: 'x'.repeat(53),
      role: 'TENANT_ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });

  console.log('✅ Created admin user:', adminUser.email);

  const sampleBusiness = await prisma.business.create({
    data: {
      tenantId: demoTenant.id,
      name: 'Demo Coffee Shop',
      industry: 'RESTAURANT',
      description: 'A sample coffee shop for demonstration',
      website: 'https://democoffee.shop',
      phone: '+1-555-0100',
      email: 'hello@democoffee.shop',
      status: 'ACTIVE',
    },
  });

  console.log('✅ Created business:', sampleBusiness.name);

  const departments = [
    { code: 'INTELLIGENCE', name: 'Business Intelligence' },
    { code: 'SEO', name: 'Search Engine Optimization' },
    { code: 'REPUTATION', name: 'Reputation Management' },
    { code: 'MARKETING', name: 'Marketing' },
    { code: 'OPERATIONS', name: 'Operations' },
    { code: 'GROWTH', name: 'Growth' },
  ];

  const deptMap: Record<string, string> = {};
  for (const dept of departments) {
    const created = await prisma.department.create({
      data: {
        tenantId: demoTenant.id,
        name: dept.name,
        code: dept.code,
        description: `${dept.name} department`,
        isActive: true,
      },
    });
    deptMap[dept.code] = created.id;
  }

  console.log('✅ Created', departments.length, 'departments');

  const agentTools: Record<string, Array<{ name: string; description: string; provider: string }>> = {
    WALKIN_AI: [
      { name: 'dispatch_agent', description: 'Delegate work to a specialist agent in the team', provider: 'orchestrator' },
    ],
    INTELLIGENCE_LEAD: [
      { name: 'web_search', description: 'Web search for research', provider: 'web_search' },
      { name: 'analyze_keywords', description: 'Analyze business keywords', provider: 'seo' },
    ],
    SEO_LEAD: [
      { name: 'web_search', description: 'Web search for SEO research', provider: 'web_search' },
      { name: 'track_rankings', description: 'Track keyword rankings', provider: 'seo' },
    ],
    REPUTATION_LEAD: [
      { name: 'get_reviews', description: 'Fetch GBP reviews', provider: 'gbp' },
      { name: 'reply_to_review', description: 'Reply to GBP review', provider: 'gbp' },
    ],
    MARKETING_LEAD: [
      { name: 'generate_content', description: 'Generate marketing content', provider: 'content' },
      { name: 'publish_post', description: 'Publish GBP post', provider: 'gbp' },
      { name: 'generate_image', description: 'Generate image content', provider: 'content' },
    ],
    OPERATIONS_LEAD: [
      { name: 'get_business_info', description: 'Get GBP business info', provider: 'gbp' },
      { name: 'update_business_info', description: 'Update GBP business info', provider: 'gbp' },
    ],
    GROWTH_LEAD: [
      { name: 'get_analytics', description: 'Get business analytics', provider: 'analytics' },
      { name: 'generate_report', description: 'Generate business report', provider: 'analytics' },
    ],
    BUSINESS_AUDIT: [
      { name: 'web_search', description: 'Search business info online', provider: 'web_search' },
      { name: 'audit_website', description: 'Audit business website', provider: 'seo' },
    ],
    MARKET_RESEARCH: [
      { name: 'web_search', description: 'Search market information', provider: 'web_search' },
    ],
    COMPETITOR_INTEL: [
      { name: 'web_search', description: 'Search competitor information', provider: 'web_search' },
    ],
    KEYWORD_RESEARCH: [
      { name: 'analyze_keywords', description: 'Analyze keywords', provider: 'seo' },
      { name: 'web_search', description: 'Search keyword data', provider: 'web_search' },
    ],
    LOCAL_SEO: [
      { name: 'get_reviews', description: 'Fetch local reviews', provider: 'gbp' },
      { name: 'audit_website', description: 'Audit local SEO signals', provider: 'seo' },
    ],
    RANK_TRACKING: [
      { name: 'track_rankings', description: 'Track keyword rankings', provider: 'seo' },
    ],
    WEBSITE_SEO: [
      { name: 'audit_website', description: 'Full website SEO audit', provider: 'seo' },
      { name: 'web_search', description: 'Search SEO best practices', provider: 'web_search' },
    ],
    REVIEW_MANAGEMENT: [
      { name: 'get_reviews', description: 'Fetch all reviews', provider: 'gbp' },
      { name: 'reply_to_review', description: 'Reply to a review', provider: 'gbp' },
    ],
    CUSTOMER_QA: [
      { name: 'get_reviews', description: 'Fetch customer Q&A', provider: 'gbp' },
      { name: 'send_notification', description: 'Send response notification', provider: 'communication' },
    ],
    CRM_LEAD: [
      { name: 'create_lead', description: 'Create a new lead', provider: 'crm' },
      { name: 'send_notification', description: 'Notify about new leads', provider: 'communication' },
    ],
    CONTENT_STRATEGY: [
      { name: 'web_search', description: 'Research content trends', provider: 'web_search' },
      { name: 'generate_content', description: 'Generate content strategy', provider: 'content' },
    ],
    GBP_POSTS: [
      { name: 'publish_post', description: 'Create and publish GBP post', provider: 'gbp' },
      { name: 'get_business_info', description: 'Get GBP business info', provider: 'gbp' },
    ],
    CREATIVE_MEDIA: [
      { name: 'generate_content', description: 'Generate text content', provider: 'content' },
      { name: 'generate_image', description: 'Generate image with AI', provider: 'content' },
    ],
    GBP_OPERATIONS: [
      { name: 'get_business_info', description: 'Get GBP location info', provider: 'gbp' },
      { name: 'update_business_info', description: 'Update GBP info', provider: 'gbp' },
      { name: 'get_reviews', description: 'Fetch all reviews', provider: 'gbp' },
    ],
    LOCATION_MANAGEMENT: [
      { name: 'get_business_info', description: 'Get location data', provider: 'gbp' },
      { name: 'update_business_info', description: 'Update location data', provider: 'gbp' },
    ],
    AUTOMATION: [
      { name: 'send_notification', description: 'Send automation notifications', provider: 'communication' },
      { name: 'get_analytics', description: 'Get automation metrics', provider: 'analytics' },
    ],
    ANALYTICS: [
      { name: 'get_analytics', description: 'Retrieve analytics data', provider: 'analytics' },
      { name: 'generate_report', description: 'Generate analytics report', provider: 'analytics' },
    ],
    GROWTH_STRATEGY: [
      { name: 'web_search', description: 'Research growth strategies', provider: 'web_search' },
      { name: 'get_analytics', description: 'Get growth metrics', provider: 'analytics' },
    ],
    REPORTING: [
      { name: 'get_analytics', description: 'Retrieve data for reports', provider: 'analytics' },
      { name: 'generate_report', description: 'Generate comprehensive report', provider: 'analytics' },
    ],
    CONVERSION_OPTIMIZATION: [
      { name: 'audit_website', description: 'Audit conversion funnel', provider: 'seo' },
      { name: 'get_analytics', description: 'Get conversion metrics', provider: 'analytics' },
    ],
  };

  const createdAgents: Array<{ code: string; id: string }> = [];
  for (const [code, def] of Object.entries(AGENT_DEFINITIONS)) {
    const deptId = def.department ? deptMap[def.department] : null;

    const agent = await prisma.agent.upsert({
      where: { id: `agent-${code.toLowerCase()}-demo` },
      update: {},
      create: {
        tenantId: demoTenant.id,
        businessId: sampleBusiness.id,
        departmentId: deptId,
        name: def.name,
        code: def.code,
        description: def.description,
        systemPrompt: buildSystemPrompt(def),
        role: def.name,
        responsibilities: [def.description],
        skills: [def.code.toLowerCase().replace(/_/g, '-')],
        tools: (agentTools[code] || []).map(t => t.name),
        inputSchema: {},
        outputSchema: {},
        permissionLevel: def.permissionLevel,
        status: 'IDLE',
        isActive: true,
        config: { model: def.model },
        metadata: { department: def.department },
      },
    });

    createdAgents.push({ code: def.code, id: agent.id });
  }

  console.log('✅ Created', createdAgents.length, 'agents');

  console.log('🌱 Seeding agent tools...');
  let toolCount = 0;
  for (const { code, id } of createdAgents) {
    const tools = agentTools[code] || [];
    for (const tool of tools) {
      await prisma.agentTool.create({
        data: {
          agentId: id,
          name: tool.name,
          description: tool.description,
          provider: tool.provider,
          config: {},
          permissions: [],
          isActive: true,
        },
      });
      toolCount++;
    }
  }
  console.log(`✅ Created ${toolCount} agent tools`);

  console.log('\n🎉 Seeding complete!');
  console.log('\n📋 Default credentials:');
  console.log('   Email: admin@demobusiness.com');
  console.log('   Password: (set via auth endpoint)');
  console.log('\n🚀 Start the app with: npm run dev');
}

function buildSystemPrompt(def: any): string {
  return `You are ${def.name}, an AI agent in the WalkIn Engine system.
Description: ${def.description}
Permission Level: ${def.permissionLevel}
Model: ${def.model}

IMPORTANT RULES:
- You have access to tools. Use them when needed to accomplish the user's request.
- Always use tools for real data - do not make up information.
- Be concise, actionable, and professional.
- Provide structured, organized responses.`;
}

main()
  .catch(e => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
