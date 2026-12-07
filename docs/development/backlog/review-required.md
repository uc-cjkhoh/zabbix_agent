---
title: Backlog - what is left of the 2026-11-27 review's required items
description: One item remains open (grafana-datasource-check); the other ten are fixed and checked, listed below with how
components: []
---

# Backlog — required items of the full review (2026-11-27)

Source: the full review of the architecture and the codebase. What it rated not needed or not must was cut or dropped in [D19](../../decisions/d19-scope-cut-after-full-review.md). The required items were fixed in the repo on 2026-11-27 (calls made are in D19). Nothing here is deployed on the testbed yet, and each open item below needs the owner's go before it touches the testbed or the real Zabbix.

## Open

| ID | Item | Check |
|---|---|---|
| `grafana-datasource-check` | Start Grafana by name (stopped since 2026-11-24; the owner's go) and check the provisioned datasource `zbxai-analyses`. *Unverified end to end:* Grafana documents `$ENV_VAR` expansion in provisioning files but not `$__file{}`, so the expansion and the read-only login from Grafana have never run. Seen on 2026-11-27 without starting Grafana: the pinned image's entrypoint is `/run.sh` (user 472, `/bin/sh` present), and the wrapper's shell line exports the variable to the process it execs. | The datasource health check passes; `SELECT` from `v_ai_analyses` works; `INSERT` and `CREATE TABLE` fail; reading a Zabbix table fails (plan Task 2.9 step 5) |

## Fixed on 2026-11-27 and checked

| Was | Fix | How it was checked |
|---|---|---|
| `bound-expiry-query` | `expire_older_than` is one set-based statement (oldest first, `SKIP LOCKED`, batch 100); the worker runs it at most every 60 s | Isolated PostgreSQL tests incl. a large backlog and two lanes |
| `bound-zabbix-subselects` | Sub-lists capped at 50 and flagged (`truncated`); `trigger.get` and `host.get` are sent `limitSelects` 51; `event.get` is not, because Zabbix 8.0.0 refuses it (found by the live test; its tags are cut locally) | Unit tests of the request params and the flag; the live test against a throwaway Zabbix 8.0.0 |
| `report-related-truncation` | The prompt data carries `related_problems_truncated` | Unit test |
| `queue-cap-grouped` | At most 50 grouped members per parent; overflow is dropped and counted in `dropped_total` | Unit tests (the in-memory store mirrors the rule) and isolated PostgreSQL tests |
| `apply-schema` | `python -m zbxai.migrate` applies `NNN_*.sql` once each, as the owner; compose service `migrate` (profile `setup`) | 19 isolated tests; a password-authenticated run with the real runtime image as uid 70 on a read-only root, twice (the second applied nothing) |
| `database-roles` | Roles `zbxai_agent_rw` and `zbxai_grafana_ro`, database `zbxai_agent`; `CONNECT` on the Zabbix database revoked from `PUBLIC`; SCRAM verifiers, never a plaintext password | The same two checks, with real SCRAM logins: the read-only role is denied writes and the Zabbix database, the agent role cannot reach the Zabbix database, a wrong password is refused |
| `grafana-view-guard` | The view guards `evidence` with `jsonb_typeof` | Ten bad shapes (string, number, object, null, missing, ...) read through the view without error |
| `agent-service-in-compose` | One `agent` service (profile `agent`): `python -m zbxai.agent` runs the receiver and the worker thread; `GET /healthz` is the healthcheck | `docker compose config` and a dry run on the testbed (a plain `up -d` creates neither new service); `tests/e2e/test_agent_process.py` runs the real process: event to stored analysis, SIGTERM exits 0. Not deployed (see `deploy-agent-on-testbed`) |
| `runtime-image-contents` | The runtime image installs `requirements.lock` (runtime only) and holds `src/` and `migrations/` only | Built on the testbed: 17 packages (16 runtime plus pip), no pytest, ruff or `tools/`, 215 MB (was 303 MB), all agent modules import with no network |
| `doc-code-contradictions` | The design plan says the 3B file runs and the 8B is the gated target, and that Grafana is 3000 inside its container and 13000 published. The 8192 context size came from the deleted proposal: every remaining document says 32768 | Read back; D9, D8 and D11 are owner decisions and were not rewritten |
| `webhook-payload` (code half) | Digit strings accepted for `severity` and `clock`; a valid `RESOLVED` event answers `200 ignored` and is never stored | Unit and isolated tests |
| `deploy-agent-on-testbed` (2026-12-07) | Deployed in order on the testbed with the owner's go: files, runtime image rebuilt from the current `src/`, `secrets-init.sh`, `migrate`, the agent's Zabbix wiring (P1 to P9) and token, then `up -d --no-deps agent` | Observed: `/healthz` 200 from inside (`llama_ok`, `zabbix_ok`), existing services unchanged at every step (snapshots), and a problem raised on the real Zabbix reached a row in `v_ai_analyses` (see [testbed](../../operations/testbed.md#agent-deployed-2026-12-07)). `/healthz` from the `app` network by another container was not tried |
| `webhook-real-payload` (2026-12-07) | Media type `ZBXAI webhook` (`tools/zbx_provision/media/zbxai_webhook.js`), the action and the user `zbxai_webhook`, built, proven on a throwaway Zabbix 8.0.0 against a fake receiver, then applied to the real one | The real Zabbix server posted 3 events to the real receiver, all `202`; the payload passed `validate_event`. Unverified: that `{EVENT.TIMESTAMP}` expands on 8.0.0 (the script falls back to the current time if it does not) |
