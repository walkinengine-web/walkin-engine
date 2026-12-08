# WalkIn Engine - Database Documentation

## Database Technology
- **PostgreSQL** 14+
- **Prisma** ORM for type-safe queries
- **Connection pooling** for performance

## Database Setup

### Prisma Migrations
```bash
# Create a new migration
cd packages/database
npx prisma migrate dev --name description

# Apply migrations
npx prisma migrate deploy

# Reset database
npx prisma migrate reset
```

### Prisma Studio
Visual database browser:
```bash
cd packages/database
npx prisma studio
```

## Database Schema

### 23 Models

#### Core
- **Tenant** - Multi-tenant organization
- **User** - Platform users
- **TenantMember** - User-tenant relationships
- **Business** - Client businesses
- **Location** - Business locations

#### Integrations
- **Integration** - Third-party service connections
- **OAuthCredential** - OAuth token storage

#### AI Agents
- **Department** - Agent departments
- **Agent** - AI agents
- **AgentSkill** - Agent capabilities
- **AgentTool** - Agent tools
- **Task** - Agent tasks
- **AgentExecution** - Task execution logs

#### Workflows
- **Workflow** - Automated workflows
- **WorkflowRun** - Workflow execution logs
- **WorkflowStep** - Workflow steps
- **Event** - System events

#### Business Data
- **BusinessMemory** - Learned business facts
- **Review** - Customer reviews
- **Post** - Social media posts
- **Keyword** - SEO keywords
- **RankingSnapshot** - SEO rankings
- **Competitor** - Competitor tracking

#### CRM
- **CrmLead** - Customer leads

#### Management
- **ActionApproval** - Action approvals
- **ActionLog** - Action logs
- **Report** - Generated reports

#### Billing
- **Subscription** - Customer subscriptions
- **UsageRecord** - Usage tracking

#### Notifications
- **Notification** - User notifications

## Key Indexes

```sql
-- Tenant isolation
CREATE INDEX idx_tenant_id ON Business(tenant_id);
CREATE INDEX idx_tenant_id ON User(tenant_id);

-- Performance
CREATE INDEX idx_business_tenant_slug ON Business(tenant_id, slug);
CREATE INDEX idx_location_business ON Location(business_id);
CREATE INDEX idx_agent_tenant ON Agent(tenant_id);
CREATE INDEX idx_task_agent ON Task(agent_id);
CREATE INDEX idx_task_status ON Task(status);
CREATE INDEX idx_workflow_tenant ON Workflow(tenant_id);
```

## Data Retention

- **Task executions**: 90 days
- **Agent logs**: 90 days
- **Reviews**: Indefinite
- **Posts**: Indefinite
- **Usage records**: 2 years for billing
- **Notifications**: 30 days

## Backup Strategy

- **Automated daily backups**
- **Point-in-time recovery** enabled
- **Cross-region replication** for production
- **Test restores** weekly
