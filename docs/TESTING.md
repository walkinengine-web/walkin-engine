# WalkIn Engine - Testing Guide

## Test Structure

### Unit Tests
- Location: `*.spec.ts` files alongside source
- Framework: Jest
- Coverage target: 80%

### Integration Tests
- Location: `test/` directory
- Framework: Jest + Supertest
- Database: Test PostgreSQL instance

### E2E Tests
- Framework: Playwright or Cypress
- User flows: Authentication, business setup, agent execution

## Running Tests

```bash
# All tests
npm test

# API tests only
npm run test:api

# Web tests only
npm run test:web

# E2E tests
npm run test:e2e

# With coverage
npm run test:cov

# Watch mode
npm run test:api -- --watch
```

## Test Coverage

### Backend Tests
- [ ] Auth module (login, register, refresh)
- [ ] Tenant CRUD operations
- [ ] Business CRUD with tenant isolation
- [ ] Location management
- [ ] Integration connections
- [ ] Agent execution flow
- [ ] Task queue processing
- [ ] Workflow execution
- [ ] Billing webhooks
- [ ] Notification delivery

### Frontend Tests
- [ ] Authentication flow
- [ ] Dashboard rendering
- [ ] Agent center interactions
- [ ] Business profile updates
- [ ] Integration connections
- [ ] Form validations

## Test Data

### Factories
```typescript
// test/factories/tenant.factory.ts
export const createTenant = (overrides?: Partial<Tenant>) => ({
  id: faker.string.uuid(),
  name: faker.company.name(),
  plan: PlanId.STARTER,
  status: TenantStatus.ACTIVE,
  ...overrides
});
```

### Seeding
```bash
# Seed test database
npm run db:seed

# Reset test database
npm run db:reset
```

## CI/CD Integration

Tests run automatically on:
- Pull request creation
- Push to main branch
- Release tags

Quality gates:
- All tests pass
- Coverage >= 80%
- No critical vulnerabilities
- TypeScript compiles without errors
