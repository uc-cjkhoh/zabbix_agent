---
title: Backlog - environment and tooling
description: Remaining testbed checks and git
components: []
---

# Environment and tooling

- **testbed-privileged-checks** (low; small) - open: firewalld rules, who owns each listening socket, and
  whether SELinux will block bind mounts are unverified because `sudo` needs a password. Needs: the user to
  run the commands or to authorise a privileged session.
- **git-credentials** (low; trivial) - open: the KB repo is on branch `main`, tracking `origin` (the owner's `zabbix_agent` repository on
  GitHub); the first commit was pushed by the owner. This machine still has no GitHub credentials (no `gh`, no helper, no token), so
  the owner pushes. Needs: a one-shot credential or an ssh key if the agent should push, then scope or revoke it. The code repo is
  separate and not created yet.
- **sim-service-teardown** (low; trivial) - open: the simulated service of [D20](../../decisions/d20-simulated-service-for-zabbix.md) is live on the real Zabbix
  (host `payments-sim`, group `ZBXAI simulated`, 3 open problems since 2026-12-07). Run `scripts/zbx-sim.sh clear --signoff W5` to resolve
  the problems and `scripts/zbx-sim.sh teardown --signoff W1,W2,W3,W4` to remove everything; both are verified on a throwaway Zabbix 8.0.0 and
  not yet run on the real one. Needs: the owner's word that the agent has been tested against it.
