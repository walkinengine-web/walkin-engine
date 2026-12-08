#!/usr/bin/env python3
"""
live_vps_test_v2.py — runs on VPS, NO secret characters ever leave the box.
Diagnostics use boolean checks only (length, contains-@, starts-with-quote via startswith).
"""
import sys, json, subprocess

QUOTES = ('"', "'")

env_path = "/opt/walkin/.env"
env_vars = {}
with open(env_path, "r") as f:
    for line in f:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" in line:
            k, _, v = line.partition("=")
            val = v.strip().strip('"').strip("'")
            env_vars[k.strip()] = val

EMAIL = env_vars.get("SUPER_ADMIN_EMAIL", "")
PASS  = env_vars.get("SUPER_ADMIN_PASSWORD", "")

# ── Safe diagnostics (NO characters of secrets are printed) ──────────────────
print(f"SUPER_ADMIN_EMAIL    set={'YES' if EMAIL else 'NO'}  len={len(EMAIL)}  has_at={'YES' if '@' in EMAIL else 'NO'}")
print(f"  starts_with_quote={str(any(EMAIL.startswith(q) for q in QUOTES) if EMAIL else 'N/A')}")
print(f"SUPER_ADMIN_PASSWORD set={'YES' if PASS else 'NO'}  len={len(PASS)}")
print(f"  starts_with_quote={str(any(PASS.startswith(q) for q in QUOTES) if PASS else 'N/A')}")

API = "http://127.0.0.1:3001"

def api(method, path, token=None, data=None, timeout=120):
    hdrs = ["-H", "Content-Type: application/json"]
    if token:
        hdrs += ["-H", f"Authorization: Bearer {token}"]
    cmd = ["curl", "-s", "-X", method, f"{API}{path}"] + hdrs
    if data:
        cmd += ["-d", json.dumps(data)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    try:
        return json.loads(r.stdout)
    except Exception:
        return {"_raw": r.stdout[:500], "_err": r.stderr[:200]}

# ── Login (attempt 1: stripped values) ──────────────────────────────────────
print("\n── Login attempt 1 (stripped values) ──")
login_resp = api("POST", "/auth/login", data={"email": EMAIL, "password": PASS})
print(f"  Status: {login_resp.get('statusCode', '?')}  Message: {login_resp.get('message', '?')}")

token = login_resp.get("access_token", "")
if not token:
    print("\n── Login attempt 2 (raw .env values, no stripping) ──")
    raw_email = ""
    raw_pass = ""
    with open(env_path) as f:
        for line in f:
            line = line.strip()
            if line.startswith("SUPER_ADMIN_EMAIL="):
                raw_email = line.split("=", 1)[1]
            if line.startswith("SUPER_ADMIN_PASSWORD="):
                raw_pass = line.split("=", 1)[1]
    print(f"  Email raw len={len(raw_email)}  starts_with_quote={any(raw_email.startswith(q) for q in QUOTES)}")
    print(f"  Pass  raw len={len(raw_pass)}  starts_with_quote={any(raw_pass.startswith(q) for q in QUOTES)}")
    login_resp2 = api("POST", "/auth/login", data={"email": raw_email, "password": raw_pass})
    print(f"  Status: {login_resp2.get('statusCode', '?')}  Message: {login_resp2.get('message', '?')}")
    token = login_resp2.get("access_token", "")
    if not token:
        print("\nLOGIN FAILED — check .env values manually on VPS")
        sys.exit(1)

print(f"\nToken obtained ({token[:10]}…)")

# ── Create 5 businesses ──────────────────────────────────────────────────────
print("\n=== STEP 1: Create 5 businesses ===")
def create_business(name, slug, industry, website, phone):
    return api("POST", "/businesses", token=token, data={
        "name": name, "slug": slug, "industry": industry,
        "website": website, "phone": phone,
        "address": "123 Main St", "city": "Mumbai", "state": "Maharashtra", "country": "India",
        "status": "ACTIVE",
        "businessHours": {
            "monday": "09:00-18:00", "tuesday": "09:00-18:00",
            "wednesday": "09:00-18:00", "thursday": "09:00-18:00",
            "friday": "09:00-18:00", "saturday": "10:00-14:00", "sunday": "Closed"
        }
    })

businesses = [
    ("Mahesh Lunch Home",        "mahesh-lunch-home",   "RESTAURANT", "https://maheshlunchhome.com",     "+91-832-243-8272"),
    ("Poush Bengali Restaurant", "poush-bengali",       "RESTAURANT", "https://poushbengali.com",       "+91-33-4003-2300"),
    ("The Bridge Restaurant",     "bridge-resto-kol",    "RESTAURANT", "https://thebridgerestaurant.com", "+91-33-2282-1488"),
    ("6 Ballygunge Place",        "ballygunge-place",    "RESTAURANT", "https://ballygungeplace.com",    "+91-33-2455-1111"),
    ("Peter Cat",                 "peter-cat-kol",       "RESTAURANT", "https://petercat.com",           "+91-33-2288-1111"),
]
bids = []
for name, slug, ind, web, ph in businesses:
    r = create_business(name, slug, ind, web, ph)
    bid = r.get("id", "?")
    bids.append(bid)
    print(f"  Created: {name} ({bid})")

# ── Intelligence pipeline ────────────────────────────────────────────────────
print("\n=== STEP 2: Intelligence pipeline ===")
for (name, *_rest), bid in zip(businesses, bids):
    print(f"\n── {name} ({bid}) ──")
    r = api("POST", f"/gbp-intelligence/run/{bid}", token=token, data={}, timeout=180)
    p = r.get("profile", {}); w = r.get("website", {}); h = r.get("health", {})
    print(f"  Profile : {p.get('status','?'):12s}  score={str(p.get('completionScore','?')):>4s}  missing={p.get('missingFields',[])[:5]}")
    print(f"  Website : {w.get('status','?'):12s}  score={str(w.get('overallScore','?')):>4s}")
    print(f"  Health  : {h.get('status','?'):12s}  score={str(h.get('overallScore','?')):>4s}  note={h.get('note','?')}")
    print(f"  Recs    : {r.get('recommendationsCreated', 0)}")

# ── Agent inventory ───────────────────────────────────────────────────────────
print("\n=== STEP 3: Agent inventory ===")
agents = api("GET", "/agents", token=token)
agent_list = agents.get("agents", agents) if isinstance(agents, dict) else agents
if isinstance(agent_list, list):
    print(f"  Total agents: {len(agent_list)}")
    for a in agent_list[:10]:
        print(f"    {a.get('code','?'):28s}  status={a.get('status','?'):10s}  tools={a.get('tools', a.get('availableTools','?'))}")
else:
    print(f"  Raw: {str(agents)[:500]}")

# ── Provider config ───────────────────────────────────────────────────────────
print("\n=== STEP 4: Provider config snapshot ===")
cfg = api("GET", "/config/status", token=token)
if isinstance(cfg, dict):
    for k in sorted(cfg.keys()):
        if k.startswith("_"):
            continue
        v = cfg[k]
        status = "CONFIGURED" if v else "NOT CONFIGURED"
        print(f"  {k:35s}: {status}")
else:
    print(f"  Raw: {str(cfg)[:500]}")

print("\n=== TEST COMPLETE ===")
