---
title: Backlog - what is left of the 2026-11-27 review's required items
description: Three items remain open after the required fixes of 2026-11-27; the other eight are fixed and checked, listed below with how
components: []
---

# Backlog — required items of the full review (2026-11-27)

Source: the full review of the architecture and the codebase. What it rated not needed or not must was cut or dropped in [D19](../../decisions/d19-scope-cut-after-full-review.md). The required items were fixed in the repo on 2026-11-27 (calls made are in D19). Nothing here is deployed on the testbed yet, and each open item below needs the owner's go before it touches the testbed or the real Zabbix.

## Open

| ID | Item | Check |
|---|---|---|
| `deploy-agent-on-testbed` | Run on the testbed, in this order, each with the owner's go: copy the new files to the testbed's code root (`deploy/compose.yaml`, `deploy/versions.env`, `deploy/grafana/`, `deploy/postgres/migrations/`, `src/`, the Dockerfile and both lock files; Grafana's provisioning mount has `create_host_path: false`, so Grafana fails to start without the folder); build the runtime image (`docker build --target runtime`); `scripts/secrets-init.sh` (new secret files; it passed two runs against a throwaway volume, but has not run on the real one); `docker compose --env-file .env --env-file deploy/versions.env -f deploy/compose.yaml --profile setup run --rm migrate` (creates the roles, the `zbxai_agent` database and the schema on the real PostgreSQL, and revokes `CONNECT` on the Zabbix database from `PUBLIC`); provision the agent's Zabbix user and token (Task 1.3, a write to the real Zabbix: rule 6) and put the token in `/s/agent/zbx_token`; then `--profile agent up -d agent`. | A problem raised in Zabbix reaches a row in `v_ai_analyses`; `/healthz` answers 200 from the `app` network; the existing services stay healthy |
| `grafana-datasource-check` | Start Grafana by name (stopped since 2026-11-24; the owner's go) and check the provisioned datasource `zbxai-analyses`. *Unverified end to end:* Grafana documents `$ENV_VAR` expansion in provisioning files but not `$__file{}`, so the expansion and the read-only login from Grafana have never run. Seen on 2026-11-27 without starting Grafana: the pinned image's entrypoint is `/run.sh` (user 472, `/bin/sh` present), and the wrapper's shell line exports the variable to the process it execs. | The datasource health check passes; `SELECT` from `v_ai_analyses` works; `INSERT` and `CREATE TABLE` fail; reading a Zabbix table fails (plan Task 2.9 step 5) |
| `webhook-real-payload` | The receiver now accepts digit strings for `severity` and `clock` and ignores a valid `RESOLVED` event (`200 ignored`), but the webhook media type and action do not exist yet (`deploy/zabbix/media/zbxai_webhook.js`, Task 2.8). *Unverified:* that what Zabbix really sends passes the receiver. | `mediatype.test` against the real receiver returns 202 and a row is queued (plan Task 2.8 step 6) |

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
