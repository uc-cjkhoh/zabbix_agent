---
title: Benchmarks and probes
description: Measured results for the llama runtime: the live tools probe (Task 2.11), the tool-call benchmark (Task 2.14, D7/D21 gate 1) and the tool-loop timings (Tasks 2.16 and 2.17)
components: []
---

# Benchmarks and probes

Observed values only; anything not run is marked *unverified*. Plan: [phase-2c-tool-loop.md](../development/implementation-plan/phase-2c-tool-loop.md).

## Live tools probe (2026-12-07, Task 2.11 step 1)

One `/v1/chat/completions` request with a `tools` field and `max_tokens: 1`, sent to the live `zbxai_llama` from a throwaway curl container on `zbxai_model` (every other container unchanged afterwards).

- Result: **HTTP 200**, `finish_reason: length`, one token of text (`{"`), `prompt_tokens: 171`. The live llama, which runs without a `--jinja` flag, accepted the `tools` field.
- Reason: the pinned build (`system_fingerprint` `b12648-44d50873b`) reports in `llama-server --help`: `--jinja, --no-jinja  whether to use jinja template engine for chat (default: enabled)`. So `--jinja` is already on; adding the flag is not needed, and sign-off L1 of D21 gate 4 is dropped.
- *Unverified:* whether this 3B model actually returns well-formed `tool_calls` (one token cannot show it). Task 2.14 measures that.

## Tool-call benchmark, D21 gate 1 (2026-12-07, Task 2.14): FAILED, 0 of 10

Run: `scripts/bench-toolcall.sh` (throwaway llama, same pinned image and Llama 3.2 3B Q4_K_M, `--jinja` default, `--ctx-size 16384`, `--parallel 1`, internal network `zbxai_bench`, fake Zabbix inside the benchmark process; every other container unchanged before, during and after; nothing left behind). Ten fixed episodes from the simulator's three problems, five that need an older-history lookup and five that do not; first prompt about 11,600 to 12,600 characters. Gate: 9 of 10 whole episodes (every tool call valid, the final answer an `Analysis`, the loop ended by an answer within the caps).

| Episodes | Result |
|---|---|
| 1 to 4 (latency problems; valid runs) | All four **failed on the round cap** (4 rounds, 4 calls). Every call was valid and in scope (0 refused, 0 malformed), but the model never answered on its own: it called `get_event` on the problem's own event id and then on the grouped event ids 300, 301 and 302 (an id walk through the grouped events) instead of `get_item_history`. 190 to 246 s each. |
| 5 to 10 (log problems) | `LlmUnavailable` after 0 to 132 s. Not valid measurements (see the diagnostic below). |

Gate result: **not met**, and not reachable (4 valid failures leave at most 6 of 10). Per the plan, the work stops here: Tasks 2.15 (switch and wiring), 2.16 and 2.17 are not started and nothing on the testbed was changed.

### Diagnostic rerun (same day, same script, after recording the result kind and the error text)

The verdict above is unchanged. What the rerun added:

- **The model wanders and then fails anyway.** In episodes 1 to 4 the forced final answer (after the round cap, tools off) was a `NoAnalysis` with the reason "no hypothesis with valid evidence" in all four, so no grounded answer came out even when forced. The calls were the same each time: `get_event` on the problem's own event id, then on the grouped event ids 300, 301 and 302 (0 refused, 0 malformed); `get_item_history` was never called. 188 to 193 s each.
- **Episodes 5 to 10 were not HTTP 500s.** The recorded messages are `llama-server unreachable (RemoteProtocolError)` for episode 5, `unreachable (ConnectError)` for four episodes and `timed out` (132 s) for one. So the idea that llama answers 500 to an unparseable tool output is ruled out for these runs.
- **The throwaway llama went away after episode 4.** Its log ends right after episode 4's last response (a 4240-token prompt, 324 tokens generated at about 7 tokens per second, prompt processing about 70 tokens per second). *Unverified* cause, a candidate only: this llama build keeps a prompt cache in RAM (`--cache-ram`, default 8192 MiB, idle slots are saved into it) while the throwaway was capped at 6 GB, so a kill by the memory cap fits; no kill was observed. `scripts/bench-toolcall.sh` now starts the throwaway with `--cache-ram 0` (untested: the next run must show it).
- **Note for the live llama:** `zbxai_llama` has no memory limit and the same default cache; it uses 5.0 GiB now on a 15.4 GiB host. Not a problem today; it is the same mechanism if the cache grows.
- **What it means:** the 3B model produces well-formed, in-scope tool calls (D7's format risk did not show), but picks the wrong tool, never stops by itself, and its forced answer does not validate. A different next step (below, in the summary to the owner) is needed before this is worth building further.

## Tool-call benchmark, option B rerun (2026-12-07): FAILED again, 1 of 10

Same script and gate as above, after the D21 addendum: two tools (`get_item_history`, `get_host_problems`), round cap 2, a prompt that says to answer directly unless older history is needed, and the throwaway llama started with `--cache-ram 0`. Every other container was unchanged before, during and after, and nothing was left behind. Unit suite 423 tests green before the run.

What changed compared with the first run:

- **All ten episodes ran.** No `LlmUnavailable` this time (165 to 231 s per episode). The first run lost episodes 5 to 10 with the 8 GiB default prompt cache under a 6 GB cap; with `--cache-ram 0` the outage did not recur in this run. That fits the cache explanation but one clean run is not proof: no kill message was ever seen.
- **The calls are valid and mostly on the right tools.** 0 refused and 0 malformed in all ten episodes. The model called `get_item_history` in 7 episodes and `get_host_problems` in all 10; it no longer walks `get_event` through the grouped events.
- **It still mostly does not stop by itself.** 8 of 10 episodes (1, 2, 3, 4, 6, 7, 9 and 10) ended on the round cap, because the model used both rounds; episodes 5 and 8 ended on an answer after one lookup. All five episodes where no lookup was needed (2, 4, 6, 8 and 10) still made lookups (2, 2, 2, 1 and 2 calls), and four of them ended on the cap.
- **The lookups did not help.** The needs-a-lookup episodes are 1, 3, 5, 7 and 9, and the cause sits 3 to 4 hours back. In 1 and 3 the model asked for the right item (501) with `minutes=60`, the window the first context already holds. In 9 the cause is on item 502 (the log item) and it asked for item 501 with `minutes=60`, so wrong item and wrong window. In 7 it asked for item 501 with `minutes=1440` while the cause was on 502, so the wrong item. In 5 it made no history call (and passed). Episode 10 is a no-lookup episode that also asked for 1440 minutes of item 501.
- **The final answers are the weak point of these runs.** This run does not show whether the loop causes that: the production one-call pipeline had not been measured on these ten contexts when this section was first written (see the baseline run below). Four episodes ended with a valid `Analysis` (1, 2, 3 and 5), and only episode 5 counts as a pass because it ended on an answer; episodes 1 to 3 were valid analyses but ended on the cap, which the gate does not accept. Six ended with `NoAnalysis`: five with "no hypothesis with valid evidence" (episode 8 returned an empty `hypotheses` list) and one with "answer is not the expected JSON object" (episode 6: a long evidence list that looks cut off at the token limit, *unverified*). The raw reply is now stored per episode (600 characters, in the run output).

Gate result: 1 of 10 (4 of 10 if a valid analysis after the cap were accepted), far from 9. By the D21 addendum the loop stops here: it is not wired, not deployed and stays off. The one-call pipeline stays in production. The remaining way forward from D21 is option C (the 8B model), which needs its own decision.

## One-call baseline on the same ten episodes (2026-12-07, diagnostic)

Same script with `--one-call`: the production pipeline (`run_pipeline`, one model call, no tools) on the same ten full-cap contexts, throwaway llama with `--cache-ram 0`, every other container unchanged, nothing left behind. This is a diagnostic; the gate verdict above is unchanged. Fake data, one run per mode, so the numbers are indicative.

| Mode | Valid `Analysis` | `NoAnalysis` | Time per episode |
|---|---|---|---|
| One call (production path) | 1 of 10 (episode 1) | 9: eight "no hypothesis with valid evidence", one "answer is not the expected JSON object" | 62 to 80 s, plus one of 406 s (episode 6, two long answers) |
| Tool loop, option B | 4 of 10 (episodes 1, 2, 3, 5) | 6 | 165 to 231 s |

What it shows:

- **The tools are not what makes the answers fail.** The one-call path fails validation more often than the loop on these contexts. The 3B model's answer is what breaks, on a context filled to the pipeline's caps (20 grouped events, 20 related problems, two items with history).
- **The visible pattern, partly unverified:** the replies cite `event:300`, `event:301`, `event:302` and on, listing the grouped events one by one as evidence. A hypothesis is dropped whole if any one cited id is not in the context, so one wrong id loses it. Which ids were wrong was not inspected (the stored reply is cut at 600 characters), so the cause of the 8 rejections is *unverified*. Episode 6 shows the other failure: a long answer that was cut off or malformed, twice, at about 7 tokens per second with `MAX_TOKENS` 1200.
- **Exposure in production, not caused by this work:** the two live analyses (events 23 and 24) passed on small contexts (one grouped event). A burst that groups many events, which is the flapping case, may produce `NoAnalysis` most of the time. This was measured only on fake episodes with 20 grouped events, not on the real system. It is in the backlog as `pipeline-full-context-validity`.
