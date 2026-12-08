#!/usr/bin/env python3
"""
live_vps_test.py — runs on VPS, no secrets leave the box.
Reads .env via Python (safe), calls local API, prints summary only.
"""
import os, sys, json, subprocess, re

# ── Read .env safely ──────────────────────────────────────────────────────────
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

if not EMAIL or not PASS:
    print("FATAL: SUPER_ADMIN_EMAIL or SUPER_ADMIN_PASSWORD not set")
    sys.exit(1)

API = "http://127.0.0.1:3001"

def api(method, path, token=None, data=None, timeout=120):
    hdrs = {"Content-Type": "application/json"}
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    payload = json.dumps(data) if data else None
    r = subprocess.run(
        ["curl", "-s", "-X", method, f"{API}{path}",
         "-H", "Content-Type: application/json"] +
        ([f"-H", f"Authorization: Bearer {token}"] if token else []) +
        (["-d", payload] if payload else []),
        capture_output=True, text=True, timeout=timeout
    )
    try:
        return json.loads(r.stdout)
    except Exception:
        return {"_raw": r.stdout[:500], "_err": r.stderr[:200]}

# ── Login ─────────────────────────────────────────────────────────────────────
print("── Login ──")
login_resp = api("POST", "/auth/login", data={"email": EMAIL, "password": PASS})
token = login_resp.get("access_token", "")
if not token:
    print("LOGIN FAILED:", str(login_resp)[:200])
    sys.exit(1)
print(f"Token obtained ({token[:10]}…)")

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

def run_intel(bid):
    return api("POST", f"/gbp-intelligence/run/{bid}", token=token, data={}, timeout=180)

def summarize(data, label):
    p = data.get("profile", {})
    w = data.get("website", {})
    h = data.get("health", {})
    print(f"  Profile : {p.get('status','?'):12s}  score={str(p.get('completionScore','?')):>4s}  missing={p.get('missingFields',[])[:5]}")
    print(f"  Website : {w.get('status','?'):12s}  score={str(w.get('overallScore','?')):>4s}  url={str(w.get('url','?'))[:50]}")
    print(f"  Health  : {h.get('status','?'):12s}  score={str(h.get('overallScore','?')):>4s}  note={h.get('note','?')}")
    print(f"  Recs    : {data.get('recommendationsCreated', 0)}")

# ── STEP 1: Create 5 businesses ───────────────────────────────────────────────
print("\n=== STEP 1: Create 5 businesses (real Google Maps names/URLs) ===")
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

# ── STEP 2: Intelligence pipeline ────────────────────────────────────────────
print("\n=== STEP 2: Intelligence pipeline per business ===")
for (name, *_rest), bid in zip(businesses, bids):
    print(f"\n── {name} ({bid}) ──")
    result = run_intel(bid)
    summarize(result, name)

# ── STEP 3: Agent inventory ───────────────────────────────────────────────────
print("\n=== STEP 3: Agent inventory ===")
agents = api("GET", "/agents", token=token)
agent_list = agents.get("agents", agents) if isinstance(agents, dict) else agents
if isinstance(agent_list, list):
    print(f"  Total agents: {len(agent_list)}")
    for a in agent_list[:10]:
        print(f"    {a.get('code','?'):28s}  status={a.get('status','?'):10s}  tools={a.get('tools', a.get('availableTools','?'))}")
else:
    print(f"  Raw: {str(agents)[:500]}")

# ── STEP 4: Provider config ───────────────────────────────────────────────────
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
