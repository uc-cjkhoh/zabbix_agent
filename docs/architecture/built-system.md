---
title: Built system
description: Text diagrams of what is built and what runs today, with a status tag on every component
components: []
---

# Built system

**State as of 2026-12-07**, observed on the testbed after the agent was deployed (the first sentence of the 2026-11-27 text, "built" in two meanings, still applies to the parts marked [REPO]). "Built" has two meanings here, so every component carries a tag: what *runs on the testbed* was observed on the host, and what is *in the repo* was only tested in isolation (352 unit tests and 64 isolated integration, e2e and live-Zabbix tests pass as of 2026-12-07, which adds the D20 simulator's 32 unit tests and its live test). Nothing tagged `[REPO]` has run on the testbed. The full network, port and budget tables are in the [topology](topology.md), the evidence behind each claim is in [topology-facts](topology-facts.md), and the interactive picture is the [viewer](../topology/index.html). When a component is deployed or removed, change its tag here in the same change ([rule 15](../development/coding-standards.md)).

## Containers and networks

```
LEGEND  [RUN]  running on the testbed (observed 2026-12-07)    [STOP] exists, stopped
        [REPO] built + tested in isolation, not deployed        [ -- ] not built

 people (LAN) ── http :13000                  people (LAN) ── http :18080
        │                                           │
┌─ zbxai_front  172.30.60.0/24 (not internal) ──────┼─────────────────────────────────
│  [RUN]  zbxai_grafana :3000                 [RUN] zbxai_zabbix_web :8080
│         published 0.0.0.0:13000                   published 0.0.0.0:18080
│         Grafana 13.0.2, read-only                 Zabbix 8.0.0 web + JSON-RPC API
└───────────────┬───────────────────────────────────┬─────────────────────────────────
                │ (also on app)                     │ (also on app)
┌─ zbxai_app  (internal, no egress) ────────────────┴─────────────────────────────────
│
│  [RUN] zbxai_zabbix_server :10051 ────────► [RUN] zbxai_postgres :5432  PostgreSQL 16
│        Zabbix 8.0.0                                ├─ database `zabbix`   (Zabbix's data)
│           │                                        └─ database `zbxai_agent`   [RUN]
│           │ webhook media type [RUN]                    roles: zbxai_agent_rw (owner)
│           ▼                                                    zbxai_grafana_ro (SELECT)
│  [RUN]  zbxai_agent :8000  (profile `agent`)                         ▲
│         receiver + worker thread in one container                    │ creates roles,
│                                                                      │ database, schema
│  [DONE] zbxai_migrate  (profile `setup`, one-shot, ran 2026-12-07) ──┘
│
└───────────────┬─────────────────────────────────────────────────────────────────────
                │ (agent is also on model)
┌─ zbxai_model  (internal) ───────────────────────────────────────────────────────────
│  [RUN] zbxai_llama :8080   llama.cpp llama-server, CPU only, UI published 0.0.0.0:18082 (also on front)
│        Llama 3.2 3B Q4_K_M · ctx 32768 · 1 slot · no tools
└─────────────────────────────────────────────────────────────────────────────────────
Volumes: zbxai_models (the 3B file) · zbxai_pgdata · zbxai_grafana · zbxai_secrets · zbxai_provision
```

## One problem, end to end

Observed live on 2026-12-07: the webhook, the receiver, the queue, the context reads, the model call and the stored row all ran for three simulated problems (D20). Grafana has run since the same day and reads the stored rows through its read-only datasource, and, since 2026-12-10, the dashboard `AI analyses` (a provisioned table, newest first) shows them.

```
Zabbix server raises a problem   (the simulated service of D20 is the only source so far; the provisioning template is not applied)
   │  webhook POST /v1/events, Bearer token                     [RUN] media type + action
   ▼
agent · receiver (uvicorn :8000)      401 bad token · 413 over 16 KiB · 422 invalid
   │  RESOLVED event ─► 200 ignored, never stored
   │  dedupe (trigger:host, 900 s) · group per host (60 s, max 50 per parent) · queue cap 200
   ▼  202 accepted/grouped · 200 duplicate · 503 queue full
PostgreSQL `zbxai_agent`   events queue · analyses · counters        (role zbxai_agent_rw)
   ▲  claim_next (SKIP LOCKED) · expire stale events (max 100, at most every 60 s)
   │
agent · worker thread   one lane, backoff 2 to 60 s, 5 attempts
   │  1. gather context ─► Zabbix JSON-RPC via zbxai_zabbix_web
   │        read-only token · only <object>.get · limit and time window on every call
   │        sub-lists capped at 50 and flagged · related-problem cuts reported
   │  2. one model call ─► llama /v1/chat/completions   (no tools, 300 s timeout)
   │  3. validate in code: evidence ids must exist · confidence capped if context incomplete
   ▼
analyses row ─► view v_ai_analyses ─► Grafana datasource `zbxai-analyses`
                                      (read-only role; provisioned and connected 2026-12-07; dashboard `AI analyses` since 2026-12-10)
```

## Inside the agent (`src/zbxai/`)

```
config ─► models ─► store · zabbix_client · llm · health ─► pipeline ─► worker ─┐
                                                           receiver ───────────┤
agent.py  launcher: receiver in the main thread, worker in one non-daemon thread
          dead worker ─► stop server, exit 1 · SIGTERM ─► stop, join 25 s, exit 0
migrate.py  separate one-shot: roles (SCRAM verifiers) · database · grants · migrations
```

## Secrets (volume `zbxai_secrets`)

One folder per consumer; folders 0500, files 0400.

```
pg/       db_password                                   uid 70      [RUN] exists
zabbix/   db_password                                   uid 1997    [RUN] exists
grafana/  admin_user  admin_password                    uid 472     [RUN] exist
          db_password                                               [REPO] not created on the real volume yet
migrate/  agent_password  grafana_password              uid 70      [REPO] single sources
agent/    pg_dsn  receiver_token                        uid 10001   [REPO]
          zbx_token                                                 [ -- ] comes from provisioning (a real-Zabbix write)
```

## Not built

- The webhook media type and action.
- The Zabbix template, triggers and read-only role on the real Zabbix. `tools/zbx_provision` exists but has only run on a throwaway Zabbix.
- Grafana's Zabbix data source and dashboards.
- An MCP server: gated ([D7](../decisions/d7-thin-readonly-mcp-server.md)), none runs.
- Self-monitoring, the load and fault tools, and the scale test.
- Cut by [D19](../decisions/d19-scope-cut-after-full-review.md): the llama proxy, the replay rig and the sweep.
