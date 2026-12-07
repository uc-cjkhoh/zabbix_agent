---
title: D19 Scope cut after the full review
description: Owner decision to remove everything the full review of 2026-11-27 rated "not needed" or "not must", keeping the architecture clean and direct
components: []
---

# D19 — Scope cut after the full review

**Status:** owner decision (2026-11-27): after a full review of the architecture and codebase, "remove all `not must` and `not needed` components for good". Answers given in the session: remove only the interim MCP server and keep D7 as a gated future decision; tear down the replay objects on the real Zabbix first, then delete the code; checkpoint-commit both repos before the cut.

**Decision:** the product is Zabbix, one agent service (receiver and worker, one bounded Zabbix client, one model call), llama.cpp on an internal network, the analysis store in the existing PostgreSQL, and a read-only Grafana. Nothing else is built or kept.

**Withdrawn (code, config and decision text removed; git history keeps them):**
- [D15] the authenticated llama proxy on `0.0.0.0:18081` (service `edge`, `deploy/edge/`, `edge-init.sh`, `check-edge.sh`, volume `zbxai_edge_conf`). Llama is reachable only on the internal `model` network.
- [D17] the official `zabbix-mcp-server` (service `mcp`, `zbxai_mcp`, `MCP_TAG`, `MCP_DIGEST`) and the unused `mcp` Python dependency.
- [D18] the log replay rig: `tools/log_replay/`, `tools/zbx_replay_provision/`, `scripts/replay.sh`, `tools/bench/llm_probe.py`, their tests, the design and plan documents, and the llm probe plan.
- The statistical sweep and the daily risk digest (implementation plan Tasks 3.1 and 3.2). They contradict [D6](d6-detection-split.md): detection stays inside Zabbix.
- `docs/development/llm-agent-proposal.md`: it repeated and contradicted the design plan.
- Dead code: the `model_lookups` branch and the `enable_model_lookups` setting, `Context.similar`, the trend branch of `series()` (it takes no `kind` now), the no-host branch of `problems()`, and the unused `value_min` and `value_max` fields.

**Amended:**
- Later, [D20](d20-simulated-service-for-zabbix.md) (2026-12-07) adds one piece of test tooling at the owner's request (a simulated service that raises problems on Zabbix). It is not one of the withdrawn components and adds nothing to the product.
- [D16](d16-zabbix-web-and-grafana-on-lan-with-shared-login.md): Zabbix web is published on host loopback only (`127.0.0.1`, reach it through an ssh tunnel); Grafana stays on the LAN with the shared development login; the llama web UI login is gone with the proxy.
- [D7](d7-thin-readonly-mcp-server.md): stays as a decision, now gated: model tool calls are unproven and off, nothing runs an MCP server, and Task 2.4 is built only if the 9 of 10 benchmark in the implementation plan passes.
- The agent runs as one service. The receiver and the worker stay separate modules in `src/zbxai/`; compose gets one `agent` service when Phase 2b builds it. The container name `zbxai_agent` and the receiver URL `http://zbxai_agent:8000/v1/events` in the topology are a proposal for Phase 2b, not a decision (the port is the receiver's own `PORT = 8000` in `receiver.py`; the test fixtures still use `zbxai_receiver` as sample data).
- The KB check is no longer a definition-of-done requirement (the hook was never wired; Q6 closed).

**Dropped from scope ("not must"):** not planned, not tracked. Each can come back only as a new decision.
- Queue index changes, an `mcp` healthcheck (gone with `mcp`), per-service resource limits, the grafana `depends_on` change, `:?` guards on subnets, `read_only` on more services, TLS and rate limits on a proxy that no longer exists.
- Schema hygiene: row constraints, a retention policy, an `events.clock` index.
- Stuck-event requeue, a connection pool, split connect and read timeouts for the llama client, the worker heartbeat path, error-text redaction in the provisioning client.
- Secrets or DSN in argv in `test-store.sh` and `ship-test.sh`, the `eval` in a script (gone with `replay.sh`), pinning `pip-tools` in `lock.sh`.
- Extra unit and entry-point tests, merging the copied shell helpers, one shared module for the three secret readers.
- Verifying that the internal `app` network does not block Zabbix polling.

**Required items of the review, fixed in the repo on 2026-11-27 at the owner's request** (what was checked, and the three items still open, are in the [backlog](../development/backlog/review-required.md)). The calls made while fixing them, which the owner can overrule:
- **A valid `RESOLVED` event answers `200 {"status": "ignored"}` and is never stored.** This changes the receiver contract of Task 2.8. Analysing a recovery as a new problem is wrong inside or outside the dedupe window, so the old behaviour (dropped as a duplicate only while the window lasts) was fixed in the other direction. `severity` and `clock` accept an int or a string of ASCII digits.
- **`migrate` is Python (`python -m zbxai.migrate`), not the plan's shell init script, custom PostgreSQL image and `tools/migrate.py`.** It works on an existing data volume and is tested in the throwaway PostgreSQL. The database design is the plan's own (database `zbxai_agent`, roles `zbxai_agent_rw` and `zbxai_grafana_ro`).
- **Limits:** expiry is one bounded batch of 100 at most every 60 s (up to 10 batches per check while a backlog drains); grouped events are capped at 50 per parent, overflow dropped and counted; sub-lists are capped at 50 and flagged to the model. Zabbix 8.0.0 refuses `limitSelects` on `event.get` (found live), so event tags are cut locally.
- **Two compose profiles:** `setup` (the `migrate` one-shot) and `agent` (the agent service), so a plain `up -d` creates neither and the existing services are not recreated. A plain `up -d` still starts the stopped Grafana, as it did before; start Grafana by name.
- **The agent is one container:** `python -m zbxai.agent` (receiver in the main thread, worker in one thread). Liveness is the worker thread, not a heartbeat age (one analysis can take 25 minutes or more); the healthcheck is `GET /healthz`.
- **Grafana's datasource password comes from an environment variable set by an entrypoint wrapper**, because Grafana documents `$ENV_VAR` expansion in provisioning files but not `$__file{}`. Unverified end to end (Grafana is stopped).
- **Two lock files:** `requirements.lock` (runtime) and `requirements-dev.lock` (runtime plus pytest and ruff), with `lock.sh` keeping the existing pins and checking that they agree. The runtime image no longer copies `tools/` or installs the dev packages.
- **Doc contradictions:** the design plan now states the observed state (the 3B file runs; the 8B is the gated target; Grafana 3000 inside, 13000 published). D8, D9 and D11 are owner decisions and were not rewritten.

**Live state after the cut (2026-11-27):**
- Done on the real Zabbix: the replay objects were removed with `provision teardown` under the owner's sign-off (token, user, user group, role, trigger, two items, host, host group; nothing kept).
- Done on the testbed (the owner's go, 2026-11-27, observed): the containers `zbxai_replay` (it was running, idle, with `0.0.0.0:18090` published, not stopped as the KB had it), `zbxai_edge` and `zbxai_mcp`, the volumes `zbxai_edge_conf` and `zbxai_replay_data`, the three images they used, the folder `/unified/user/cj/data/replay_out`, the secrets `llama-api-key` and `replay/`, the testbed copies of the edge files and scripts, and the three old `.env` keys were removed, all by exact name. The testbed's `zbxai-stack.sh` no longer starts `edge` and `mcp`. The new compose files were copied over (the old ones matched the pre-cut commit), `docker compose config -q` passed on the testbed, and `up -d --no-deps zabbix-web` recreated only that container: it is on `127.0.0.1:18080` now, healthy, and `18080`, `18081` and `18090` refuse connections from the LAN. llama, postgres and the Zabbix server were not restarted, and Grafana is still stopped. Details in the [testbed doc](../operations/testbed.md).
- Done afterwards (the owner's go, 2026-11-27): `requirements.lock` was regenerated with `scripts/lock.sh`. It has 22 packages now, down from 37: the 15 removed are `mcp` and what only it needed, none was added, and `httpx` moved from 0.28.1 to 0.29.0 because the lock is resolved fresh each time. The unit tests and the isolated integration, e2e and live-Zabbix tests pass on it.
