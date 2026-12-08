# WalkIn Engine - Security Documentation

## Authentication

### JWT Strategy
- Access tokens: 7-day expiration
- Refresh tokens: 30-day expiration
- HttpOnly cookies for web
- Bearer token for API

### Password Security
- Bcrypt hashing (10 rounds)
- Minimum 8 characters
- Complexity requirements enforced

### Session Management
- Redis for session storage
- Automatic token refresh
- Logout invalidates all tokens

## Authorization

### Role-Based Access Control (RBAC)

| Role | Access Level |
|------|--------------|
| SUPER_ADMIN | Full platform access |
| TENANT_ADMIN | All tenant resources |
| BUSINESS_ADMIN | Specific business resources |
| USER | Limited access to assigned resources |

### Permission System
```typescript
// Granular permissions
permissions: [
  'business:read',
  'business:write',
  'agent:execute',
  'integration:connect',
  'billing:manage'
]
```

## Multi-Tenancy Security

### Tenant Isolation
- Every query includes `tenantId`
- No cross-tenant data access
- TenantGuard on all protected routes
- Database-level row filtering

### Data Segregation
```typescript
// Example tenant query
const business = await prisma.business.findFirst({
  where: {
    id: businessId,
    tenantId: tenant.id  // Always included
  }
});
```

## API Security

### Headers (Helmet.js)
- Content-Security-Policy
- X-Frame-Options: DENY
- X-Content-Type-Options: nosniff
- Strict-Transport-Security

### CORS
- Whitelist origins only
- Credentials allowed for API
- Preflight caching

### Rate Limiting
```typescript
// 100 requests per 15 minutes per user
@ThrottlerGuard(100, 15 * 60)
```

### Input Validation
- class-validator on DTOs
- Sanitization of all inputs
- SQL injection prevention via Prisma
- XSS prevention via output encoding

## Integration Security

### OAuth Flow
- PKCE for public clients
- State parameter for CSRF protection
- Token storage encrypted
- Automatic token refresh

### API Keys
- Stored encrypted in database
- Never exposed to frontend
- Rotated regularly
- Scoped permissions

## Monitoring & Logging

### Audit Logs
- All user actions logged
- Tenant + user ID tracked
- IP address recorded
- Immutable log storage

### Security Events
- Failed login attempts
- Permission violations
- Unusual access patterns
- Integration failures

### Alerting
- Sentry for error tracking
- Email alerts for security events
- Slack notifications for incidents

## Compliance

### GDPR
- Data export functionality
- Right to deletion
- Consent management
- Data portability

### SOC 2
- Access logging
- Encryption at rest
- Regular security audits
- Incident response procedures

## Best Practices

1. **Never log sensitive data** - No passwords, tokens, PII
2. **Validate all inputs** - Server and client side
3. **Use HTTPS everywhere** - No HTTP in production
4. **Implement CSP** - Prevent XSS attacks
5. **Regular security audits** - Dependabot, Snyk
6. **Keep dependencies updated** - npm audit
7. **Encrypt data at rest** - Database encryption enabled
8. **Secure backups** - Encrypted backup storage
