#!/bin/sh
# Wrapper so the invocation stays short. Full P2 run (27 agents + orchestration)
# unless P2_SKIP_AGENTS=1 is exported. Logs to /tmp/p2_verify.log.
cd "$(dirname "$0")/.." || exit 1
node tools/p2_verify.cjs 2>&1 | tee /tmp/p2_verify.log
