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
  not yet run on the real one. The agent has since been tested against it (2026-12-07). Order matters: run `scripts/zbx-wiring.sh teardown` first, otherwise Zabbix refuses to delete the group ([D20](../../decisions/d20-simulated-service-for-zabbix.md) addendum). Needs: the owner's word.
- **agent-wiring-teardown** (low; trivial) - open: `scripts/zbx-wiring.sh teardown --signoff P1,P2,P3,P4,P5,P6,P7,P8,P9` removes exactly the objects of the agent wiring on the real Zabbix (action, users with their tokens, media type, user group, role, secret macro, and the host group `ZBXAI modules` if it holds no host). Verified on a throwaway Zabbix 8.0.0, not run on the real one. It does not touch the agent container, the database or the secrets. Needs: the owner's word.
