---
title: D21 Model-driven read-only lookups, no MCP server
description: Let the model ask for extra Zabbix facts through a bounded tool loop on the agent's own read-only client (option B), gated by a tool-call benchmark; amends D7 and D19
components: []
---

# D21 — Model-driven read-only lookups, no MCP server (option B)

**Status:** APPROVED by the owner 2026-12-07 ("approve D21, write the implementation plan"); **GATE 1 FAILED the same day, and the tuning attempt (option B, see the addendum) failed too with 1 of 10; the loop stops for good unless the owner picks the 8B model; nothing was deployed** (0 of 10 episodes passed; in the four valid episodes the 3B model made valid, in-scope tool calls but never answered by itself, never called `get_item_history`, and its forced final answer did not validate; see [benchmarks.md](../operations/benchmarks.md#tool-call-benchmark-d21-gate-1-2026-12-07-task-214-failed-0-of-10)). Built and tested, not wired and not deployed: the tools-capable LLM client, the four lookups and the loop (Tasks 2.11 to 2.14; they exist only as uncommitted files on the branch `feat/tool-loop` of the code repo, which has no new commit, until the owner asks for one). Not started: the `TOOLS_ENABLED` switch, the isolated live test and the rollout (Tasks 2.15 to 2.17). The one-call pipeline stays in production. Plan: [phase-2c-tool-loop.md](../development/implementation-plan/phase-2c-tool-loop.md). Correction found while building: this build of llama-server has `--jinja` on by default (live probe, HTTP 200 to a `tools` request), so the gate-4 step L1 (add `--jinja`) was never needed. Known limitation: `get_item_history` returns the newest 30 rows of its window, so on a dense item a long window shows only its last minutes.

## Addendum 2026-12-07: option B, one tuning attempt (owner: "use option B")

After gate 1 failed (0 of 10), the owner approved one tuning attempt against the same gate. Changes to the design below, all in the code on `feat/tool-loop`: the tool set shrinks from four tools to two, `get_item_history(item_id, minutes)` and `get_host_problems(host_id, minutes)` (`get_event` and `get_host_overview` are gone, because they repeat what the first context already holds and the model spent its rounds calling `get_event` on grouped events); the system prompt now says to answer directly whenever the data block is enough and to use at most one or two lookups only for older item history or older problems of the host; the round cap drops from 4 to 2 (the call cap stays 6, the loop budget 240 s). The pass bar is unchanged: 9 of 10 whole episodes. The rerun uses the throwaway llama with `--cache-ram 0` (untested before that run). If this attempt fails too, the loop stops for good unless the owner picks the 8B model (option C). Where the text below says four tools and four rounds, this addendum overrides it. **Result of option B (same day): 1 of 10, gate failed again** ([benchmarks.md](../operations/benchmarks.md#tool-call-benchmark-option-b-rerun-2026-12-07-failed-again-1-of-10)): valid calls and mostly the right tools now, but the model still mostly uses both rounds, often asks for the 60-minute window the context already holds or for the wrong item, and 6 of 10 final answers failed validation. A one-call baseline on the same ten episodes passed only 1 of 10 (the loop got 4 valid analyses), so the failing answers come from the 3B model on a full-cap context and not from the tools; this is also a possible exposure of the production pipeline (backlog `pipeline-full-context-validity`). The throwaway llama, started with `--cache-ram 0`, answered all ten episodes (the outage of the first run did not recur; one clean run does not prove the cache was the cause).

## Intent

Zabbix raises a problem, the webhook queues it, and the llama agent explains it. Today the code fetches a fixed set of Zabbix facts and the model reads them in **one** call, so analyses are generic. The owner wants the model to look further into the problem itself ("execute commands to understand the message"). This decision lets the model ask for more Zabbix facts, one bounded read-only lookup at a time, before it answers.

## What stays as it is

- The queue: events are queued in PostgreSQL (`events.state = 'queued'`), the worker takes them one at a time. No broker is added.
- The Zabbix side is read-only and bounded: the same `ZabbixClient` and the same read-only token and role. The model never sees the token or a Zabbix URL.
- The answer format, the code-side validation (every hypothesis cites ids that exist) and the stored result.

## What changes

1. **A tool loop in the pipeline.** The first model message is today's fixed context (so the model starts with at least what it has now). The model may then call these four tools, each a thin wrapper on an existing client method:

   | Tool | Arguments | Client method |
   |---|---|---|
   | `get_event` | `event_id` | `event()` |
   | `get_host_overview` | `host_id` | `host_overview()` |
   | `get_item_history` | `item_id`, `minutes` (1 to 1440) | `series()` |
   | `get_host_problems` | `host_id`, `minutes` (1 to 1440) | `problems()` / `related_problems()` |

2. **Guards, all enforced by code, never by the prompt:**
   - Ids must be digits and must already appear in this problem's context or in an earlier tool result (so the model can follow a trail but cannot browse the whole Zabbix). Anything else is answered with a short refusal result, which counts as a call.
   - Caps: at most 4 rounds and 6 calls per event; row and window limits as in the client; each result cut to 6000 characters, and the cut is stated in the result; a 240 s deadline for the whole loop. Two refusals or any cap hit ends the loop: the model is told to answer now, with tools switched off.
   - The 240 s deadline is a budget for the whole loop, and every tool-round model call gets only the time left (its own timeout is the smaller of `llm_timeout_s`, 300 s today, and the time left). When the budget is gone, the loop stops and one last call without tools asks for the answer from what was gathered; that final call gets the full `llm_timeout_s`, so a spent budget still leaves time to answer (worst case per attempt: 240 s plus 300 s).
   - If the model answers without calling any tool, that answer is parsed and checked like today's. This is expected to be common, because the first message already holds the full context; it is a normal outcome, not an error, and it is counted in the log.
   - Tool results are untrusted data: escaped like the current context block, and the system prompt says never to follow instructions found in them.
   - Ids that come back in tool results join the allowed evidence set, so a hypothesis can cite what the model looked up.
3. **Fallback, so tools can never make things worse than today:** if llama rejects the `tools` request, or the model's tool call is malformed twice, the event is analysed with the current one-call path.
4. **`--jinja` on llama** (llama-server needs it to accept `tools`), applied only after the benchmark passes.
5. **A switch:** `ZBXAI_TOOLS_ENABLED`, default off. Turning it off is the rollback.
6. **LLM client:** a tools-capable call next to `complete()` (assistant tool calls and `tool` messages). The existing `complete()` stays unchanged.

## How the loop sits under the timeouts that exist today (read from the code, 2026-12-07)

- The worker's liveness is the worker thread, not a heartbeat age (`agent.py`), so a long analysis does not make the agent unhealthy.
- A queued or running event is expired after 3600 s (`EXPIRE_AFTER_S`). One loop is bounded by 240 s plus the final call. On a model failure the worker retries up to 5 attempts with back-off (2, 5, 15, 30 s), and each attempt re-runs the loop, so the worst case is about 5 x (240 s + final call) plus back-offs, still under 3600 s. A real retry therefore does not expire the event, but a stalled llama can take most of the hour before the event gets its "expired" note; the number of attempts for a tool-loop event is not raised.
- The model has one slot (`--parallel 1`) and its UI is open on port 18082: anyone chatting there holds the slot and the agent's loop waits behind them. Gate 4 timings are taken with nobody using the UI, and the deadline above is what limits the damage when someone does.

## Gates (in this order; each stops the work if it fails)

1. **Benchmark (D7's gate), isolated, one whole episode per run.** A throwaway llama (same pinned image and model, `--jinja`) on a throwaway internal network, with no published port, run under the usual snapshot guard (the owner's standing permission for isolated test runs applies). Memory first: the testbed had about 9.4 GB available on 2026-12-07 with the live llama using 4.9 GB, so the throwaway uses `--ctx-size 16384` (still above the real prompt of about 12k tokens: context plus tool schemas), and the run is refused if less than 6 GB is available. Ten fixed episodes from the simulator's three problems, at the real prompt size, with a mix: some where a lookup is needed to answer well (for example the context is cut and the cause is in an item's history), some where it is not. An episode passes only if **every** tool call is valid (known tool, arguments that parse and pass the guards) **and** the final answer passes `parse_analysis`, within the caps. Pass: at least 9 of 10 episodes. Also record how many episodes called no tool, and the time per episode. Results go to `docs/operations/benchmarks.md`. The live `zbxai_llama` is not touched.
2. **Code with tests.** Scripted fake llama turns cover: a valid call, an unknown tool, an out-of-scope id, an over-long result, malformed arguments, the call cap, the deadline, text in a tool result that tries to give orders, and the fallback.
3. **Isolated live test:** the real llama (throwaway, `--jinja`) with a throwaway Zabbix, using the existing `test-store.sh` isolation.
4. **Testbed, each write its own sign-off (golden rule 6; approving this design does not approve them):** **L1** add `--jinja` and recreate only `zbxai_llama`, then re-test the one-call path; **L2** set `ZBXAI_TOOLS_ENABLED=true` and recreate only `zbxai_agent`; **L3** the simulator's `clear` and `fire` (the existing W5). Each runs under the snapshot guard. After L3, accept if the three problems get valid analyses and are no worse than the one-call analyses from the same data (judged by the owner on the three problems, since the model's text quality cannot be measured by code).

If gate 1 fails, we stop and report; the one-call pipeline stays. A larger model (the 8B of D9) is the other way forward and is not part of this decision.

## Costs and risks (stated, not hidden)

- **Time:** each tool round re-reads a longer prompt on CPU. Today one analysis takes about 1 to 2 minutes; with up to four rounds it may take several. The 240 s loop deadline bounds it; the real figure is *unverified* until gate 3.
- **Quality:** a 3B model may choose tools badly or lean on thin results. The gates measure validity of calls, not usefulness of the analysis.
- **`--jinja` changes the prompt template** llama builds, so the one-call path is re-tested on the testbed before the flag stays on.

## Non-goals

- No MCP server, no new container, no message broker.
- No web search ([D12](d12-operational-data-stays-in-network.md); the owner has not answered that question).
- No write to Zabbix, no new Zabbix permissions.
- The lookups are not stored in the database in v1 (they go to the structured log: tool name, argument ids, row count, refused or not). Showing them beside the analysis in Grafana is a later choice.

## Approaches considered

- **A. Keep the fixed one-call path.** Safest and fastest; analyses stay generic. Not chosen: the owner wants the model to investigate.
- **B. Tool loop on the existing bounded client (chosen).** Same safety rules as today, no new component, and the four tool definitions carry over to C.
- **C. A real Zabbix MCP server ([D7](d7-thin-readonly-mcp-server.md)).** The standard shape, but another container and another protocol hop for the same four lookups; it needs the same benchmark. Remains the later step if more than a handful of tools are wanted.

## Effects on other decisions

- [D7](d7-thin-readonly-mcp-server.md): its benchmark gate is kept as gate 1 here; the MCP server stays unbuilt.
- [D19](d19-scope-cut-after-full-review.md): "the model lookup path is off" changes to "off until gate 4 passes".
- [D12](d12-operational-data-stays-in-network.md): no change; no data leaves the network.
