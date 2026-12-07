---
title: D12 Operational data stays in the network
description: Owner decision that no operational data leaves the network and nothing depends on outbound access at run time
components: []
---

# D12 — Operational data stays in the network

**Status:** owner decision.

**Addendum 2026-12-07 (owner):** the owner asked for the llama web UI on `0.0.0.0:18082`. Docker cannot publish a port from an internal network, so `zbxai_llama` is now on `zbxai_front` as well as `zbxai_model` (compose: `networks: [model, front]`, `ports: ${ZBXAI_LLAMA_BIND}:${ZBXAI_LLAMA_PORT}:8080`). Observed: the UI answers 200 at `http://<testbed>:18082/` from the workstation, a chat completion works through that port, the agent still reaches llama by name on `model`, and only `zbxai_llama` was recreated (every other container unchanged). **Consequence for this decision:** the network no longer stops the llama container from reaching outside: from inside it, `https://1.1.1.1` answered (curl exit 0) and the LAN gateway timed out. The `zbxai_model` network itself is still `internal: true` (so `scripts/check-llama.sh`, which tests that network, still means what it says), and `llama-server` has no setting here that makes it call out; the guarantee "nothing depends on outbound access" now rests on that and on the run-time settings, not on network isolation for llama. Not verified: that llama makes no outbound request over a long run.

**Decision:** No alert, metric, log line or analysis text is sent to any service outside the network, and
nothing depends on outbound access at run time. Downloads (container images, model files, the Grafana
plugin) happen at setup only.

**Consequences:**
- No cloud service receives data: no cloud chat, no Grafana Cloud. Notification is Grafana only ([D8](d8-grafana-only-notification.md)).
- The model runtime sits on an internal-only Docker network, with the model file loaded into a named volume
  at setup ([D9](d9-model-and-runtime.md)).
- What the analysis shows is a readability choice, not a data-leak one; text is still escaped.

**Unverified (verification backlog):** an internal-only Docker network really blocks egress under firewalld;
setup downloads work from the testbed (only DNS was checked); Zabbix webhooks may post to the receiver's private
Docker address (the docs show no restriction, which is not proof).
