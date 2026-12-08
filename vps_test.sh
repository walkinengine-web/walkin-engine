#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
# live-vps-test.sh — VPS pe hi run hota hai. Secrets NEVER leave the VPS.
# Reads .env via set -a, calls local API, prints only summary stats.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# Source .env safely (handles values with special chars)
set -a
source /opt/walkin/.env
set +a

API="http://127.0.0.1:3001"
EMAIL="${SUPER_ADMIN_EMAIL:-}"
PASS="${SUPER_ADMIN_PASSWORD:-}"

# ── Login (token is used but never printed) ──────────────────────────────────
echo "── Login ──"
RESP=$(curl -s -X POST "$API/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASS}\"}")
TOKEN=$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('access_token',''))" 2>/dev/null || echo "")
if [ -z "$TOKEN" ]; then
  echo "LOGIN FAILED — check credentials"
  echo "$RESP" | head -5
  exit 1
fi
echo "Token obtained"
AUTH=( -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" )

# ── Create business ──────────────────────────────────────────────────────────
create_business() {
  local name="$1" slug="$2" industry="$3" website="$4" phone="$5"
  curl -s -X POST "$API/businesses" "${AUTH[@]}" \
    -d "$(python3 -c "
import json
print(json.dumps({
  'name':'$name','slug':'$slug','industry':'$industry',
  'website':'$website','phone':'$phone',
  'address':'123 Main St','city':'Mumbai','state':'Maharashtra','country':'India',
  'status':'ACTIVE','businessHours':{
    'monday':'09:00-18:00','tuesday':'09:00-18:00','wednesday':'09:00-18:00',
    'thursday':'09:00-18:00','friday':'09:00-18:00','saturday':'10:00-14:00','sunday':'Closed'
  }
}))
")"
}

# ── Run intelligence pipeline ────────────────────────────────────────────────
run_intel() {
  local bid="$1"
  curl -s --max-time 120 -X POST "$API/gbp-intelligence/run/$bid" "${AUTH[@]}" -d '{}'
}

summarize() {
  echo "$1" | python3 -c "
import sys,json
try:
  d=json.load(sys.stdin)
  p=d.get('profile',{}); w=d.get('website',{}); h=d.get('health',{})
  print(f\"  Profile  : {p.get('status','?'):12s} score={str(p.get('completionScore','?')):>4s}  missing={p.get('missingFields',[])[:5]}\")
  print(f\"  Website  : {w.get('status','?'):12s} score={str(w.get('overallScore','?')):>4s}\")
  print(f\"  Health   : {h.get('status','?'):12s} score={str(h.get('overallScore','?')):>4s}  note={h.get('note','?')}\")
  print(f\"  Recs     : {d.get('recommendationsCreated',0)}\")
except Exception as e:
  print(f'  PARSE ERROR: {e}')
  sys.stdin.seek(0)
  print(sys.stdin.read()[:400])
" 2>/dev/null
}

extract_id() {
  echo "$1" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('id',''))"
}

# ══════════════════════════════════════════════════════════════════════════════
echo ""
echo "=== STEP 1: Create 5 businesses (real Google Maps names/URLs) ==="

B1=$(create_business "Mahesh Lunch Home"        "mahesh-lunch-home"   "RESTAURANT" "https://maheshlunchhome.com"     "+91-832-243-8272")
B2=$(create_business "Poush Bengali Restaurant" "poush-bengali"       "RESTAURANT" "https://poushbengali.com"       "+91-33-4003-2300")
B3=$(create_business "The Bridge Restaurant"     "bridge-resto-kol"    "RESTAURANT" "https://thebridgerestaurant.com" "+91-33-2282-1488")
B4=$(create_business "6 Ballygunge Place"        "ballygunge-place"    "RESTAURANT" "https://ballygungeplace.com"    "+91-33-2455-1111")
B5=$(create_business "Peter Cat"                 "peter-cat-kol"       "RESTAURANT" "https://petercat.com"           "+91-33-2288-1111")

for resp in "$B1" "$B2" "$B3" "$B4" "$B5"; do
  ID=$(echo "$resp" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('id','?'))")
  NM=$(echo "$resp" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d.get('name','?'))")
  echo "  Created: $NM ($ID)"
done

BID1=$(extract_id "$B1"); BID2=$(extract_id "$B2")
BID3=$(extract_id "$B3"); BID4=$(extract_id "$B4"); BID5=$(extract_id "$B5")

echo ""
echo "=== STEP 2: Intelligence pipeline per business ==="

for pair in "1:$BID1:Mahesh Lunch Home" "2:$BID2:Poush Bengali" "3:$BID3:The Bridge" "4:$BID4:6 Ballygunge Place" "5:$BID5:Peter Cat"; do
  IFS=':' read -r _ bid bname <<< "$pair"
  echo ""
  echo "── Business $bname ($bid) ──"
  RESULT=$(run_intel "$bid")
  summarize "$RESULT"
done

echo ""
echo "=== STEP 3: Agent inventory ==="
AGENTS=$(curl -s "$API/agents" "${AUTH[@]}")
echo "$AGENTS" | python3 -c "
import sys,json
try:
  d=json.load(sys.stdin)
  agents = d.get('agents', d) if isinstance(d, dict) else d
  if isinstance(agents, list):
    print(f'  Total agents returned: {len(agents)}')
    for a in agents[:8]:
      print(f\"    {a.get('code','?'):28s}  status={a.get('status','?'):10s}  tools={a.get('tools',a.get('availableTools','?'))}\")
    print('    ...')
  else:
    print(str(d)[:500])
except Exception as e:
  print(f'  Error: {e}')
  sys.stdin.seek(0)
  print(sys.stdin.read()[:500])
" 2>/dev/null

echo ""
echo "=== STEP 4: Provider config snapshot ==="
curl -s "$API/config/status" "${AUTH[@]}" | python3 -c "
import sys,json
try:
  d=json.load(sys.stdin)
  if isinstance(d, dict):
    for k,v in sorted(d.items()):
      st = 'CONFIGURED' if v else 'NOT CONFIGURED'
      print(f'  {k:35s}: {st}')
  else:
    print(str(d)[:500])
except Exception as e:
  print(f'  Error: {e}')
  sys.stdin.seek(0)
  print(sys.stdin.read()[:400])
" 2>/dev/null || echo "  (config/status unavailable for this role — expected)"

echo ""
echo "=== TEST COMPLETE ==="
