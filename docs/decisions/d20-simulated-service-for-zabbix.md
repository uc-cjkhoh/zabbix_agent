---
title: D20 Simulated service for Zabbix
description: Owner-requested fake service that raises a few Warning, Average and High problems on Zabbix through the sender protocol, to test the agent against; it does not reinstate the replay rig
components: []
---

# D20 — A simulated service that raises errors on Zabbix

**Status:** owner decision (2026-12-07): "create a simulated service that connect to zabbix, the simulated service should display few error / warning messages on zabbix". The owner chose the sender-protocol approach and signed off writes W1 to W5 on the real Zabbix.

**Decision:** one fake host `payments-sim` in the host group `ZBXAI simulated`, a trapper-only host (no agent, no interface) with two items and three triggers. A one-shot, bounded container pushes scripted values with the Zabbix sender protocol. The code is `tools/zbx_sim/` and `scripts/zbx-sim.sh` in the code root (never in this KB).

| Severity | Problem name on Zabbix (observed 2026-12-07) |
|---|---|
| Warning (2) | `payments-sim: latency 950 ms (limit 800 ms)` |
| Average (3) | `payments-sim: ERROR db connection pool exhausted (50/50 in use), requests are queueing (error log)` |
| High (4) | `payments-sim: CRITICAL upstream gateway returned 502 on 3 retries, payments are failing (critical log)` |

**Sign-offs given (rule 6), each one only for these objects:**
- W1 host group `ZBXAI simulated`; W2 host `payments-sim`; W3 items `sim.log` (log, trapper) and `sim.latency_ms` (float, trapper), allowed senders `172.30.61.0/24`; W4 triggers (the three above); W5 the pushed values (5 per `fire`, 2 per `clear`, at most 20 per run).
- `python -m tools.zbx_sim` refuses `apply` and `teardown` without `--signoff W1,W2,W3,W4`, and `fire` and `clear` without `W5`.

**Why the sender protocol (not `history.push`):** no API token, role, user group or user is needed, so four fewer writes and no new secret. Zabbix checks the allowed addresses against the sender's address, so the items allow the app subnet. `fire` and `clear` use no login at all.

**How it runs:** `scripts/zbx-sim.sh apply|fire|clear|status|teardown` starts one container from the kept test image on the existing internal network `zbxai_app` (no published port, no new network, 256 MB, read-only root), ships `tools/` on stdin, runs, and removes itself. `apply`, `status` and `teardown` log in to Zabbix web with the shared development login (D16) read from `deploy/secrets/web-credential` on the testbed into a 0600 file inside the container's tmpfs; it is never on a command line. The script snapshots every other container before and after and fails on any change.

**Bounds and guards:** at most 20 values per run, every socket call has a timeout, a refused step is retried 5 times and then fails. Names and keys are checked against a plain character set before they enter an expression (rule 7). `teardown` deletes only the host `payments-sim` and the group `ZBXAI simulated`, and refuses when that host is also in another group or the group holds another host.

**What it is not:** it does not reinstate the replay rig removed by [D19](d19-scope-cut-after-full-review.md) (no log replay, no `history.push`, no token) and it adds no product component. It is test tooling, like `scripts/test-store.sh`. Since 2026-12-07 the agent is deployed and these problems reach an analysis (see Addendum).

**Verified (2026-12-07):** 32 unit tests (the whole unit suite was 338 then, 352 after the wiring; `ruff` clean); the whole cycle (apply twice, fire, three problems with the severities and names above, `status`, clear resolves all three, teardown leaves nothing) on a throwaway Zabbix 8.0.0 through `scripts/test-store.sh`, with every other container unchanged and nothing left behind; then on the real Zabbix: `apply` created 7 objects and a second `apply` changed nothing, `fire` had 5 of 5 values accepted and `status` showed the three open problems. On the real Zabbix `clear` also ran later the same day (all three problems resolved) and `fire` again; `teardown` has not been run there (*unverified* there, verified on the throwaway).

**Remove it:** `scripts/zbx-sim.sh teardown --signoff W1,W2,W3,W4` (see the backlog item `sim-service-teardown`).

## Addendum (2026-12-07): the simulator now feeds the agent
The agent was deployed the same day (see [testbed](../operations/testbed.md#agent-deployed-2026-12-07)). The agent's read-only user group has read on both `ZBXAI modules` and `ZBXAI simulated`, so it can read the simulated problems; the host `payments-sim` stays only in `ZBXAI simulated` (so the teardown guard above still holds). The webhook action sends problems of severity Warning or higher in those two groups. `zbx-sim.sh clear` then `fire` raised 3 problems, the real Zabbix server posted them to the agent (3 x 202), and two analyses plus one grouped event were stored. They are separate teardowns, but the order matters (verified on a throwaway Zabbix 8.0.0): while the action names `ZBXAI simulated`, Zabbix refuses to delete that group, so `zbx-sim.sh teardown` removes the host, keeps the group, and exits 1 saying to remove the wiring first. Safe order: `zbx-wiring.sh teardown`, then `zbx-sim.sh teardown`. If the simulator is re-applied after the group was deleted, the group gets a new ID and the action only follows it after `zbx-wiring.sh apply` is run again.
