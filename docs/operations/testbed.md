---
title: Testbed
description: Observed state of the testbed host (read-only survey) and the rules for touching it
components: []
---

# Testbed

Host 10.168.50.40, a rehearsal box ([D13](../decisions/d13-rehearsal-testbed-and-sizing-reference.md)): the real target and the host running the 50+ modules are separate and not reachable from here. Observed by a read-only survey as the unprivileged `unified` account. Items marked
*unverified* were not checked, or could not be checked without root.

## Start and stop script
`/unified/user/cj/ai_agent/zabbix_agent/scripts/zbxai-stack.sh start|stop|status` (created 2026-11-26 at the owner's request, one file, **on the testbed host only**, in the code root's `scripts/` folder; it is in neither git repo and there is no copy on the workstation, so it is not overwritten by `ship-test.sh` or `deploy.sh`, which only add and overwrite the files they ship). It runs there with local Docker and reads `ZBXAI_PREFIX` from the code root's `.env`. `start` and `stop` act on every `zbxai_*` container in dependency order (postgres, zabbix_server, zabbix_web, grafana, llama, edge, mcp, then receiver, worker and others; stop is the reverse), wait for each healthcheck, skip containers already in the wanted state, and refuse while a test run is in progress. `--dry-run` prints the plan only, `--except grafana` leaves named containers alone, `status` is read-only. It never touches the transient test containers or another project's containers, and creates, removes and reconfigures nothing. **Grafana is included in `start`** (stopped 2026-11-24 to 2026-12-07 by the owner's choice, running since 2026-12-07): `stop` now stops it too; use `--except grafana` to leave it alone. Tested on the testbed with `status` and `--dry-run` only; a real start or stop has not been run (the stack was left as it was). It still lists `edge` and `mcp` in its order: it is outside the repo and was not changed by [D19](../decisions/d19-scope-cut-after-full-review.md) (2026-11-27).

## Observed
| Item | Value |
|---|---|
| Hostname, OS | `chcluster`, AlmaLinux 9.8, kernel 5.14 el9 |
| Machine | VMware VM; Intel Xeon Gold 6148, 8 vCPU, AVX2 and AVX512F present |
| Memory | 15 GiB RAM, 0.8 GiB swap; about 14 GiB available when idle |
| GPU | None (VMware SVGA only; no `nvidia-smi`): model inference is CPU-only |
| Disk | One 49 GB `/` (xfs), 40 GB free; `/boot` 1 GB. No separate Docker or data volume |
| Docker | Engine 29.9.2, Compose v5.6.0, service active; account is in the `docker` group |
| Access | SSH password login works; account is in `wheel`, but `sudo` needs a password (not available to us) |
| Security | SELinux Enforcing; firewalld active (rules not readable without root, *unverified*) |
| Time | Chrony active, clock synchronised, zone America/New_York |
| Zabbix | Not installed on the host (no package, no unit); only as containers. Restarted 2026-11-26 except Grafana (see below) |
| Listening | 2026-11-27 after the cleanup (observed with `ss`): SSH 22 and `127.0.0.1:18080` (Zabbix web, host loopback only); 18081 and 18090 no longer listen; 13000 does not listen (Grafana stopped). From the workstation the LAN ports 18080, 18081 and 18090 refuse connections. Before the cleanup (2026-11-27, about 06:55 UTC) 18081 (llama proxy), 18080 (Zabbix web on `0.0.0.0`) and 18090 (replay monitor page) were published. Before the 2026-11-26 restart only 22 and 18081 listened |
| DNS to registries | `registry-1.docker.io`, `ghcr.io`, `huggingface.co` resolve; actual download not tested |

## Networks in use (avoid these)
| Network | Subnet | Owner |
|---|---|---|
| LAN, `ens33` | 10.168.48.0/22 (host 10.168.50.40, gateway 10.168.50.254) | host |
| `docker0` (default bridge) | 172.17.0.0/16 | Docker |
| `clickhouse-testing-env` (bridge `br-470f01c69c37`) | 172.25.0.0/24 | another project |
| Project block, reserved | 172.30.60.0/21 | this project ([topology](../architecture/topology.md)) |
| `zbxai_model` (created 2026-11-23) | 172.30.62.0/24, internal | this project (llama) |
| `zbxai_front` (created 2026-11-23) | 172.30.60.0/24 | this project (the edge proxy, withdrawn by D19, and Zabbix web attached on 2026-11-26; Grafana belongs here and runs since 2026-12-07) |
| `zbxai_app` (created 2026-11-24, internal) | 172.30.61.0/24 | this project (PostgreSQL, Zabbix server, Zabbix web and the MCP server, withdrawn by D19, attached on 2026-11-26; Grafana belongs here and runs since 2026-12-07) |

No route to `172.30.x` existed on the host before this (`ip route`, 2026-11-23). `zbxai_setup` is still not created. `zbxai_test` (172.30.63.0/24, internal) and the container `zbxai_pgtest` exist only while `scripts/test-store.sh` runs (first run 2026-11-26, at the owner's request): the script creates both, runs the store integration tests and removes both, and refuses to run if either name already exists; after the run none remained (checked). **Standing permission (owner, 2026-11-26):** the agent may run tests on the testbed on its own judgement, provided (1) they run in an isolated environment, (2) all test data is deleted afterwards and (3) every other container and service stays healthy during and after. `scripts/test-store.sh` enforces this: it snapshots every other container on the host, of any project (state, health, restarts, start time) plus one read-only HTTP probe of the published Zabbix web port (it answered 200 before, during and after; the llama edge probe went with the proxy, D19), refuses to start if a running one is unhealthy or less than 3 GB of memory is available, compares the snapshot every 3 s and at the end, caps the test containers (2 CPUs and 1 GB for the test run, 1 CPU and 512 MB for `pgtest`), and compares the host's containers, networks and volumes before and after; any difference exits 1. What "healthy" means here: containers with a healthcheck stayed healthy; `zbxai_mcp` (removed 2026-11-27) had none, so the guard showed only that it stayed running with no restart, not that it served. Plain `ship-test.sh` unit runs have no such guard: they rely on isolation (`--network none`, 2 CPUs, 1 GB). The throwaway database and the test container are removed after each run, the test image `zbxai_test:<lock hash>` is kept as tooling, and the two anonymous volumes on the host belong to `zbxai_zabbix_server` (created 2026-11-23), not to the tests. `ZBXAI_TEST_ZABBIX=1 scripts/test-store.sh` also starts a throwaway Zabbix server and web (pinned production images, 1 GB and 512 MB, 1 CPU each; `pgtest` then gets 1.5 GB) on the same isolated network and removes them with `-v`; a failed run prints the throwaway server's log tail. This covers only runs inside that isolation (fake Zabbix and llama servers); calls to the real `zbxai_llama` or the real Zabbix API are not covered and still need the owner's word. On 2026-11-24 the clickhouse containers `ch1` to `ch4` no longer showed in `docker ps -a`; the network `clickhouse-testing-env` is still there. Not ours either way.

## Created by this project (llama slice, 2026-11-23)
Built ahead of the plan's order at the owner's request: only the model runtime, none of Zabbix, PostgreSQL or Grafana.
| Item | State |
|---|---|
| Code root on the testbed | `/unified/user/cj/ai_agent/zabbix_agent/` (the files of the workstation's `codebase/` folder, copied before the 2026-11-26 folder reorganisation and left at that path; no shared filesystem between the two hosts) |
| Volume `zbxai_models` | Holds `Llama-3.2-3B-Instruct-Q4_K_M.gguf` (2,019,377,696 bytes), SHA-256 checked against the publisher's value (bartowski repository at commit `5ab33fa94d1d`) |
| Container `zbxai_llama` | `llama-server` (digest pinned in `deploy/versions.env`), `--parallel 1`, `--ctx-size 32768` (raised from 4096 on 2026-11-23; the model's trained limit is 131072), `--threads 6`; healthy; non-root, read-only root filesystem, no capabilities; internal network only, no published port |
| Container `zbxai_edge` (withdrawn by [D19](../decisions/d19-scope-cut-after-full-review.md); **removed 2026-11-27**, see [Cleanup done](#cleanup-done-d19-2026-11-27)) | Was an unprivileged nginx: published `0.0.0.0:18081`, needed the API key on everything except `/health`; on `zbxai_front` and `zbxai_model`; non-root, read-only root, no capabilities. It was running (healthy) when it was removed; no longer defined in `compose.yaml` |
| Volume `zbxai_edge_conf` (withdrawn by D19; **removed 2026-11-27**) | Held the rendered nginx config (it held the key; mode 0400, owned by the nginx user). The key file `deploy/secrets/llama-api-key` was removed too |
| Pulled images | `ghcr.io/ggml-org/llama.cpp:server` (no `llama-bench` binary inside); `nginxinc/nginx-unprivileged:stable-alpine` (nginx 1.30.6, for the withdrawn proxy; **removed 2026-11-27**) |
| Pulls and downloads | Image pulls from `ghcr.io` and `docker.io` and a model download from `huggingface.co` all worked |

Observed: one 46-token prompt answered in about 2.9 s of server time (0.72 s for the prompt, about 64 tokens/s; 2.22 s to generate 33 tokens, about 14 tokens/s).
The container held about 1.8 GiB of RAM afterwards (at `--ctx-size 4096`).
At `--ctx-size 32768` (2026-11-23): 4.9 GiB when idle, and 6.3 GiB after one 12,523-token prompt; a completely full 32k context was not run, so its peak is *unverified*
(expect more than 6.3 GiB). That 12.5k prompt took 283 s (44 tokens/s in) and generation fell to 2.9 tokens/s at that depth (14 on a short prompt). Hardening was read back with `docker inspect` and `docker exec`: user `nobody`, read-only root, all
capabilities dropped, no published ports, SELinux `Enforcing`. This is one short request, not the benchmark; the 120 s gate in Task 2.5 step 6 is still open.
`llama-server` itself has no API key and allows all origins. Since 2026-12-07 its UI is published on the LAN (see [llama UI on 18082](#llama-ui-on-18082-2026-12-07)).
Remote access through the proxy (verified 2026-11-23 and 2026-11-24 from the workstation, same LAN) is withdrawn by [D19](../decisions/d19-scope-cut-after-full-review.md): llama is reachable only on the internal network, and `scripts/check-edge.sh` is gone. The licence acceptance for the 3.2 3B file is the owner's, given in chat on 2026-11-23.

## Created by this project (Zabbix and Grafana slice, 2026-11-24)
Built ahead of the plan's order at the owner's request ([D16](../decisions/d16-zabbix-web-and-grafana-on-lan-with-shared-login.md)): no receiver, worker, MCP server or Grafana plugin yet.

**Update 2026-11-26 (later, at the owner's request): the Zabbix core is running again.** `zbxai_postgres`, `zbxai_zabbix_server` and `zbxai_zabbix_web` were started by name and reported healthy; `zbxai_grafana` is still stopped. The images pinned by digest were found locally, nothing was re-pulled for them, and no container was recreated. Zabbix web was published on `0.0.0.0:18080` again (not re-reached from the workstation then). On 2026-11-27 its container was recreated from the new compose file and now publishes `127.0.0.1:18080->8080` only (D19; see [Cleanup done](#cleanup-done-d19-2026-11-27)). The Zabbix API answered `apiinfo.version` = `8.0.0` from inside `zbxai_app`. A `zbxai_mcp` container was added the same day; D19 withdrew it (see the section after the table below).

**Earlier state (checked read-only 2026-11-26, before that restart): paused, stopped but not removed.** The owner said the containers and images were deleted; the testbed showed otherwise, and the owner confirmed the slice is *paused*, not dropped.
- `zbxai_postgres`, `zbxai_zabbix_server`, `zbxai_zabbix_web` and `zbxai_grafana` still exist, all `Exited` since 2026-11-24 04:34 UTC (exit code 0, the server 137; no out-of-memory kill; restart policy `unless-stopped`, which Docker does not apply to a container that was stopped by hand). *Unverified:* who or what stopped them, and that 137 was a kill after the stop grace period.
- Images still on disk: `postgres:16-alpine`, `grafana/grafana-oss:13.0.2`, and the Zabbix server and web images, which now carry no tag (`<none>`). *Unverified:* how the tags were lost (the owner's removal attempt is a guess, not seen).
- Volumes `zbxai_pgdata`, `zbxai_grafana` and `zbxai_secrets` are intact (the Zabbix database, Grafana state, secrets). The network `zbxai_app` exists with no members. Ports 13000 and 18080 are not listening.
- Running: only `zbxai_llama` (healthy) and `zbxai_edge` (healthy, 18081). Both slice definitions were still in `compose.yaml` on both hosts then; the edge definition is gone from the repo since D19 (2026-11-27).
- The "All healthy" and the access results in the table below are the 2026-11-24 observations, kept as history; they are not the present state. Starting the slice again needs the owner's go ([rules](#rules)). *Unverified:* whether compose finds the untagged Zabbix images or pulls them again.

| Item | State (2026-11-24 unless dated) |
|---|---|
| Containers | `zbxai_postgres` (PostgreSQL 16, user 70, `zbxai_app` only, no published port), `zbxai_zabbix_server` 8.0.0 (`zbxai_app` only), `zbxai_zabbix_web` (`0.0.0.0:18080`, `front` and `app`), `zbxai_grafana` 13.0.2 (`0.0.0.0:13000`, `front` and `app`). All healthy; non-root, all capabilities dropped, `no-new-privileges`. Root filesystems are writable (read-only not tried). Images pinned by tag and digest in `deploy/versions.env` |
| Volumes | `zbxai_pgdata`, `zbxai_grafana`, `zbxai_secrets` (random database password, and the web login as Grafana's `*__FILE` files; written by `scripts/secrets-init.sh`, each sub-directory owned by its image's user, mode 0400) |
| Login | `unified` with the shared development password on Grafana and Zabbix web (the default `Admin` account was renamed; `Admin`/`zabbix` is rejected); it also opened the llama web UI until the proxy was withdrawn (D19). The old `admin`/`admin` on Grafana is rejected. Zabbix's password policy was relaxed (minimum length 1, easy-to-guess check off) to allow it. The values are only in `deploy/secrets/web-credential` and [credentials.local.md](credentials.local.md) |
| Observed | Zabbix server started and created its schema; PostgreSQL password read from a file by the 8.0 image (`POSTGRES_PASSWORD_FILE` works, checked by it starting); `zbxai_app` has no egress (a public address and the LAN gateway both unreachable); a second `up -d` recreated nothing; reached from the workstation across the LAN: Zabbix web 200 on 18080, its API logs in, Grafana `/api/health` ok with the login accepted on 13000. Grafana's startup plugin fetching is switched off in compose (its log showed a preinstall attempt before that, 2026-11-24) and its logs now show no install or download; the running Zabbix server reports 8.0.0. Idle memory: PostgreSQL 156 MiB, Zabbix server 53 MiB, web 54 MiB, Grafana 167 MiB |
| Not done | Grafana's Zabbix plugin (it would download at start; to be baked into an image, Task 1.4), the read-only role and tokens, the PostgreSQL SELECT-only role, the webhook. The built-in host `Zabbix server` shows its agent item errors because no agent runs |

## Withdrawn by D19: Zabbix MCP server (interim, added 2026-11-26)
Added at the owner's request on 2026-11-26; [D19](../decisions/d19-scope-cut-after-full-review.md) (2026-11-27) withdrew it and removed it from `compose.yaml` and `versions.env`. It was never used: the agent that would call it does not exist.
| Item | State |
|---|---|
| Container `zbxai_mcp` | Was running when it was removed on 2026-11-27 (`docker rm -f -v`). On `zbxai_app` only (internal, no egress), no published port, user 1997 (non-root), all capabilities dropped, `no-new-privileges`, listened on 8443 at `/mcp`, no healthcheck |
| Image | `zabbix/zabbix-mcp-server:alpine-8.0-latest`, pinned by digest when it was added (the pin is gone from `deploy/versions.env`); removed from the host on 2026-11-27 (only `zbxai_mcp` used it) |
| What was seen | Its log showed 4 tools exposed and 18 denied by configuration; a call from `zbxai_app` with no token returned 401; 4.95 MiB idle |
| On the real Zabbix | This record shows no MCP role, user or token was ever created: the read-only role, user and token were "not done" (a Zabbix write needing its own sign-off, rule 6), so no authenticated call was ever made. Not re-checked on the real Zabbix after 2026-11-26 (*unverified*) |

## Created by this project (Python test and runtime images, 2026-11-26)
Needed to run Task 2.0's tests in a container ([plan](../development/implementation-plan/phase-1-platform.md), Task 1.1 subset). From the workstation: `./scripts/ship-test.sh` (code travels as a tar on stdin; nothing is written to the testbed filesystem).
| Item | State |
|---|---|
| Images | `python:3.12-slim` (pinned `sha256:191083cd…1b4b`, Python 3.12.16); `zbxai_test:d0a1cd4c941c` (270 MB, built 2026-11-27 for the two-lock split; the tag is the first 12 hex of `requirements-dev.lock`'s SHA-256, so it rebuilds when that lock changes; the two older `zbxai_test` images of earlier locks, `a58b472e1ac9` and `3f1fc1c51283`, were unused and were removed by exact tag on 2026-11-27 at the owner's request, and the current image still ran its tests afterwards); `zbxai_runtime:dev` (**rebuilt on the testbed 2026-11-27 from the runtime target, 215 MB, was 303 MB**: user 10001, no `CMD`, holds only `/app/src` and `/app/migrations`, 17 packages = the 16 runtime pins plus pip, no pytest, ruff, mcp or `tools/`). Disk: `df` free space went from 38G to 37G this session (used stays about 12G); `docker system df` shows 3.79 GB of images in total |
| Test containers | `--rm`, `--network none`, read-only root, all capabilities dropped, `no-new-privileges`, code on a tmpfs. None left behind |
| Lock generation | `scripts/lock.sh`: a throwaway container on a temporary `zbxai_setup` network (172.30.64.0/24, not internal) downloads from PyPI; the network is removed afterwards. Regenerated 2026-11-27 at the owner's go (the setup network and the container were gone afterwards, checked): 22 hashed packages, down from 37. The 15 removed were `mcp` and the packages only it needed; none was added; `httpx` moved from 0.28.1 to 0.29.0 because the lock is resolved fresh each time. Unit tests (186) and the isolated integration, e2e and live-Zabbix tests (35) passed on the new lock. **Two locks since later the same day:** `scripts/lock.sh` now writes `requirements.lock` (16 runtime pins, installed by the runtime image) and `requirements-dev.lock` (22 pins, installed by the test image on top). It seeds from the existing lock so pins do not drift (the new dev lock equalled the previous lock, no version changed), compiles the runtime lock against the dev lock as a constraint, and refuses to write if a runtime pin differs from its dev pin; `tests/unit/test_lock_files.py` checks the same. It ran on the testbed again with the same setup network and container, both gone afterwards (checked). Image builds also download packages; which network a build uses was not checked (*unverified*) |
| Verified | 2026-12-07: 352 unit tests (306, plus 32 for the D20 simulator, plus 14 for the wiring) and 64 isolated integration, e2e and live-Zabbix tests (62, plus the live tests of the simulator and of the wiring) pass. 2026-11-27: 306 unit tests pass and `ruff check` is clean; 62 isolated integration, e2e and live-Zabbix tests pass through `scripts/test-store.sh` (throwaway PostgreSQL and Zabbix 8.0.0, deleted afterwards, every other container unchanged). The rebuilt runtime image, started with `--network none`, imports the agent, migrate, receiver and worker modules. *Unverified:* the image builds from a cold cache on a second host; running the tests twice at once |

## Withdrawn by D19: log replay rig (built 2026-11-26)
The rig replayed a real module log to the real Zabbix and a local file. [D19](../decisions/d19-scope-cut-after-full-review.md) (2026-11-27) removed its code, scripts, tests and design documents from both repos.
| Item | State |
|---|---|
| Objects on the real Zabbix (W1 to W5) | Created 2026-11-27 with the owner's go, **removed 2026-11-27** with `provision teardown --signoff W1,W2,W3,W4,W5` under the owner's sign-off for that call. The tool reported removed: token and user `zbxai_replay`, user group and role `ZBXAI replay push`, the trigger `TC_COMP_U_ERROR`, the items `ss7mapesms.log` and `ss7mapesms.errors`, the host `ss7mapesms-SGB51-replay` and the host group `ZBXAI replay`; kept nothing. Nothing else on the real Zabbix was touched by it. Not read back through the API afterwards (*unverified*) |
| Image `zbxai_replay:dev` | Removed 2026-11-27 (the teardown had run through it; only `zbxai_replay` used it) |
| Volume `zbxai_replay_data` | Removed 2026-11-27 (it held the extract of the source log: 134,842 records) |
| Folder `/unified/user/cj/data/replay_out/` | Removed 2026-11-27: 18 run files, 258 MB (two verification runs from 2026-11-26 and the full-speed run `20261127T025922Z`); the rig itself never deleted them |
| Token file `deploy/secrets/replay/zbxai_replay` | Removed 2026-11-27 with its folder; the token it held had already been removed from the Zabbix |
| Container `zbxai_replay` | **Was running at the cleanup**, although this record had it stopped and removed (that record was wrong, or it was started since): started 2026-11-27 06:09 UTC, restart policy `no`, published `0.0.0.0:18090`, only the idle monitor-page process, no run active, no new run file since 2026-11-26 22:04. Removed 2026-11-27 |
| Source logs `/unified/user/cj/data/log_files` | Only ever read (streamed into a container), never mounted, never changed |

Result kept as history: the full-speed replay through the real Zabbix on 2026-11-27 (run `20261127T025922Z`) sent 134,842 messages in 279.1 s with 0 failures and a lag p95 of 8 ms, and raised one problem. An earlier full-speed attempt stalled because a minute-long `count()` trigger on the busy all-lines item saturated the single history syncer that handles that item (`History cache is full`); the fix was to put the trigger on an error-only item and leave the busy item without a trigger. Keep that in mind for any future load on the real Zabbix.

## Simulated service (D20), 2026-12-07
Made at the owner's request with writes W1 to W5 signed off ([D20](../decisions/d20-simulated-service-for-zabbix.md)). Nothing runs permanently: the pushes come from a one-shot container that removes itself.

| Item | State |
|---|---|
| Objects on the real Zabbix (W1 to W4) | Created 2026-12-07 by `scripts/zbx-sim.sh apply`: host group `ZBXAI simulated`, host `payments-sim` (no agent, no interface), items `sim.log` and `sim.latency_ms` (trapper, allowed `172.30.61.0/24`), three triggers. A second `apply` changed nothing (observed) |
| Pushed values (W5) | `fire` on 2026-12-07: 5 of 5 values accepted; `status` then showed 3 open problems (severity 2, 3 and 4, names in D20). Later the same day the deploy test ran `clear` (all 3 resolved, 0 open) and `fire` again, so the 3 problems are open now and were analysed by the agent |
| One-shot container | `zbxai_zbx_sim_run_<pid>` from the kept image `zbxai_test:<lock hash>` on `zbxai_app`, `--rm`, 256 MB, read-only root, no published port; each call snapshotted every other container before and after and found no change (observed, 4 calls) |
| Login used | The shared development login (D16) from `deploy/secrets/web-credential` on the testbed, only by `apply`, `status` and `teardown`, inside the container's tmpfs; not printed |
| How to see it | Zabbix web at `http://<testbed>:18080` (since 2026-12-07; before that an ssh tunnel), Monitoring > Problems; the old problem `Linux: Zabbix agent is not available` (since 2026-11-24) is still open beside them |
| Remove | `scripts/zbx-sim.sh teardown --signoff W1,W2,W3,W4`: deletes only `payments-sim` and `ZBXAI simulated` (verified on a throwaway Zabbix, not yet on the real one). **Order:** with the agent wiring present, Zabbix refuses to delete `ZBXAI simulated` because the action names it (observed on a throwaway 8.0.0: the host is removed, the group kept, exit 1 with a message); run `scripts/zbx-wiring.sh teardown` first, or accept that the group stays |

## Cleanup done (D19), 2026-11-27
Done at the owner's request on 2026-11-27, about 06:55 to 07:05 UTC testbed time, after a read-only survey and a check that each target was used only by the thing being removed. Everything was removed by exact name; nothing was matched by a pattern across the host.

**State found first (observed):** `zbxai_replay` was **running** (started 2026-11-27 06:09 UTC, restart policy `no`, published `0.0.0.0:18090`, only the idle monitor-page process, no run active, no new run file since 2026-11-26 22:04), although this KB had it stopped and removed; `zbxai_edge` and `zbxai_mcp` were running; `zbxai_llama`, `zbxai_postgres`, `zbxai_zabbix_server` and `zbxai_zabbix_web` had started at 05:42 UTC; `zbxai_grafana` had been exited since 2026-11-24.

**Removed:**
- Containers `zbxai_replay`, `zbxai_edge` and `zbxai_mcp` (`docker rm -f -v`).
- Volumes `zbxai_edge_conf` and `zbxai_replay_data`.
- Images `zbxai_replay:dev`, `nginxinc/nginx-unprivileged:stable-alpine` and `zabbix/zabbix-mcp-server:alpine-8.0-latest`, each used only by its removed container.
- The folder `/unified/user/cj/data/replay_out` (18 run files, 258 MB); `/unified/user/cj/data/log_files` was not touched.
- The secrets `deploy/secrets/llama-api-key` and `deploy/secrets/replay/`; `deploy/secrets/web-credential` was kept.
- The testbed's copies of `deploy/edge/`, `scripts/edge-init.sh` and `scripts/check-edge.sh`.
- The `.env` keys `ZBXAI_EDGE_BIND`, `ZBXAI_EDGE_PORT` and `ZBXAI_ZBXWEB_BIND` (values not read; a temporary backup of `.env` was deleted again).

**Changed:**
- `scripts/zbxai-stack.sh` (testbed only, in neither git repo): `edge` and `mcp` were taken out of its start order and its comment; `receiver`, `worker` and `disk_reporter` stay. A backup of the old file exists only in the working session's scratchpad.
- `deploy/compose.yaml`, `deploy/versions.env` and `deploy/.env.example` were replaced by the codebase files of commit `ebc71e3` (verified identical). The testbed's old `compose.yaml` had been identical to the pre-cut commit `b3d3392`; its `versions.env` only lacked the `PYTHON_*` pins.
- `docker compose config -q` is valid on the testbed with the real `.env` (this settles the earlier note that the edited compose file was not validated).
- `docker compose up -d --no-deps zabbix-web` recreated only `zbxai_zabbix_web`, now `127.0.0.1:18080->8080` and healthy. `zbxai_llama`, `zbxai_postgres` and `zbxai_zabbix_server` kept their start times and restart counts (0); `zbxai_grafana` is still exited.

**Verified afterwards (observed):**
- Containers: `zbxai_grafana` (exited), `zbxai_llama`, `zbxai_postgres`, `zbxai_zabbix_server` and `zbxai_zabbix_web` (all healthy).
- Volumes: `zbxai_grafana`, `zbxai_models`, `zbxai_pgdata` and `zbxai_secrets`.
- Images `zbxai_runtime:dev` and `zbxai_test:3f1fc1c51283` were kept as tooling at the time of the cleanup. Later the same day the runtime image was rebuilt and a newer `zbxai_test` image replaced the old test images, which were then removed (see the images row above).
- `ss` shows only 22 and `127.0.0.1:18080` listening; `GET http://127.0.0.1:18080/` on the testbed answers 200; from the workstation the LAN ports 18080, 18081 and 18090 refuse connections.
- The `ch1` to `ch4` containers do not show in `docker ps -a` (as already noted 2026-11-24); the network `clickhouse-testing-env` is still there. None of it was touched.

**Superseded 2026-12-07 (see [Web UIs on 0.0.0.0](#web-uis-on-0000-2026-12-07)).** At that time Zabbix web needed an ssh tunnel: `ssh -L 18080:127.0.0.1:18080 <testbed>`, then `http://127.0.0.1:18080` on the workstation.

**Nothing from the cleanup is open.** `requirements.lock` was regenerated afterwards, at the owner's go (see the lock row above). The testbed code root holds only `deploy/`, `scripts/`, `.env`, `.dockerignore` and `.gitignore` (no `src/`, `tools/` or `tests/`; it never held them).

## Agent deployed (2026-12-07)
Done at the owner's request ("deploy the agent on the testbed", with the real-Zabbix writes P1 to P9 signed off), on the branch `feat/webhook-agent-deploy` of both repos. Every mutating step ran with a before and after snapshot of all other containers (state, health, restarts, start time): none changed. Rollback files: `backup/20261207/` in the testbed code root (the previous `compose.yaml` and `secrets-init.sh`) and the image tag `zbxai_runtime:pre-20261207`.

| Step | Result (observed 2026-12-07) |
|---|---|
| S1 files | `deploy/compose.yaml`, `scripts/secrets-init.sh` and `deploy/grafana/provisioning/datasources/zbxai.yaml` copied; the four deploy files' SHA-256 equal the repo's. The Compose hashes of postgres, llama, zabbix-server and zabbix-web under the new file equal the running containers' (nothing recreated); only Grafana's differs, so a plain `up` is still never run |
| S2 image | `zbxai_runtime:dev` rebuilt from the current `src/` (215 MB, id 6958134042ce; the old image kept as `pre-20261207`); imports with no network |
| S3 secrets | `secrets-init.sh` added `agent/pg_dsn`, `agent/receiver_token`, `migrate/agent_password`, `migrate/grafana_password` and `grafana/db_password`; owners and modes as the contract says; the hashes of the existing `pg`, `zabbix` and `grafana/admin_*` files were identical before and after |
| S4 database | `migrate` ran twice: run 1 ensured the roles `zbxai_agent_rw` and `zbxai_grafana_ro`, created the database `zbxai_agent` and applied `001_init.sql`; run 2 applied nothing. `PUBLIC` no longer has `CONNECT` on `zabbix` (the owner `zabbix` was the only user connected beforehand); Zabbix web answered 200 and the server log showed no database errors afterwards |
| S5 Zabbix | `scripts/zbx-wiring.sh apply` created 12 objects and a second run changed nothing: host group `ZBXAI modules`; role `ZBXAI read-only API` (type User, `*.get` only); user group `ZBXAI read-only` (read on `ZBXAI modules` and `ZBXAI simulated`); users `zbxai_agent`, `zbxai_grafana`, `zbxai_webhook`; two API tokens; media type `ZBXAI webhook` (enabled); secret macro `{$ZBXAI_RECEIVER_TOKEN}`; action `ZBXAI analyse problems` (severity Warning or higher in the two groups, to `zbxai_webhook`). Not created: the provisioning template, any link to a host, any password change |
| Token | The two token files are in the new volume `zbxai_provision` (0600, owner 10001); `scripts/install-zbx-token.sh` copied the agent's into `zbxai_secrets/agent/zbx_token` (10001:10001, 0400). The Grafana token stays in `zbxai_provision` until Grafana is started. Never printed |
| S6 agent | Container `zbxai_agent` (compose profile `agent`, started with `up -d --no-deps agent`) is healthy on `app` and `model`, no published port; `/healthz` from inside: `status ok`, `llama_ok` and `zabbix_ok` true |
| S7 end to end | `zbx-sim.sh clear`, then `fire`: the Zabbix server (172.30.61.3) posted 3 events to the agent (3 x `202 Accepted`); events 23 and 24 were analysed by `zbxai_llama` and stored (rows in `v_ai_analyses`), event 25 (the High one, same host) was grouped under 24 as designed; queue empty, nothing dropped |

**Quality note (observed):** the 3B model's answers are generic and over-confident (for example `confidence high` with the hypothesis "The payments simulator is not functioning correctly" for the latency problem). The plumbing is proven; the usefulness of the analysis is not (`pipeline-real-model` stays open).

**Still not done (as of the deploy):** Grafana was stopped. It was started later the same day, see [Grafana started](#grafana-started-2026-12-07). Remove the wiring with `scripts/zbx-wiring.sh teardown --signoff P1,...,P9` (verified on a throwaway; not run on the real Zabbix).

## Grafana started (2026-12-07)
Started at the owner's request ("start Grafana and check the datasource"), by name with `docker compose ... up -d --no-deps grafana` (the stopped container was recreated from the new definition; the volume `zbxai_grafana` was kept). The snapshot of every other container was identical before and after.

| Check | Result (observed) |
|---|---|
| Container | `zbxai_grafana` 13.0.2 healthy 50 s after the start, `0.0.0.0:13000->3000`, on `front` and `app`; `GET /api/health` `database ok`; from the workstation across the LAN `:13000/api/health` and `/login` answered 200 |
| Provisioning | The log shows `inserting datasource from configuration name=zbxai-analyses`; no provisioning error. `/api/datasources` lists one datasource: `grafana-postgresql-datasource`, `readOnly true`, user `zbxai_grafana_ro`, url `zbxai_postgres:5432`. It shows `isDefault true` although the file says false (Grafana makes the only datasource the default) |
| Password path (was *unverified*) | The datasource health check answered `Database Connection OK` with a password that is in no file or environment entry of the compose file, so the entrypoint wrapper and the `$ENV_VAR` expansion in the provisioning file work on Grafana 13.0.2 |
| Read through Grafana | `select current_user, current_database()` returned `zbxai_grafana_ro`; `select ... from v_ai_analyses` returned the 2 stored analyses |
| Writes refused | `INSERT INTO events ...` failed with `permission denied for table events`; `CREATE TABLE` failed with `permission denied for schema public`; the owner's view afterwards: 3 events, 2 analyses, no probe table |
| Other databases | `zbxai_grafana_ro` connecting to the `zabbix` database was refused (`User does not have CONNECT privilege`) |
| Wider than the view | The role can also `SELECT` the base tables `events` (3 rows) and `analyses` (2): the migration grants SELECT on every table and view, as designed |
| Rule 16 | `GET /api/v1/provisioning/alert-rules` returned `[]` and `/contact-points` returned `[]`: no alert rules or contact points exist (read-only check) |
| Login used | The shared development login (D16), passed to curl on stdin from the testbed file, never on a command line or in output |

**Exposure to decide:** Grafana listens on `0.0.0.0:13000` (D16) with the shared login, which is also the Zabbix web admin login; its password equals its user name (seen in the secrets hash comparison on 2026-12-07). Anyone on the LAN can sign in as Grafana admin, read the analyses and create alert rules. Options, neither done: stop Grafana (`docker stop zbxai_grafana`), or rotate the shared login (Grafana applies the secret file only when it first creates its database, so it needs `grafana cli admin reset-admin-password` in the container, and the same login is used by Zabbix web, `zbx-sim.sh` and `zbx-wiring.sh`).

**Not done (as of 2026-12-07; the dashboard was added on 2026-12-10, see [Dashboard deployed](#dashboard-deployed-2026-12-10)):** no dashboard existed, so the analyses could only be read in Explore (or `v_ai_analyses` through psql); the Zabbix plugin and datasource (D11's problems view) are not installed, so the Grafana Zabbix token in `zbxai_provision` is still unused; deleting the datasource in the UI and restarting to see it return was not tried. Stop it again with `docker stop zbxai_grafana` (the owner's call).

## Web UIs on 0.0.0.0 (2026-12-07)

Owner's request: every web UI reachable from a remote machine on `0.0.0.0`. Observed result:

| UI | Published | Check |
|---|---|---|
| Grafana | `0.0.0.0:13000->3000` (unchanged) | `http://<testbed>:13000/` answers 200 from the workstation |
| Zabbix web | `0.0.0.0:18080->8080` (was `127.0.0.1:18080`) | `http://<testbed>:18080/` answers 200 from the workstation; the agent still reaches it by name inside `zbxai_app` (200) |
| llama.cpp UI | `0.0.0.0:18082->8080` (added later the same day, see [llama UI on 18082](#llama-ui-on-18082-2026-12-07)) | `http://<testbed>:18082/` answers 200 from the workstation |

What changed: `deploy/compose.yaml` (the `zabbix-web` port is now `${ZBXAI_ZBXWEB_BIND}:${ZBXAI_ZBXWEB_PORT}:8080`), `deploy/.env.example` (the new key), the testbed's copy of the compose file and the testbed `.env` (`ZBXAI_ZBXWEB_BIND=0.0.0.0`, backup kept as `.env.bak-zbxweb`). `docker compose ... up -d --no-deps zabbix-web` recreated only `zbxai_zabbix_web` (healthy after 21 s); a before and after snapshot of every other container (state, health, restarts, start time) showed no change. Zabbix web was briefly down during the recreate; the Zabbix data is in PostgreSQL and was not touched. See [D16](../decisions/d16-zabbix-web-and-grafana-on-lan-with-shared-login.md) (addendum).

## llama UI on 18082 (2026-12-07)

Owner's request. Port 18082 was free on the host and in Docker. Changed: `deploy/compose.yaml` (`zbxai_llama` on `model` and `front`; port `${ZBXAI_LLAMA_BIND}:${ZBXAI_LLAMA_PORT}:8080`), `deploy/.env.example` and the testbed `.env` (`ZBXAI_LLAMA_BIND=0.0.0.0`, `ZBXAI_LLAMA_PORT=18082`, backup `.env.bak-llama`), and a comment in `scripts/check-llama.sh`. `up -d --no-deps llama` recreated only `zbxai_llama` (healthy); a before and after snapshot of every other container showed no change.

Observed: `http://<testbed>:18082/` answers 200 `text/html` and `/health` answers `{"status":"ok"}` from the workstation; a chat completion through port 18082 answered; the agent still gets 200 from `http://zbxai_llama:8080/health`; `docker inspect` lists the networks `zbxai_front` and `zbxai_model`; 352 unit tests pass. **Egress (observed):** from inside `zbxai_llama`, `https://1.1.1.1` answered (curl exit 0) and `http://10.168.50.254` timed out (exit 28). That is a change to [D12](../decisions/d12-operational-data-stays-in-network.md) (addendum there). The ports now published on the testbed: 13000 (Grafana), 18080 (Zabbix web), 18082 (llama).

## Time zone: Malaysia (2026-12-07)

Owner's request: every component's date and time matches Malaysia (Asia/Kuala_Lumpur, UTC+8). Observed before: the workstation was `+08`, the testbed host `America/New_York` (-05, not ours, left alone), and all six containers `UTC`; all showed the same instant. After: `deploy/compose.yaml` takes one key `ZBXAI_TZ` (default `Asia/Kuala_Lumpur`) for `TZ` in all six services, `PHP_TZ` (Zabbix web), `timezone` and `log_timezone` (PostgreSQL) and `GF_DATE_FORMATS_DEFAULT_TIMEZONE` (Grafana). Each service was recreated with `up -d --no-deps`, postgres first, waiting for health between steps (no event was queued at the time).

Observed after: `date` in all six containers prints `+08` and the same minute as the workstation; `show timezone` and `show log_timezone` in PostgreSQL print `Asia/Kuala_Lumpur`; the Zabbix server log lines carry local `13:34` stamps; Zabbix web has `PHP_TZ=Asia/Kuala_Lumpur`; Grafana's default timezone variable is set; all six containers healthy; the stored events (23 done, 24 done, 25 grouped) are intact and unchanged (`timestamptz`: event 23 reads `10:53:00+08` and `02:53:00` in UTC); the three open `payments-sim` problems are still open; Grafana (13000) and Zabbix web (18080) answer 200 from the workstation. *Unverified:* the Zabbix web page itself was not opened in a browser (users have timezone `default`, which follows `PHP_TZ`), and the Grafana date display was not looked at in a panel (no dashboard existed then). The Task 2.9 plan said panel times are shown in UTC; it was built to follow the server zone instead (see [Dashboard deployed](#dashboard-deployed-2026-12-10)).

## Dashboard deployed (2026-12-10)
Built and deployed at the owner's request ("check the stack, then build the dashboard if it is not built"), with the owner's explicit yes to recreate Grafana. Task 2.9, branch `feat/grafana-dashboard` (from the deployed commit `f89009d`, not from `feat/tool-loop`; committed as `75f1898` and merged into `main` on 2026-12-10 by fast-forward, which also brought in the five earlier agent-deployment commits of `feat/webhook-agent-deploy`; no remote, nothing pushed).

| Item | Result |
|---|---|
| Before | All six containers (`zbxai_postgres`, `zbxai_zabbix_server`, `zbxai_zabbix_web`, `zbxai_grafana`, `zbxai_llama`, `zbxai_agent`) running and healthy (`zbxai-stack.sh status`, read-only); no dashboard file existed |
| Files copied | `deploy/compose.yaml` (the old one kept as `deploy/compose.yaml.bak-dashboard` on the testbed; before overwriting, its SHA-256 equalled the repo's deployed commit), `deploy/grafana/dashboards/analyses.json`, `deploy/grafana/provisioning/dashboards/zbxai.yaml`; SHA-256 of all three equal the workstation's; `docker compose config --quiet` passed |
| Recreate | `docker compose --env-file .env --env-file deploy/versions.env -f deploy/compose.yaml up -d --no-deps grafana`: only `zbxai_grafana` was recreated (healthy after about 15 s, volume kept). The snapshot of every container (state, health, start time, restarts) before and after differed only in Grafana's container id, uptime and start time |
| Loaded | `GET /api/dashboards/uid/zbxai-analyses` answers; `meta.provisioned` is true; title, `refresh` 30s and `timezone` "" as in the file; `:13000/api/health` 200 from the workstation; no provisioning error lines in the Grafana log since the recreate (checked about 1 minute after it) |
| Data | `POST /api/ds/query` with the panel's `rawSql` taken byte for byte from the deployed `analyses.json` (including `$__timeFilter(created_at)`, `from: now-7d`) answered 200 with 8 fields (`Raised`, `Host`, `Severity`, `Problem`, `Most likely cause`, `Evidence`, `Confidence`, `Event ID`) and 4 rows, event ids 31, 30, 24, 23 (newest first), all `payments-sim`. A `CREATE TABLE` sent through the same datasource was refused (HTTP 400, the error body was not captured) and `to_regclass('public.zz_probe')` afterwards is null, so nothing was created; the permission-denied message for this role was recorded on 2026-12-07 |
| Deviations from the plan | **Time zone:** the panel zone is empty, so it follows the server default (Malaysia time, `GF_DATE_FORMATS_DEFAULT_TIMEZONE`); the plan's hard `utc` would have overridden the owner's 2026-12-07 choice (index item 6 is read that way). **Event link:** none; Grafana does not expand `ZBXAI_ZBXWEB_BASE_URL` inside dashboard JSON, and the view has no trigger id (backlog `dashboard-event-link`). The plan named only the JSON and one test file; the provider file and two compose mounts were also needed, and the test file `test_grafana_provisioning.py` was created (not extended) |
| Not verified | How the table renders in a browser (no screenshot was taken); that the empty-state text shows at zero rows in Grafana 13.0.2; that a UI save of the dashboard is refused (the API reports `canSave` true for the admin even though the provider sets `allowUiUpdates: false`); the delete-it-in-the-UI-and-restart check of Task 2.9 step 5 |
| Seen in the data | The model's `severity_view` for these rows is a whole sentence, not a short label, so the Severity column is tall; that is the 3B model's output, not the dashboard |
| Unit tests | 362 passed on this branch (`ship-test.sh tests/unit`), 10 of them new |

## Not ours: leave alone
Four stopped containers `ch1` to `ch4` (image `clickhouse-testenv:almalinux9-systemd`) and the network
`clickhouse-testing-env` belong to another project. Never stop, remove or reuse them, and never run a
cleanup that could match them.

## Rules
- The host is shared: follow agent-behavior `core/shared-machine.md`.
- Connect only when the user asks. Survey and inspection are read-only unless the user approves a change.
- Credentials: used once through an environment variable, never in a URL, config, file or doc (placeholders
  `<user>` / `<password>`; real values only in the git-ignored [credentials.local.md](credentials.local.md)).
  Tell the user to scope or revoke them afterwards.
- Only containers, networks and volumes carrying this project's prefix are ours to remove.
- Pick the project's subnet and ports from outside the table above ([D3](../decisions/d3-network-isolation.md)).
- Once containers exist, check that Grafana is reachable from the workstation (same 10.168.48.0/22 LAN) without touching
  the testbed's configuration. Zabbix web is on `0.0.0.0:18080` again since 2026-12-07 (it was loopback-only from D19 until then).
- The owner gave the go on 2026-11-27 to remove what D19 cut from the testbed; it is done ([Cleanup done](#cleanup-done-d19-2026-11-27)). Anything else on the testbed still needs its own go.

## Not the same machine
The workstation `dataweb` (10.168.49.20), where this KB was initialised, is not the testbed. Confirm which
machine you are on, and do not treat one host's state as the other's.
