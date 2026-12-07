---
title: Topology
description: Environment, Docker networks, containers, ports, flows and resource budget for the rehearsal testbed
components: []
---

# Topology

Detail behind the [overview](overview.md) and the [design plan](design-plan.md). It owns subnets and ports
([D3](../decisions/d3-network-isolation.md)). **Status: designed; on the testbed exist the networks `zbxai_front`, `zbxai_model` and `zbxai_app`, the volumes `zbxai_models`, `zbxai_pgdata`, `zbxai_grafana` and `zbxai_secrets`, and the containers `zbxai_llama` (3B model), `zbxai_postgres`, `zbxai_zabbix_server`, `zbxai_zabbix_web` and `zbxai_grafana`, see [testbed](../operations/testbed.md). Checked 2026-11-26: after a pause since 2026-11-24, `zbxai_postgres`, `zbxai_zabbix_server` and `zbxai_zabbix_web` were started again at the owner's request; `zbxai_grafana` is still stopped (not removed, volume kept), so port 13000 does not answer; nothing else is created (no receiver, worker, tools or test networks). Code for the receiver, worker, pipeline, clients and store exists in the code root but is not deployed. **Deployed on the testbed on 2026-12-07 (observed, see [Agent deployed](../operations/testbed.md#agent-deployed-2026-12-07)):** the one-service agent `zbxai_agent` (compose profile `agent`, healthy, on `app` and `model`), the one-shot `zbxai_migrate` (ran twice), the database `zbxai_agent` with the roles `zbxai_agent_rw` and `zbxai_grafana_ro`, the extended `scripts/secrets-init.sh`, a runtime-only image, the new volume `zbxai_provision` (the API token files) and, on the real Zabbix, the read-only users, role, user group, webhook media type, secret macro and action. Not running: Grafana (stopped), so its datasource file is provisioned in the repo and on the testbed but never connected. [D19](../decisions/d19-scope-cut-after-full-review.md) (2026-11-27) cut the edge proxy, the interim MCP server and the replay rig from this design; they are no longer defined in the repo, and on 2026-11-27 the containers `zbxai_edge`, `zbxai_mcp` and `zbxai_replay` and the volumes `zbxai_edge_conf` and `zbxai_replay_data` were removed from the testbed (observed, see [Cleanup done](../operations/testbed.md#cleanup-done-d19-2026-11-27)). Checked again 2026-11-27 after that cleanup: `zbxai_llama`, `zbxai_postgres`, `zbxai_zabbix_server` and `zbxai_zabbix_web` are running and healthy, `zbxai_zabbix_web` was recreated and publishes `127.0.0.1:18080` only, and `zbxai_grafana` is still exited.** A side-by-side picture of the built and target topology is in the [viewer](../topology/index.html); keep its `topology-data.js` in step with this file. Observed facts come from the
[testbed survey](../operations/testbed.md); figures marked *estimate* are not measured; items marked *unverified* have a
check in the [verification backlog](../development/backlog/design-verification.md).

## 1. Environment
```
 workstation dataweb                  LAN 10.168.48.0/22 (gateway 10.168.50.254)
 10.168.49.20  (no Docker)  ----------------------------------------------+
   edits the code and this KB                                              |
   ssh (port 22): docker CLI + test streams                                |
   browser / curl to Grafana                                               |
                                                                           |
 testbed chcluster  10.168.50.40 (ens33)  AlmaLinux 9.8, 8 vCPU, 15 GiB, no GPU, 40 GB free
 ├── docker0               172.17.0.0/16   default bridge, unused         (Docker)
 ├── br-470f01c69c37       172.25.0.0/24   containers ch1..ch4, stopped   (another project: not ours)
 └── project block         172.30.60.0/21  reserved, not yet created       (this project, section 3)

 real 50+ modules: another host, not reachable, not connected (sizing reference only, D13)
```

## 2. Container and network topology
```
 LAN ─ Grafana :13000 ─┐         ssh tunnel ─ Zabbix web 127.0.0.1:18080 ─┐
                       │                                                  │
 ┌─ zbxai_front ───────┴──────────────────────────────────────────────────┴─────────────────┐
 │  zbxai_grafana :3000                          zbxai_zabbix_web :8080                      │
 │  172.30.60.0/24, NOT internal (egress possible)                                           │
 └──────┬─────────────────────────────────────────────────────────────────────────────────────┘
        │ (grafana, zabbix_web also on app)
 ┌─ zbxai_app (172.30.61.0/24, internal: true) ──────────────────────────────────────────────┐
 │  zbxai_postgres :5432     zbxai_zabbix_server :10051      zbxai_agent :8000 (receiver and │
 │  zbxai_disk_reporter      zbxai_loadgen / zbxai_fault_* (transient)       worker modules) │
 └───────────────────────────────┬─────────────────────────────────────────────────────────────┘
                                 │ (agent and zabbix_server also on model)
 ┌─ zbxai_model (172.30.62.0/24, internal: true) ────────────────────────────────────────────┐
 │  zbxai_llama :8080  (llama-server, --parallel 1, model file in volume zbxai_models)       │
 │  reached only by zbxai_agent (analysis) and zbxai_zabbix_server (health check)            │
 └───────────────────────────────────────────────────────────────────────────────────────────┘

 transient:  zbxai_test (172.30.63.0/24, internal) = zbxai_pgtest + zbxai_test_run (integration tests; created and removed by `scripts/test-store.sh` for each run, none exists between runs)
             zbxai_setup (172.30.64.0/24, NOT internal) = one-shot model download and lock-file generation (PyPI), removed after
```

## 3. Networks
| Network | Subnet | Internal | Members | Purpose |
|---|---|---|---|---|
| `zbxai_front` | 172.30.60.0/24 | no | grafana, zabbix_web | Only path to published ports (Grafana on the LAN, Zabbix web on host loopback) |
| `zbxai_app` | 172.30.61.0/24 | yes | all services except llama | Service traffic; no egress |
| `zbxai_model` | 172.30.62.0/24 | yes | llama, agent, zabbix_server | Model traffic; no egress |
| `zbxai_test` | 172.30.63.0/24 | yes | pgtest, test_run | Throwaway test runs |
| `zbxai_setup` | 172.30.64.0/24 | no | the model download container and the lock-file container (`zbxai_lock_<pid>`, `scripts/lock.sh`) | Setup downloads only |

- **Project block 172.30.60.0/21** (60 to 67; 65 to 67 spare). Containers use Docker DNS names (the container name), no
  fixed IPs.
- **Checked against** what the testbed showed: the LAN 10.168.48.0/22, `docker0` 172.17.0.0/16 and the ClickHouse
  network 172.25.0.0/24. No overlap.
- **Not checked, owner to confirm:** that 172.30.60.0/21 is unused across the wider network. A bridge in a range your
  network already routes would hijack the testbed's route to it (resolvers, a proxy). Add any such addresses to
  `ZBXAI_USED_RANGES`. `deploy.sh` also compares against the live `docker network ls` subnets at deploy time.
- **Honest gap:** Grafana and Zabbix web are on `zbxai_front`, so they can reach out. Nothing depends on that at run time
  and nothing enforces it. Every other container is on internal networks only; the egress check proves it.
- **Verified (2026-11-24):** published ports work on containers attached to both `front` and `app` (Zabbix web 18080 and Grafana 13000 reached from the workstation; Zabbix web has been loopback-only in the compose file since D19).

## 4. Containers
All names start with `zbxai_`. Image tags and digests are fixed in `versions.env` (Task 0.2). RAM figures are *estimates*.

| Container | Networks | Listens (internal) | Published | Volumes | RAM est. |
|---|---|---|---|---|---|
| `zbxai_postgres` | app | 5432 | none | `zbxai_pgdata` (databases: `zabbix`, owned by the superuser `zabbix`, exists; `zbxai_agent`, the analysis store, owner role `zbxai_agent_rw`, read-only role `zbxai_grafana_ro`: created by `zbxai_migrate`, **not on the testbed yet**), `zbxai_secrets/pg` | 0.16 GB observed idle |
| `zbxai_zabbix_server` | app, model | 10051 (trapper) | none | none | 1.0 GB |
| `zbxai_zabbix_web` | front, app | 8080 (observed) | 127.0.0.1:18080, host loopback only ([D16](../decisions/d16-zabbix-web-and-grafana-on-lan-with-shared-login.md) amended by [D19](../decisions/d19-scope-cut-after-full-review.md); observed on the testbed 2026-11-27 after the container was recreated: `127.0.0.1:18080->8080`, and the LAN refuses 18080) | none (reads `zbxai_secrets/zabbix`) | 0.05 GB observed |
| `zbxai_grafana` | front, app | 3000 | 0.0.0.0:13000 (D16; first planned as the LAN address) | `zbxai_grafana`, `zbxai_secrets/grafana` | 0.17 GB observed |
| `zbxai_agent` (receiver and worker modules, one service, [D19](../decisions/d19-scope-cut-after-full-review.md); **deployed 2026-12-07 as `python -m zbxai.agent`, compose profile `agent`, healthy**: read-only root, tmpfs `/tmp`, `stop_grace_period` 60 s, healthcheck `GET /healthz` only) | app, model | 8000 (receiver; env `RECEIVER_PORT` overrides it, used by tests only) | none | `zbxai_secrets/agent` (read-only: `pg_dsn`, `receiver_token`, `zbx_token`) | 0.5 GB estimate (0.2 receiver, 0.3 worker) |
| `zbxai_migrate` (one-shot, **compose profile `setup`; ran twice on 2026-12-07, the second run applied nothing**) | app | none | none | `zbxai_secrets/pg` and `zbxai_secrets/migrate` (read-only); runs as user 70:70 | transient |
| `zbxai_llama` | model | 8080 | none | `zbxai_models` (read-only) | 6.0 GB (8B); the 3B observed at 1.8 GB (4k context), 4.9 GB idle and 6.3 GB after a 12.5k prompt (32k context) |
| `zbxai_disk_reporter` | app | none | none | none | 0.05 GB |
| `zbxai_loadgen`, `zbxai_fault_*` | app | none | none | none | 0.4 GB |
| `zbxai_zbx_sim_run_<pid>` (one-shot, [D20](../decisions/d20-simulated-service-for-zabbix.md), test tooling; 2026-12-07) | app | none | none | none (code and the login travel on stdin into a tmpfs) | 0.25 GB limit, transient: lives a few seconds to about 15 s per `scripts/zbx-sim.sh` call; sends values to `zbxai_zabbix_server:10051` and, for apply, status and teardown, calls `zbxai_zabbix_web:8080` |
| `zbxai_pgtest`, `zbxai_test_run` | test | 5432 (pgtest) | none | none | 0.5 GB, transient; `pgtest` (512 MB limit) lives only during `scripts/test-store.sh` (first run 2026-11-26). Unit-test runs today are `zbxai_test_run_<pid>` on `--network none` (`scripts/ship-test.sh`), a different, simpler path |

Also created, none long-lived: the volume `zbxai_secrets` (written by `scripts/secrets-init.sh`, read read-only by each service from its own
sub-directory: `pg`, `zabbix` and `grafana` exist on the testbed; `migrate` and `agent` are defined in the extended script, which has not been run there) and the
one-shot `zbxai_provision` (app network, removed after it finishes; section 10; not built). The agent's `zbx_token` is not made by `secrets-init`: it comes from
provisioning, a write to the real Zabbix that needs the owner's separate go (rule 6), and the `agent` profile fails fast without it.

Total about 10 to 11 GB of 15 GiB, matching the design budget. The agent calls the bounded Zabbix client in-process; the
model gets no tools and no MCP server runs (D7 is gated, [D19](../decisions/d19-scope-cut-after-full-review.md)).

## 5. Data flows
| From | To | Protocol and port | Network | Purpose |
|---|---|---|---|---|
| loadgen, fault reporters, disk reporter | zabbix_server | Zabbix trapper, 10051 | app | Simulated and measured values |
| zabbix_server | postgres | PostgreSQL, 5432 | app | Zabbix history and configuration |
| zabbix_web | postgres, zabbix_server | 5432, 10051 | app | Frontend |
| zabbix_server (webhook media type) | agent (receiver) | HTTP POST `/v1/events`, 8000 | app | Problem events to the agent: 202 accepted or grouped, 200 duplicate, 200 ignored (a valid `RESOLVED` event, never stored), 503 queue full or store down, 401, 413, 422; `severity` and `clock` may be ints or digit strings (the webhook media type itself is not built, so the real payload is *unverified*) |
| zabbix_server | agent, grafana, llama | HTTP GET `/healthz`, `/api/health`, `/health` | app, model | Self-monitoring |
| agent | postgres | PostgreSQL as `zbxai_agent_rw`, database `zbxai_agent` | app | Queue and analyses |
| agent (worker) | zabbix_web | Zabbix JSON-RPC `/api_jsonrpc.php`, read-only token | app | Bounded context reads |
| agent (worker) | llama | HTTP `/v1/chat/completions`, 8080 | model | One analysis call at a time |
| grafana | zabbix_web | JSON-RPC, its own read-only token | app | Problems view, trends |
| grafana | postgres | PostgreSQL as `zbxai_grafana_ro` (SELECT-only), database `zbxai_agent`, datasource file `deploy/grafana/provisioning/datasources/zbxai.yaml` (the password is `${ZBXAI_GRAFANA_DB_PASSWORD}`, set by an entrypoint wrapper from `/run/secrets/grafana/db_password`; *unverified* end to end, Grafana is stopped) | app | AI-analyses table |
| people | grafana | HTTP 13000 | LAN, front | The only notification surface |
| owner | zabbix_web | HTTP 18080 through an ssh tunnel | ssh, front | Fallback view and administration |
| workstation | testbed | ssh 22 | LAN | Docker CLI and test streams |

Nothing leaves the network at run time ([D12](../decisions/d12-operational-data-stays-in-network.md)). Images and the
model are downloaded at setup by the Docker daemon and the one-shot container on `zbxai_setup`.

## 6. Access
- **Grafana** is published on `0.0.0.0` (`ZBXAI_GRAFANA_BIND`), port 13000, by owner decision ([D16](../decisions/d16-zabbix-web-and-grafana-on-lan-with-shared-login.md)), with one shared development login over plain HTTP. It was reached from the workstation across the LAN with firewalld active (2026-11-24).
- **Zabbix web** is published on host loopback only, `127.0.0.1:18080` ([D16](../decisions/d16-zabbix-web-and-grafana-on-lan-with-shared-login.md) amended by [D19](../decisions/d19-scope-cut-after-full-review.md)): it is admin-capable, so reach it through an ssh tunnel (forward a local port to 127.0.0.1:18080 on the testbed). Applied on the testbed 2026-11-27 (observed): it listens on `127.0.0.1:18080` only and answers 200 there, and the LAN ports refuse connections. Tunnel from the workstation: `ssh -L 18080:127.0.0.1:18080 <testbed>`, then `http://127.0.0.1:18080`.
- **Llama** is not published; only the agent (analysis) and Zabbix server (health check) reach it, on the internal `zbxai_model` network. The LAN proxy was withdrawn ([D19](../decisions/d19-scope-cut-after-full-review.md)).
- **Zabbix server 10051 is not published**: no outside agents report in (D13).
- **Firewall, unverified:** firewalld is active and its rules are unreadable here. Docker's own NAT rules may route
  published ports around firewalld zones, and Docker 29 may behave differently again, so the port may be reachable
  although the rules look closed, and firewalld may not be protecting it. Task 1.4 step 6 finds out; do not assume. If a
  port is blocked, use the tunnel and ask the owner; never change the firewall.
- **Links:** `ZBXAI_ZBXWEB_BASE_URL` stays unset, so Grafana shows event IDs as text (viewers cannot reach loopback).

## 7. Storage, secrets, time
- **Named volumes only** (SELinux Enforcing, no bind labels, and the daemon may be remote): `zbxai_pgdata`, `zbxai_models`, `zbxai_grafana`, `zbxai_secrets`.
  Grafana's plugin lives in the image (outside the volume); the migrations are baked into the runtime image (`/app/migrations`, since 2026-11-27), and the Grafana datasource file is a read-only bind mount of `deploy/grafana/provisioning/datasources` (not a named volume; its effect under SELinux is *unverified*, Grafana is stopped). Compose sets explicit
  `name:` on every network and volume so no name gets a second prefix.
- **Secrets** are created by a one-shot container in the named volume `zbxai_secrets` (one sub-directory per consuming service, mounted
  read-only, owner and mode set for that service's non-root user), not bind-mounted files; if the volume `subpath` option or SELinux blocks this, a `0600` env
  file inside the same volume is the fallback (D2). *Unverified* (backlog `compose-remote-and-secrets`). Values never appear in this KB.
  Sub-directories after the 2026-11-27 build (modes 0500 for the directory and 0400 for files; passwords are hex, generated only if absent, and every other copy is derived from one source file;
  `scripts/secrets-init.sh` was run twice against a throwaway volume on the testbed on 2026-11-27 and behaved as listed here, with no change on the second run; it has not been run on the real volume): `pg` (`db_password`, owner 70:70, exists), `zabbix` (`db_password`, exists),
  `grafana` (`admin_user`, `admin_password`, exist; `db_password`, owner 472:0, new), `migrate` (`agent_password` and `grafana_password`, the single sources, owner 70:70, new) and
  `agent` (`pg_dsn` and `receiver_token`, owner 10001:10001, new; `zbx_token` comes from provisioning).
- **Disk (estimate, unverified):** images and the two model files take about 10 GB; Zabbix history grows with NVPS (83 at
  the reference, 250 at 3 times). The rehearsal starts at history 3 days and trends 30 days and is resized from the
  measurement in Task 1.4 step 8. The 40 GB free is shared.
- **Time zones:** every container runs `TZ=UTC`; Zabbix web `PHP_TZ=UTC`; PostgreSQL `timezone=UTC`; Grafana default
  timezone UTC. The testbed's own zone (America/New_York) is never used in code. Variable names to confirm at build.

## 8. Resource policy
- Set `mem_limit` on every container from measured usage plus headroom, after Phase 1. **No tight limit on `zbxai_llama` before
  the benchmark:** a memory-mapped model's page cache can count against a container limit and thrash.
- `llama-server` threads: benchmark at 6 and 8 on 8 vCPU; 6 leaves headroom for Zabbix and PostgreSQL. Pick from the result.
- The ClickHouse project shares the host; never exceed the grant, and stop transient containers when a run ends.

## 9. Values for `.env` (git-ignored, at the code repo root; never in `deploy/` or `src/`)
| Key | Value |
|---|---|
| `ZBXAI_PREFIX` | `zbxai` |
| `ZBXAI_FRONT_SUBNET` / `_APP_` / `_MODEL_` / `_TEST_` / `_SETUP_` | 172.30.60.0/24, .61.0/24, .62.0/24, .63.0/24, .64.0/24 |
| `ZBXAI_GRAFANA_BIND`, `ZBXAI_GRAFANA_PORT` | 0.0.0.0, 13000 (D16) |
| `ZBXAI_ZBXWEB_PORT` | 18080 (the compose file binds it to 127.0.0.1; no `_BIND` key since D19) |
| `ZBXAI_APP_SUBNET` | 172.30.61.0/24 |
| `LLAMA_CTX_SIZE`, `LLAMA_THREADS` | 32768, 6 (threads: benchmark decides, 6 or 8; the agent's prompts are about 1500 tokens, so lower the context before the full stack runs if RAM is short) |
| `ZBXAI_USED_RANGES` | 10.168.48.0/22, 172.17.0.0/16, 172.25.0.0/24 (add resolver and proxy ranges once known) |
| `ZBXAI_RECEIVER_URL` | `http://zbxai_agent:8000/v1/events` |
| `ZBXAI_SSH_TARGET` | `<user>@<testbed>`: when set, `scripts/ship-test.sh` and `scripts/lock.sh` run docker over ssh; unset means local docker. Set only on the workstation |

## 10. Order and teardown
- **Up** (each step idempotent, one command, no manual step; plan contract R7): `check_env` with live subnets (in a container), networks, `secrets-init` (one-shot),
  `postgres`, `migrate` (one-shot, compose profile `setup`: the roles, the database `zbxai_agent` and the migrations; built 2026-11-27 as `python -m zbxai.migrate`, in Python and not the plan's shell init script, so it also works on an existing data volume; not yet run on the testbed), `zabbix_server`, `zabbix_web`, `provision` (one-shot: the Zabbix admin account, which is no longer `Admin` but the renamed `unified` of [D16](../decisions/d16-zabbix-web-and-grafana-on-lan-with-shared-login.md), template, roles, users, the two tokens),
  `grafana`, then `llama`, `agent` (compose profile `agent`; not started by a plain `up -d`), then reporters. Services wait on healthchecks. **Down:** reverse order. `teardown.sh` removes only
  names starting `zbxai`; `--volumes` adds the named volumes and `--models` the model volume. The one-shots are transient containers named `zbxai_secrets_init`, `zbxai_migrate`, `zbxai_provision`.
- The seeded-fault and load containers are transient and removed after each run.

## 11. Checks that confirm this topology
Cold rebuild from nothing and a second `up` with no change (Task 1.5 step 6, Task 4.1 step 6); secrets volume readable only by its service (Task 1.1 step 5); egress blocked on `app` and `model` (Task 2.5 step 5); published ports on dual-attached containers and from the workstation
(Task 1.4 step 6); webhook to the receiver (Task 2.8 step 6); the SELECT-only role (Task 1.2, Task 2.9 step 5); disk budget
(Task 1.4 step 8).
