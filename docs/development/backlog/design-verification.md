---
title: Backlog - design verification
description: Checks that must pass before the design plan is relied on
components: []
---

# Design verification

Each item gates part of the [design plan](../../architecture/design-plan.md). Testbed items need the user's go-ahead; none
changes the host beyond this project's own containers.

- **gguf-sourcing** (high; small) - partly done: the 3.2 3B file is sourced, pinned and verified (2026-11-23, see
  [testbed](../../operations/testbed.md)). Open: the Llama 3.1 8B GGUF source, checksum and licence acceptance, downloaded at
  setup only ([D9](../../decisions/d9-model-and-runtime.md)). Needs: the owner to name the 8B source, and the go-ahead to download about 5 GB.
- **model-benchmark** (high; small) - open: `llama-bench` for 8B and 3B on the testbed with the real prompt size; the
  server's own response timings as a check. Needs: the model files.
- **llama-server-checks** (medium; small) - open: whether `--jinja` is needed, whether tool calls are reliable, whether
  `tool_choice` and `json_schema` work on `/v1`; if not, extra model-driven lookups stay off. Needs: the model running.
- **receiver-reachability** (high; trivial) - answered 2026-12-07: the Zabbix server (172.30.61.3, `zbxai_app`) posted 3 events to the receiver's private Docker address through the webhook media type, and each answered `202 Accepted` ([testbed](../../operations/testbed.md#agent-deployed-2026-12-07)).
- **internal-network-egress** (high; trivial) - partly done: `zbxai_model` (2026-11-23) and `zbxai_app` (2026-11-24) both block egress (a public address and the LAN gateway are unreachable). Open: the same check from the running worker container once it exists ([D12](../../decisions/d12-operational-data-stays-in-network.md)).
- **selinux-and-ports** (high; small) - partly done: `llama-server` reads the model from a named volume under SELinux Enforcing,
  as a non-root user with a read-only root filesystem (2026-11-23). A port published by a container on two networks (a since-removed proxy, [D19](../../decisions/d19-scope-cut-after-full-review.md)) was
reached from the workstation across the LAN with firewalld active (2026-11-23); this covers the mechanism, not Grafana's or Zabbix web's ports. Zabbix web (18080) and Grafana (13000), each on `front` and `app`, were reached from the workstation across the LAN with firewalld active, and the official Zabbix and Grafana images ran with named volumes (2026-11-24); Zabbix web has been published on host loopback only since D19. Open: firewalld's rules and the other hosts' view are still unreadable here, so this tells us the mechanism works, not that the firewall is configured as the owner expects ([testbed](../../operations/testbed.md)).
- **pg-datasource-readonly** (high; small) - answered 2026-12-07 ([testbed](../../operations/testbed.md#grafana-started-2026-12-07)): through Grafana's query API the role `zbxai_grafana_ro` reads `v_ai_analyses` (2 rows), `INSERT` is denied (`permission denied for table events`), `CREATE TABLE` is denied (`permission denied for schema public`), and `CONNECT` on the Zabbix database is denied; nothing was written. The role can also `SELECT` the base tables `events` and `analyses` (by design: SELECT on every table and view). Not tried: deleting the datasource in the UI and restarting to see it return (the API reports it `readOnly`, which is what a provisioned one shows).
- **grafana-plugin-compat** (high; small) - open: the Zabbix plugin (v6.11.0) against the chosen Zabbix version, using an API
  token on the read-only role ([D11](../../decisions/d11-grafana-monitoring-ui.md)). Needs: a running Zabbix and Grafana.
- **disk-budget** (medium; small) - open: history and trend retention sized against 40 GB shared with the model and images.
- **compose-remote-and-secrets** (high; small) - open: with Compose 5.6 and Engine 29 under SELinux Enforcing, a compose run
  against a remote daemon works with no host path; a named volume of secrets with per-service `subpath` mounts is readable by each
  official image's non-root user and not by the others ([D2](../../decisions/d2-docker-isolation.md)). Needs: the testbed and the go-ahead.
- **grafana-plugin-install-path** (medium; trivial) - open: the Zabbix app plugin installed outside the Grafana volume loads
  through `GF_PATHS_PLUGINS`, is enabled by provisioning (or needs a manual step, which would break reproducibility), and a rebuilt image
  replaces it. Needs: a running Grafana.
- **llama-bench-image** (medium; trivial) - answered: the pinned `server` image has no `llama-bench` binary (only its libraries; checked
  2026-11-23). Open: pin the `full` image (tag and digest) in `deploy/versions.env` for the benchmark. Needs: the go-ahead to pull it.
- **cold-reproduction** (high; medium) - open: from nothing but Docker, the repo and a filled `.env`, `deploy.sh up` reaches the Phase 1
  acceptance with no manual step, and a second `up` changes nothing; repeated on a second clean host. Needs: the testbed, later a second host.
- **pipeline-real-model** (high; small) - open: how often the 3B model returns valid JSON whose evidence ids all exist in the context is unknown; `pipeline.py` was tested only with fake answers. Needs: llama running and a handful of real events.
- **real-zabbix-provisioning** (high; small) - partly done 2026-12-07: the agent's part is applied to the real Zabbix by `tools/zbx_provision/wiring.py` (read-only role, user group, users `zbxai_agent`, `zbxai_grafana` and `zbxai_webhook`, tokens, webhook media type, secret macro, action) and the agent's read-only token works (its `/healthz` shows `zabbix_ok`). Not applied: the Task 1.3 template (`ZBXAI Linux resources`) and its triggers, so `function-availability` and `zabbix-api-shapes` are shown on the throwaway only. `readonly-role-test` on the real Zabbix (a write attempt with the read-only token is refused) was not run there. Needs: the owner's sign-off for the template writes (golden rule 6).
- **zabbix-api-event-tags** (low; trivial) - open: `zabbix_client.py` parsing of event tags (`event.get` `tags`) was never seen with real data: the throwaway's event had no tags. (The trend branch of the client was removed in [D19](../../decisions/d19-scope-cut-after-full-review.md).) Needs: an event with tags (a tagged trigger) on a throwaway.
- **pipeline-full-context-validity** (high; medium) - open: on 10 fake episodes filled to the pipeline's caps (20 grouped events, 20 related problems, two items with history), the production one-call pipeline produced a valid analysis in 1 of 10 runs (2026-12-07, [benchmarks](../../operations/benchmarks.md)); the stored replies cite the grouped events one by one and a single id missing from the context drops the whole hypothesis. The two real analyses so far had one grouped event each. Unverified: which ids were rejected, and the rate on the real system. Needs: a look at the raw replies (store them whole in a throwaway run), then a choice among a smaller grouped-events cap, a prompt that tells the model to cite few ids, validation that drops the bad id and keeps the hypothesis, or the 8B model; the owner decides.
- **dashboard-event-link** (low; small) - open: the dashboard `AI analyses` has no link to the Zabbix event. The plan wants one only when `ZBXAI_ZBXWEB_BASE_URL` is set, but Grafana does not expand environment variables in dashboard JSON, and the view `v_ai_analyses` has no trigger id (a Zabbix event URL needs it). Needs: an owner decision (a fixed URL in the JSON, or add `trigger_id` to the view by a migration).
- **dashboard-render-check** (low; trivial) - open: the dashboard was loaded and queried through the API on 2026-12-10 but never looked at in a browser: check the table layout, the empty-state text at zero rows, that a UI save is refused, and delete-it-in-the-UI-and-restart. Needs: a browser on the LAN.
