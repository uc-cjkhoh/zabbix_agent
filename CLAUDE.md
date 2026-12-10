# CLAUDE.md — Zabbix Agent KB

A map, not a manual. Detail lives in `docs/`.

## 1. Read first
1. [README.md](README.md)
2. [docs/architecture/overview.md](docs/architecture/overview.md), then [design-plan.md](docs/architecture/design-plan.md)
3. The doc for the area you touch (table in section 9). Update it in the same change.

Rulebook: `/unified/user/cj/general_kb/agent-behavior/` is the system prompt for this KB. Load its `core/`
files always; load the rest by task from its `README.md`. Conflicts are settled by its `core/precedence.md`.
Project type: **no matching type, core only** ([D4](docs/decisions/d4-project-type-core-only.md)).

## 2. Where the code is
Undecided ([open question](docs/decisions/README.md)). The project root is `/unified/user/cj/` on any machine;
keep other folders clean and isolated. This KB is docs only: never scaffold code into it. `.claude/` holds tooling hooks, not product code ([D14](docs/decisions/d14-changelog-generated-in-root.md)).

## 3. Golden rules
Full text, same numbers: [docs/development/coding-standards.md](docs/development/coding-standards.md).
1. **Docker only** for every runtime component (every change).
2. **No network clashes:** check the host's bridges first; use a different subnet and port than the host (every change).
5. **Read-only first** against Zabbix; rule 6: each new write is its own sign-off (every server change).
7. **Never interpolate unvalidated input**, including model output, into a command, query or path (every server change).
8. **Bound every query** with a limit and a time limit; say when a limit was hit (every server change).
12. **Secrets in one place:** never in docs, logs, commits or chat; placeholders only.
14. **Declared is not verified:** mark anything not seen on the real system as *unverified*.
15. **Same-change rule:** a change that alters a described fact updates its doc before done.
16. **Grafana is read-only and never a second alert engine:** its own Zabbix token, a SELECT-only database role, no alert rules.
17. **Operational data stays in the network:** no external service, no run-time outbound dependency.

## 4. What this is
A local Zabbix AI agent: Zabbix detects problems and Grafana shows them at once; a Llama model on llama.cpp, fed by the
agent's own bounded read-only Zabbix client, stores an analysis that Grafana shows beside the problem. Grafana is the only notification surface. No MCP server runs: it is gated on a tool-call benchmark ([D7](docs/decisions/d7-thin-readonly-mcp-server.md)). Status: design plan approved; implementation plan written; scope cut by [D19](docs/decisions/d19-scope-cut-after-full-review.md) on 2026-11-27, awaiting the owner's review; the agent was deployed on the testbed on 2026-12-07 (merged into `main` on 2026-12-10 together with the dashboard; the code is on `main` in the codebase repo).

## 5. Build, run, test, deploy
The llama, Zabbix, PostgreSQL and agent slices run on the testbed, and Grafana runs since 2026-12-07 (code root `/unified/user/cj/ai_agent/zabbix_agent/codebase/` on the workstation; the testbed copy sits at `/unified/user/cj/ai_agent/zabbix_agent/`, the same files without the `codebase/` level). On the testbed, from its code root:
`./scripts/fetch-model.sh` (one-time download), `docker compose --env-file .env --env-file deploy/versions.env -f deploy/compose.yaml up -d` (start; the one-shot `migrate` and the `agent` service are behind `--profile setup` and `--profile agent`, so a plain `up` creates neither; `down` stops it,
the volume `zbxai_models` is removed separately), `./scripts/check-llama.sh` (egress, health, one chat), `./scripts/secrets-init.sh` (database password and web login into the volume `zbxai_secrets`, run before the first `up`; needs the git-ignored `deploy/secrets/web-credential`, one line `user:password`).
Grafana is `http://<testbed>:13000` with the shared development login ([D16](docs/decisions/d16-zabbix-web-and-grafana-on-lan-with-shared-login.md)); Zabbix web is published on `0.0.0.0:${ZBXAI_ZBXWEB_PORT}` (18080) since 2026-12-07, so `http://<testbed>:18080` works from the LAN (no tunnel needed); llama's web UI is published on `0.0.0.0:18082` since 2026-12-07 (it joined `front`, so it can now reach outside: [D12](docs/decisions/d12-operational-data-stays-in-network.md) addendum). **Scope cut 2026-11-27 ([D19](docs/decisions/d19-scope-cut-after-full-review.md)):** the llama proxy, the official MCP server and the log replay rig are gone from the repo and from the testbed, and the replay objects on the real Zabbix were removed. **State 2026-11-27 (observed after the cleanup):** `zbxai_llama`, `zbxai_postgres`, `zbxai_zabbix_server` and `zbxai_zabbix_web` run healthy, the new compose file is applied, and Zabbix web answers only on the testbed's own `127.0.0.1:18080` (`ssh -L 18080:127.0.0.1:18080 <testbed>`, then `http://127.0.0.1:18080`). Grafana (13000) was stopped from 2026-11-24 and started again on 2026-12-07 at the owner's request (by name: `docker compose ... up -d --no-deps grafana`; never a plain `up`); its one datasource `zbxai-analyses` is read-only and works, and a provisioned dashboard `AI analyses` (uid `zbxai-analyses`, one table panel on `v_ai_analyses`, newest first, 200 rows at most, refresh 30 s) shows the analyses since 2026-12-10 (Task 2.9; observed): `http://<testbed>:13000/d/zbxai-analyses`. Its problems view (the Zabbix plugin datasource) is not built. **Agent deployed (2026-12-07, observed, [testbed.md](docs/operations/testbed.md#agent-deployed-2026-12-07)):** `zbxai_agent` runs healthy (compose profile `agent`; start with `up -d --no-deps agent`, never a plain `up`, which would recreate Grafana); the database `zbxai_agent`, the read-only Zabbix users, tokens, the webhook media type and action exist (`scripts/zbx-wiring.sh apply|status|teardown --signoff P1,...,P9`, `scripts/install-zbx-token.sh`). A Zabbix problem on a host in `ZBXAI modules` or `ZBXAI simulated` of severity Warning or higher reaches a stored analysis (proven with the D20 simulator); Grafana runs (see above) and since 2026-12-10 shows the analyses on the dashboard `AI analyses`. **Simulated service (D20, 2026-12-07, observed):** the host `payments-sim` in the group `ZBXAI simulated` exists on the real Zabbix with 3 open problems (severity 2, 3, 4) next to the old `Zabbix agent is not available`; remove with `scripts/zbx-sim.sh teardown --signoff W1,W2,W3,W4`. **Time zone (2026-12-07, observed):** all containers, PostgreSQL, Zabbix web and Grafana use Malaysia time (`ZBXAI_TZ`, default `Asia/Kuala_Lumpur`); stored times are unchanged (UTC epoch, `timestamptz`). Safe-operation rules for the testbed: [docs/operations/testbed.md](docs/operations/testbed.md).
Start or stop the whole stack on the testbed with `/unified/user/cj/ai_agent/zabbix_agent/scripts/zbxai-stack.sh start|stop|status [--dry-run] [--except grafana]` (plain `docker start`/`stop` in dependency order, waits for health; the file exists only on the testbed host, in neither git repo and not on the workstation). Never start, stop or reconfigure anything on the testbed without the user asking. Credentials live only in
the git-ignored `docs/operations/credentials.local.md`.

## 6. Source layout
Code root `/unified/user/cj/ai_agent/zabbix_agent/codebase/` (a git repo since 2026-11-26, local, no remote): `deploy/` (compose.yaml, versions.env, models.sources, models.sha256), `scripts/` (fetch-model.sh, check-llama.sh, secrets-init.sh, ship-test.sh, lock.sh, test-entry.sh, test-store.sh, zbx-sim.sh, zbx-wiring.sh, install-zbx-token.sh, bench-toolcall.sh), `Dockerfile` (targets `runtime`, `test`), `pyproject.toml`, `requirements.lock` (16 runtime pins) and `requirements-dev.lock` (22 pins: adds pytest and ruff), both made by `scripts/lock.sh` (regenerated 2026-11-27 without `mcp`), `tools/zbx_provision/` (Task 1.3: Zabbix template, read-only role, users and tokens as code; the template part has run only on a throwaway Zabbix, never on the real one), `tools/zbx_provision/wiring.py` and `media/zbxai_webhook.js` (the agent wiring: read-only role, users, tokens, webhook media type, secret macro and action; applied to the real Zabbix on 2026-12-07 with `scripts/zbx-wiring.sh`, sign-offs P1 to P9), `tools/zbx_sim/` and `scripts/zbx-sim.sh` ([D20](docs/decisions/d20-simulated-service-for-zabbix.md): a simulated service that raises a Warning, an Average and a High problem on the real Zabbix through the sender protocol; `apply|fire|clear|status|teardown`, each write needs its `--signoff`), `src/zbxai/` (`config`, `models`, `store`, `zabbix_client`, `llm`, `pipeline`, `lookups` and `toolloop` (D21 tool loop, two tools: built and unit-tested as uncommitted files on the branch `feat/tool-loop`, **not wired into the worker and not deployed**, gate 1 failed twice on 2026-12-07: 0 of 10, then 1 of 10 after the option B tuning), and `tools/bench/` with `scripts/bench-toolcall.sh` (the isolated tool-call benchmark), `health`, `receiver`, `worker`, `agent` (the one-service launcher) and `migrate` (roles and schema): deployed on the testbed 2026-12-07; 425 unit tests and the 64 isolated integration, e2e and live-Zabbix tests (a real agent process, the roles, the store, the D20 simulator and the Zabbix wiring) pass as of 2026-12-07; no MCP server is written or planned until tool calls prove reliable (D7), and the sweep is cut (D19)), `deploy/postgres/migrations/001_init.sql` (applied by `python -m zbxai.migrate`, the compose one-shot `migrate`; ran twice on the testbed on 2026-12-07), `deploy/grafana/provisioning/datasources/zbxai.yaml` (the read-only datasource; works, observed 2026-12-07), `deploy/grafana/provisioning/dashboards/zbxai.yaml` (the dashboard provider) and `deploy/grafana/dashboards/analyses.json` (the dashboard; deployed 2026-12-10; merged into `main`), `tests/unit/`, `tests/integration/test_store.py` and `tests/e2e/` (database-backed tests run with `./scripts/test-store.sh`: it creates a throwaway internal network and PostgreSQL, snapshots every other container before, during and after, runs the tests, removes everything and fails on any difference; the owner's standing permission for such isolated test runs is in [testbed.md](docs/operations/testbed.md)). Tests run only in a container on the testbed: `./scripts/ship-test.sh [pytest-args]` from the workstation (needs `ZBXAI_SSH_TARGET` in `.env`); `./scripts/lock.sh` regenerates the hashed lock.

## 7. Design rules
No custom UI is built (Grafana is the monitoring UI, D11); UI/browser rules from agent-behavior are dropped.

## 8. KB directory map
The one copy of the tree.
```
./
├── README.md  CLAUDE.md  CHANGELOG.md (generated)  .gitignore
├── .claude/                      # settings.json, hooks/update-changelog.py, hooks/reap-session-tmp.sh, hooks/reap-session-scratchpad.sh
└── docs/
    ├── README.md
    ├── guide/                    # beginners-guide.md (teaching guide for a reader with no background)
    ├── architecture/             # index.md, overview.md, design-plan.md, built-system.md, topology.md, topology-facts.md
    ├── decisions/                # README.md (index + open questions), d1..d21 (d15, d17, d18 withdrawn; d21 approved, gate 1 failed twice)
    ├── operations/               # testbed.md, credentials.local.md (git-ignored)
    ├── topology/                 # static viewer: index.html, topology.css, topology.js, topology-data.js (built vs target)
    └── development/              # coding-standards, review-guidelines, implementation-plan/, backlog/, run-logs/
```

## 9. Where things live
| Task | Code path | Doc |
|---|---|---|
| Understand the system shape | none yet | [architecture/overview.md](docs/architecture/overview.md) |
| Networks, ports, containers, flows | `deploy/compose.yaml` | [architecture/topology.md](docs/architecture/topology.md) |
| Understand why and how it behaves | none yet | [architecture/design-plan.md](docs/architecture/design-plan.md) |
| Change or add a decision | none | [decisions/README.md](docs/decisions/README.md) |
| Touch the testbed | none | [operations/testbed.md](docs/operations/testbed.md) |
| Write code or config | none yet | [development/coding-standards.md](docs/development/coding-standards.md) |
| Temp files a session creates (name them `claude-tmp-<sid8>-<name>` in `$TMPDIR`, `<sid8>` = first 8 characters of the session id; removed on Stop; the scratchpad is deleted at session end, so keep nothing there) | `.claude/hooks/reap-session-tmp.sh`, `.claude/hooks/reap-session-scratchpad.sh` | the script header |
| Change the change log or its hook | `.claude/hooks/update-changelog.py` | [D14](docs/decisions/d14-changelog-generated-in-root.md) |
| Review or call work done | none | [development/review-guidelines.md](docs/development/review-guidelines.md) |
| Change Grafana dashboards or its datasource | `deploy/compose.yaml` (`grafana` service) | [D11](docs/decisions/d11-grafana-monitoring-ui.md), [design plan](docs/architecture/design-plan.md) section 6a |
| Build the system (task order, protocol, gates) | none yet | [implementation-plan](docs/development/implementation-plan/index.md) |
| Add or pick a to-do | none | [development/backlog/index.md](docs/development/backlog/index.md) |
| Record blocked work | none | [development/run-logs/blocked](docs/development/run-logs/blocked) |
