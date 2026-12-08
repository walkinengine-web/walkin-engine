# Google Integration Compliance Report — WalkIn Engine (GBP, paid multi-tenant)

Basis: current Google My Business / Google Business Profile API **third-party
policy** (`developers.google.com/my-business/content/policies`, fetched this
audit). This determines whether our multi-tenant/agency architecture may run
paid customers' GBP actions through our own Google Cloud project.

## What the policy says (the binding rules)

1. **Third-party/agency access is allowed** — agencies, third parties, and
   developers may manage listings **only when authorized by the business
   owner**, and must let end-clients manage their own listings directly.
2. **No proxying one API project across many independent end-clients.**
   A provider may **not** require end-clients to use the provider's API
   project to access Business Profile; programmatic use by a third party
   requires applying for its **own distinct project**; you may not "provide
   indirect access" to your project; end users must **manually sign in**.
3. **Consent + disclosure.** Manager/credential changes must be disclosed to
   the owner within 48h; protect credential integrity; report unauthorized
   use immediately.
4. **Automated actions need explicit prior consent.** Automatic review
   replies, Q&A responses, or listing edits are **forbidden without prior
   specific and express consent**; automated content must follow prohibited-
   content policy; may not auto-revert Google-initiated changes.
5. **Churn.** On end of service, give the client **7 business days** to
   disassociate their GBP from the developer project, then relinquish all
   management permissions.

## Our architecture vs. policy

| Aspect | Current design | Compliant? |
|---|---|---|
| One shared GCP project (`GOOGLE_PROJECT_ID=<your-gcp-project-id>`) + one `GOOGLE_CLIENT_ID/SECRET` used to connect **every** tenant's GBP | `google-oauth.service.ts` stores the location refresh token into `Integration.credentials` per tenant, all under the single shared client/project | **NO** — this is exactly the "proxy one project across many end-clients" pattern the policy forbids |
| End-user sign-in | OAuth code flow exists, but the consent screen is our shared project's, not the customer's own project | **PARTIAL** — "end users must manually sign in" is met, but "own project" is not |
| Automated actions (post/reply/recommendation execution) | `GbpReviewsPostsService` gates writes behind an `ActionApproval` row + `ToolPolicyService` L2+approval gate; the approval lifecycle now **exists** (blocker B5 closed: `/approvals` create → approve → execute → verify, 72h TTL, no re-use) and **express consent is captured** at onboarding (blocker B8 closed, recorded as an Event-trail) and enforced in the tool policy (`CONSENT_REQUIRED` for external writes). Auto-revert not implemented | **PARTIAL → much improved** — approval + consent gates are live and unit-locked (`test/approval-lifecycle.spec.ts`, `test/tool-policy-enforcement.spec.ts`) |
| 48h change disclosure / churn 7-day disassociation | Not implemented | **NO** — still open; must land before the pilot scales beyond owner-consented connections |
| Shared-project proxy for paid tenants | New B10 gate: `assertGbpConnectCompliance` blocks GBP connect for paid plans (`STARTER/GROWTH/SCALE/ENTERPRISE`) with 403 `GBP_CONNECT_BLOCKED` unless `GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true` (operator-accepted disclosed interim); enforced at both `beginConnect` and `handleCallback`; free/trial = disclosed read-only interim | **GATE ENFORCED** — live: GROWTH → 403, FREE_TRIAL → 201 consent URL; `test/google-compliance-gate.spec.ts` (5 tests). The compliant end-state below is still the required architecture |

### Compliant target architecture (required before paid GBP actions)

- **Per-client Google authorization:** each customer (or agency) authenticates
  **their own** GBP location into a project they own/control; we do **not**
  broker all tenants' access through a single shared project. Practically:
  move to **per-location OAuth** where the refresh token is owned by the
  location's owner and the GCP project is the customer's (or a per-customer
  project), and our app is the OAuth client — not the project owner of record.
- **Store the relationship honestly:** `Integration.credentials` already holds
  per-tenant tokens; keep that, but the *project ownership* must be the
  end-client's, and we must support the customer managing their own listing.
- **Consent capture:** a stored, versioned "express consent" record for each
  automated capability (post, reply, profile edit) before any auto-action;
  this is the data `ActionApproval` should become (ties to B5).
- **Disclosure + churn:** emit a 48h owner-disclosure event when a manager/
  credential is added; on cancel, start the 7-business-day disassociation
  window and then strip access.

### Bottom line

The **shared-project, all-clients-through-our-GCP** design is **not a
compliant foundation for a paid GBP product.** Enabling paid GBP actions on it
risks a Google suspension of the shared project and of every tenant's access.
This is a **release-blocking** design change for any GBP write capability (see
blocker B10). Read-only, customer-owned connections (each customer authorizes
their own location, we only read) are a defensible interim posture for a
closed pilot, provided consent is captured and the shared-project limitation is
disclosed to pilot customers.

**Enforcement added this phase (B10 gate):** the shared-project proxy is no
longer a silent path — `assertGbpConnectCompliance` in `google-oauth.service.ts`
returns **403 `GBP_CONNECT_BLOCKED` for paid-plan tenants** unless the operator
explicitly sets `GOOGLE_GBP_SHARED_PROJECT_OPT_IN=true` (accepted disclosed
interim). Checked at both `beginConnect` and `handleCallback` (a stray code
exchange can't bypass it). Live-verified: GROWTH tenant connect → 403;
FREE_TRIAL → 201 consent URL. Automated GBP writes additionally require the
customer's recorded express consent (B8) — `CONSENT_REQUIRED` in the tool
policy. The per-client target architecture above remains the required end
state before paid GBP actions are enabled.

## Other providers

- **DataForSEO / Semrush (B1):** GATED on authorized entitlements; adapter +
  honesty locks are compliant (no scraping). No policy violation found.
- **CRM/WhatsApp/email (B4):** provider seam is clean; WhatsApp Business API
  requires Meta's terms + a verified business — GATED on a real provider.
- **AI (OpenAI/DeepSeek/Anthropic):** standard API terms; **no per-tenant
  consent/quota model** — a commercial exposure (cost + ToS data-use), not a
  Google issue.
