/*
 * Topology data: the one source for both panels of index.html.
 *
 * Left panel  = what is built, from codebase/deploy/compose.yaml and the status line of
 *               docs/architecture/topology.md. Run state checked on the testbed 2026-11-27 after the cleanup: llama,
 *               postgres, zabbix_server and zabbix_web run and are healthy; grafana was stopped then (started again 2026-12-07), see
 *               `observed`. D19 (2026-11-27) removed edge, mcp and the replay rig from compose and the design, and the
 *               containers zbxai_edge, zbxai_mcp and zbxai_replay were removed from the testbed the same day.
 *               Also 2026-12-07, observed: the agent service (compose profile agent) runs healthy, the migrate one-shot ran twice,
 *               the database zbxai_agent with its two roles exists, and the webhook media type and action exist on the real Zabbix. The
 *               Grafana was started again 2026-12-07 and its datasource connects (read-only).
 * Right panel = the target, from topology.md sections 3 to 5 (container table is the authority).
 *
 * Status words follow the KB (coding-standards rule 14):
 *   built    = present in compose.yaml or a script (recorded, not itself proof it works)
 *   observed = seen on the real host, always with a date (field `observed`)
 *   planned  = designed, nothing created
 * When topology.md changes a container, network, port or flow, change this file in the same change.
 * No secrets, keys or passwords belong here.
 */
window.TOPOLOGY = {
  asOf: "2026-11-27",

  host: "Testbed chcluster 10.168.50.40 · AlmaLinux 9.8 · 8 vCPU · 15 GiB · no GPU · 40 GB free",

  zones: [
    { id: "ext", title: "Outside the testbed", meta: "LAN 10.168.48.0/22", kind: "outside" },
    { id: "front", title: "zbxai_front", meta: "172.30.60.0/24 · not internal (egress possible)", kind: "network", net: "front", exists: true },
    { id: "app", title: "zbxai_app", meta: "172.30.61.0/24 · internal, no egress", kind: "network", net: "app", exists: true },
    { id: "model", title: "zbxai_model", meta: "172.30.62.0/24 · internal, no egress", kind: "network", net: "model", exists: true },
    {
      id: "transient", title: "Transient networks",
      meta: "zbxai_setup 172.30.64.0/24 (not internal) · zbxai_test 172.30.63.0/24 (internal)",
      kind: "network", net: "transient", exists: false,
      leftMeta: "none present now: zbxai_setup is created by fetch-model.sh and removed after; zbxai_test is not created"
    },
    { id: "vol", title: "Named volumes", meta: "no bind mounts (SELinux Enforcing)", kind: "volumes" }
  ],

  /*
   * status: "built" | "partial" | "planned"   (state of the left panel)
   * nets.target / nets.built: network names the container is attached to
   * kind: "svc" (counted as a service), "ext" (outside), "vol" (volume)
   */
  items: [
    // Outside
    { id: "people", name: "People", zone: "ext", kind: "ext", status: "built",
      sub: "Browsers on the LAN",
      detail: { Role: "Open Grafana (Zabbix web only through an ssh tunnel); the only notification surface is Grafana (D8)" } },
    { id: "workstation", name: "Workstation dataweb", zone: "ext", kind: "ext", status: "built",
      sub: "10.168.49.20 · ssh :22, no Docker",
      detail: { Role: "Edits code and KB; docker CLI and test streams over ssh" } },

    // Front
    { id: "grafana", name: "zbxai_grafana", zone: "front", kind: "svc", status: "built",
      sub: "Dashboards, read-only · LAN :13000",
      nets: { target: ["front", "app"], built: ["front", "app"] },
      observed: "reached from the workstation 2026-11-24; stopped 2026-11-24 to 2026-12-07; started again 2026-12-07, healthy, :13000 answers 200 from the workstation",
      detail: { Listens: "3000", Published: "0.0.0.0:13000 (D16)", Volumes: "zbxai_grafana, zbxai_secrets/grafana (read-only)", "RAM": "0.17 GB observed" },
      note: "Own read-only Zabbix token and a SELECT-only PostgreSQL role; no alert rules (rule 16).",
      leftNote: "Since 2026-12-10 compose also mounts the dashboard provider (provisioning/dashboards) and the dashboard JSON (grafana/dashboards) read-only, and the dashboard `AI analyses` (a table on v_ai_analyses, newest first, refresh 30 s) loads and returns the stored rows (observed). Since 2026-11-27 compose mounts a PostgreSQL datasource file (zbxai-analyses, read-only role, password set by an entrypoint wrapper) and has Grafana's entrypoint wrapper; observed 2026-12-07: the wrapper, the $ENV_VAR expansion and the read-only login work (datasource health: Database Connection OK); no dashboard exists yet. The Zabbix datasource is not built." },
    { id: "zabbix_web", name: "zbxai_zabbix_web", zone: "front", kind: "svc", status: "built",
      sub: "Zabbix frontend and API · 0.0.0.0:18080",
      nets: { target: ["front", "app"], built: ["front", "app"] },
      observed: "reached from the workstation 2026-11-24; stopped 2026-11-24, started again 2026-11-26; recreated 2026-11-27 on 127.0.0.1:18080 only, then recreated again 2026-12-07 on 0.0.0.0:18080 at the owner's request; healthy, and http://<testbed>:18080/ answers 200 from the workstation",
      detail: { Listens: "8080", Published: "0.0.0.0:18080 (D16; loopback 2026-11-27 to 2026-12-07)", Volumes: "reads zbxai_secrets/zabbix", "RAM": "0.05 GB observed" },
      note: "Admin-capable, shared development login over plain HTTP; published on the LAN like Grafana (owner decision 2026-12-07).",
      leftNote: "Since 2026-12-07 the testbed publishes 0.0.0.0:18080 (recreated from the new compose; observed)." },

    // App
    { id: "postgres", name: "zbxai_postgres", zone: "app", kind: "svc", status: "built",
      sub: "PostgreSQL :5432 · databases zabbix and zbxai_agent",
      nets: { target: ["app"], built: ["app"] },
      observed: "stopped 2026-11-24, started again 2026-11-26 and healthy",
      detail: { Listens: "5432", Published: "none", Volumes: "zbxai_pgdata, zbxai_secrets/pg (read-only)", "RAM": "0.16 GB observed idle" },
      note: "Databases: zabbix (superuser zabbix) and zbxai_agent (owner role zbxai_agent_rw; SELECT-only role zbxai_grafana_ro). CONNECT on the Zabbix database is revoked from PUBLIC.",
      leftNote: "Only the database zabbix exists on the testbed. zbxai_agent and the two roles are built in the repo (python -m zbxai.migrate, 2026-11-27) and were tested in isolation, including real password logins; none is created on the testbed yet." },
    { id: "zabbix_server", name: "zbxai_zabbix_server", zone: "app", kind: "svc", status: "built",
      sub: "Zabbix server · trapper :10051",
      nets: { target: ["app", "model"], built: ["app"] },
      observed: "stopped 2026-11-24, started again 2026-11-26 and healthy; API answered 8.0.0 from the app network",
      detail: { Listens: "10051 (trapper)", Published: "none (D13)", Volumes: "none", "RAM": "1.0 GB estimate" },
      note: "On model too, to health-check llama.",
      leftNote: "Compose attaches it to app only. The target adds model, so the health check of llama cannot run yet." },
    { id: "agent", name: "zbxai_agent", zone: "app", kind: "svc", status: "built",
      sub: "Receiver and worker modules · :8000 · deployed 2026-12-07, healthy",
      nets: { target: ["app", "model"], built: ["app", "model"] },
      detail: { Listens: "8000 (receiver)", Published: "none", Volumes: "zbxai_secrets/agent (read-only: pg_dsn, receiver_token, zbx_token)", "RAM": "0.5 GB estimate (0.2 receiver, 0.3 worker)" },
      note: "One service (D19): python -m zbxai.agent runs the receiver (uvicorn, main thread) and the worker lane (one thread). The receiver takes problem events from the Zabbix webhook media type (POST /v1/events: 202, 200 duplicate or ignored RESOLVED, 503, 401, 413, 422); the worker calls the bounded Zabbix client in-process and llama once per analysis. A dead worker thread stops the server and exits non-zero; SIGTERM exits 0 (a stop mid-analysis leaves the event running).",
      leftNote: "Defined in compose.yaml (profile agent: a plain up -d does not start it; read-only root, healthcheck GET /healthz, stop_grace_period 60 s) and tested in isolation on 2026-11-27 (tests/e2e/test_agent_process.py: event to stored analysis, SIGTERM exit 0, taken port exit 1). Not deployed on the testbed, so nothing is observed. It needs /s/agent/zbx_token from provisioning (a write to the real Zabbix, rule 6), and no webhook media type exists." },
    { id: "disk_reporter", name: "zbxai_disk_reporter", zone: "app", kind: "svc", status: "planned",
      sub: "Reports host disk to Zabbix",
      nets: { target: ["app"], built: [] },
      detail: { Listens: "none", Published: "none", Volumes: "none", "RAM": "0.05 GB estimate" } },
    { id: "loadgen", name: "zbxai_loadgen, zbxai_fault_*", zone: "app", kind: "svc", status: "planned",
      sub: "Simulated load and seeded faults (transient)",
      nets: { target: ["app"], built: [] },
      detail: { Listens: "none", Published: "none", Volumes: "none", "RAM": "0.4 GB estimate" },
      note: "Removed after each run." },
    { id: "oneshots", name: "One-shots", zone: "app", kind: "svc", status: "partial",
      sub: "secrets_init · migrate (ran 2026-12-07) · wiring (zbx_provision.wiring)",
      nets: { target: ["app"], built: ["app"] },
      detail: { Listens: "none", Published: "none", Volumes: "writes or reads zbxai_secrets", "RAM": "transient" },
      note: "Removed after they finish.",
      leftNote: "scripts/secrets-init.sh exists (runs on no network, writes the secrets volume; extended on 2026-11-27 for the migrate, agent and grafana db_password files, run twice on a throwaway volume on 2026-11-27 with the owners, modes and re-run behaviour as designed; not yet run on the real volume). zbxai_migrate (python -m zbxai.migrate, compose profile setup, user 70:70, app network) is built in the repo and was tested in isolation on 2026-11-27, including a run in the real runtime image on a read-only root; it has not run on the testbed. provision is not built." },

    // Model
    { id: "llama", name: "zbxai_llama", zone: "model", kind: "svc", status: "built",
      sub: "llama-server · Llama 3.2 3B Q4_K_M · :8080",
      subTarget: "llama-server · Llama 3.1 8B (3.2 3B for rehearsal) · :8080",
      nets: { target: ["model"], built: ["model", "front"] },
      observed: "3B answered one short prompt 2026-11-23; since 2026-12-07 also on front and published on 0.0.0.0:18082 (UI answers 200 from the workstation); from inside it reached https://1.1.1.1 (exit 0)",
      detail: { Listens: "8080", Published: "0.0.0.0:18082 (owner decision 2026-12-07; D12 addendum)", Volumes: "zbxai_models (read-only)", "RAM": "target 6.0 GB (8B); the 3B was observed at 1.8 GB (4k context) and 6.3 GB after a 12.5k prompt (32k context)" },
      note: "--parallel 1: one model call at a time.",
      leftNote: "Runs the 3B model. The 8B and the real prompt size are not benchmarked (backlog model-benchmark)." },

    // Transient
    { id: "setup", name: "zbxai_fetch_model", zone: "transient", kind: "svc", status: "built",
      sub: "Model download (transient, egress)",
      nets: { target: ["transient"], built: [] },
      detail: { Listens: "none", Published: "none", Volumes: "writes zbxai_models", "RAM": "transient" },
      note: "Runs on zbxai_setup, the only network with egress besides front; removed after the download.",
      leftNote: "scripts/fetch-model.sh creates zbxai_setup, downloads, verifies on no network, then removes it. scripts/lock.sh uses the same network for PyPI downloads (zbxai_lock_<pid>). Not present between runs." },
    { id: "test", name: "zbxai_pgtest, zbxai_test_run", zone: "transient", kind: "svc", status: "planned",
      sub: "Throwaway test runs (transient)",
      nets: { target: ["transient"], built: [] },
      detail: { Listens: "5432 (pgtest)", Published: "none", Volumes: "none", "RAM": "0.5 GB estimate, transient" },
      leftNote: "Created and removed by scripts/test-store.sh for each integration run (first run 2026-11-26); none exists between runs. Unit-test runs are zbxai_test_run_<pid> on --network none, from scripts/ship-test.sh." },

    { id: "sim", name: "zbxai_zbx_sim_run_<pid>", zone: "transient", kind: "svc", status: "built",
      sub: "Simulated service one-shot (D20, transient)",
      nets: { target: ["app"], built: ["app"] },
      detail: { Listens: "none", Published: "none", Volumes: "none (tmpfs)", "RAM": "0.25 GB limit, transient" },
      leftNote: "scripts/zbx-sim.sh starts it from the kept test image on zbxai_app for a few seconds per call and removes it. It sends values to zbxai_zabbix_server:10051 and, for apply, status and teardown, calls zbxai_zabbix_web:8080. Not present between calls." },

    // Volumes
    { id: "v_models", name: "zbxai_models", zone: "vol", kind: "vol", status: "built",
      sub: "Model files, read-only in llama", detail: { Used_by: "llama (ro), fetch_model (rw)" } },
    { id: "v_pg", name: "zbxai_pgdata", zone: "vol", kind: "vol", status: "built",
      sub: "PostgreSQL data", detail: { Used_by: "postgres" } },
    { id: "v_grafana", name: "zbxai_grafana", zone: "vol", kind: "vol", status: "built",
      sub: "Grafana state", detail: { Used_by: "grafana" } },
    { id: "v_secrets", name: "zbxai_secrets", zone: "vol", kind: "vol", status: "built",
      sub: "One sub-directory per service, read-only", detail: { Used_by: "postgres, zabbix_server, zabbix_web, grafana, migrate, agent (each its own sub-directory)" } },
    { id: "v_provision", name: "zbxai_provision", zone: "vol", kind: "vol", status: "built",
      sub: "Zabbix API token files (0600, owner 10001)", detail: { Used_by: "zbx-wiring one-shot (rw), install-zbx-token one-shot (ro)" } }
  ],

  /* status: "built" or "planned" (left panel). `to: []` = host level, no line drawn. */
  flows: [
    { id: "f1", from: ["people"], to: ["grafana"], proto: "HTTP 13000", net: "LAN, front", purpose: "The only notification surface", status: "built", observed: "reached from the workstation 2026-11-24; stopped since, not answering 2026-11-26" },
    { id: "f2", from: ["people"], to: ["zabbix_web"], proto: "HTTP 18080", net: "LAN, front", purpose: "Zabbix frontend, fallback view and administration (D16)", status: "built", observed: "reached from the workstation across the LAN 2026-11-24 when it was published on 0.0.0.0; loopback only 2026-11-27 to 2026-12-07; on 0.0.0.0 again since 2026-12-07 (observed: 200 from the workstation)" },
    { id: "f5", from: ["zabbix_server"], to: ["postgres"], proto: "PostgreSQL 5432", net: "app", purpose: "Zabbix history and configuration", status: "built" },
    { id: "f6", from: ["zabbix_web"], to: ["postgres", "zabbix_server"], proto: "5432, 10051", net: "app", purpose: "Frontend", status: "built" },
    { id: "f7", from: ["grafana"], to: ["zabbix_web"], proto: "JSON-RPC, read-only token", net: "app", purpose: "Problems view, trends", status: "planned" },
    { id: "f8", from: ["grafana"], to: ["postgres"], proto: "PostgreSQL as zbxai_grafana_ro", net: "app", purpose: "AI-analyses table (SELECT-only)", status: "planned" },
    { id: "f9", from: ["zabbix_server"], to: ["agent"], proto: "HTTP POST /v1/events, 8000", net: "app", purpose: "Problem events to the agent (webhook; a valid RESOLVED event answers 200 ignored and is never stored)", status: "built" },
    { id: "f10", from: ["agent"], to: ["postgres"], proto: "PostgreSQL as zbxai_agent_rw", net: "app", purpose: "Queue and analyses", status: "built" },
    { id: "f11", from: ["agent"], to: ["zabbix_web"], proto: "JSON-RPC, read-only token", net: "app", purpose: "Bounded context reads", status: "built" },
    { id: "f12", from: ["agent"], to: ["llama"], proto: "HTTP /v1/chat/completions, 8080", net: "model", purpose: "One analysis call at a time", status: "built" },
    { id: "f14", from: ["zabbix_server"], to: ["agent", "grafana", "llama"], proto: "HTTP GET health endpoints", net: "app, model", purpose: "Self-monitoring (needs zabbix_server on model)", status: "planned" },
    { id: "f15", from: ["loadgen", "disk_reporter"], to: ["zabbix_server"], proto: "Zabbix trapper 10051", net: "app", purpose: "Simulated and measured values", status: "planned" },
    { id: "f16", from: ["workstation"], to: [], proto: "ssh 22", net: "LAN", purpose: "Docker CLI and test streams to the testbed host", status: "built" }
  ]
};
