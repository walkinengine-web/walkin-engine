#!/bin/bash
# E2E: the complete onboarding journey against the live dev API + honest edge cases.
# Usage: bash tools/e2e-onboarding-final.sh   (API must be running on :3001)
set -u
BASE=http://localhost:3001
EMAIL="final$RANDOM$RANDOM@walkin.test"; FAIL=0
ok(){ echo "  [PASS] $1"; }; bad(){ echo "  [FAIL] $1"; FAIL=1; }

REG=$(curl -s -X POST $BASE/auth/register -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\",\"password\":\"Passw0rd!\",\"firstName\":\"Final\",\"lastName\":\"E2E\"}")
TOKEN=$(echo "$REG" | grep -oE '"token":"[^"]*"' | cut -d'"' -f4)
[ -n "$TOKEN" ] && ok "register -> token" || { bad "register: $REG"; exit 1; }
H="Authorization: Bearer $TOKEN"

S=$(curl -s $BASE/auth/email/status -H "$H")
echo "$S" | grep -q "\"email\":\"$EMAIL\"" && ok "auth/email/status (honest, req.user.sub fix)" || bad "email/status: $S"

V=$(curl -s -X POST $BASE/auth/email/verify-link -H "$H" -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\"}")
{ echo "$V" | grep -q '"sent":false'; } && ok "email/verify-link honest dev-mode (sent:false)" || bad "verify-link: $V"

F=$(curl -s -X POST $BASE/auth/forgot-password -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL\"}")
echo "$F" | grep -qE '"ok":true' && ok "auth/forgot-password honest" || bad "forgot: $F"

OB=$(curl -s -X POST $BASE/onboarding/complete -H "$H" -H "Content-Type: application/json" -d '{"name":"Final E2E","businessName":"Final Cafe","industry":"Cafe","category":"Cafe","city":"Chandigarh","state":"Punjab","country":"India","postalCode":"160017","phone":"+91 99999 00000","timezone":"Asia/Kolkata","plan":"FREE_TRIAL"}')
BIZ=$(echo "$OB" | grep -oE '"business":\{"id":"[^"]*"' | grep -oE '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
[ -n "$BIZ" ] && ok "onboarding/complete -> business $BIZ" || { bad "complete: $(echo $OB | head -c 200)"; exit 1; }

P1=$(curl -s -X POST $BASE/onboarding/progress -H "$H" -H "Content-Type: application/json" -d "{\"step\":4,\"businessId\":\"$BIZ\",\"data\":{\"goals\":[\"More leads\"]}}")
echo "$P1" | grep -q '"step":4' && ok "progress save (step 4)" || bad "progress save: $P1"
P2=$(curl -s $BASE/onboarding/progress -H "$H")
echo "$P2" | grep -q '"step":4' && ok "progress restore (resume at step 4)" || bad "progress restore: $P2"

C=$(curl -s -X POST $BASE/onboarding/context -H "$H" -H "Content-Type: application/json" -d "{\"services\":[\"Espresso\",\"Brunch\"],\"challenge\":\"Low walk-ins\"}")
echo "$C" | grep -q '"servicesCount":2' && ok "context saved (2 services + memory)" || bad "context: $C"

G=$(curl -s -X POST $BASE/onboarding/goals -H "$H" -H "Content-Type: application/json" -d '{"goals":["More walk-ins","More reviews"],"horizonDays":30}')
echo "$G" | grep -q '"primaryGoal":"MORE_VISITS"' && ok "goals -> primaryGoal MORE_VISITS" || bad "goals: $G"

PM=$(curl -s -X POST $BASE/onboarding/permissions -H "$H" -H "Content-Type: application/json" -d '{"permissions":["Read business data","Research & analysis","Generate content drafts"]}')
echo "$PM" | grep -q '"publishAuthorized":false' && ok "permissions saved (publish approval-gated)" || bad "permissions: $PM"

A=$(curl -s -X POST $BASE/onboarding/audit -H "$H" -H "Content-Type: application/json" -d '{}')
TASK=$(echo "$A" | grep -oE '"taskId":"[^"]*"' | head -1 | cut -d'"' -f4)
echo "$A" | grep -q '"started":true' && ok "audit -> task $TASK on existing runtime" || bad "audit: $A"

AC=$(curl -s -X POST $BASE/onboarding/activate -H "$H" -H "Content-Type: application/json" -d '{}')
echo "$AC" | grep -q '"activated":true' && ok "activate -> plan + autonomous kickoff" || bad "activate: $AC"

L=$(curl -s "$BASE/integrations/google-business/locations" -H "$H")
echo "$L" | grep -q '"reason":"NO_GBP"' && ok "google locations -> honest NO_GBP" || bad "locations: $L"

SL=$(curl -s -X POST "$BASE/integrations/google-business/select-location" -H "$H" -H "Content-Type: application/json" -d "{\"businessId\":\"$BIZ\",\"locationId\":\"loc-xyz\"}")
echo "$SL" | grep -q '"reason":"NO_GBP"' && ok "select-location -> honest NO_GBP (no fake binding)" || bad "select-location: $SL"

EMAIL2="other$RANDOM@walkin.test"
T2=$(curl -s -X POST $BASE/auth/register -H "Content-Type: application/json" -d "{\"email\":\"$EMAIL2\",\"password\":\"Passw0rd!\",\"firstName\":\"O\",\"lastName\":\"T\"}" | grep -oE '"token":"[^"]*"' | cut -d'"' -f4)
X=$(curl -s $BASE/onboarding/progress -H "Authorization: Bearer $T2")
echo "$X" | grep -q '"data":null' && ok "cross-tenant: B sees none of A's progress" || bad "cross-tenant: $X"

echo "=== JOURNEY: $([ $FAIL -eq 0 ] && echo ALL PASSED || echo SOME FAILED) ==="
exit $FAIL
