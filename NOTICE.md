# Notice

This repository holds an adapted copy of pstack, by way of p3-stack.

- Source: [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan ([poteto](https://x.com/poteto)) at cursor/plugins commit `6e5454d3122958dd6a90e7299668a37cf2440ec3` (2026-12-20). The skills, principles, and language are hers.
- The T3 Code rewiring is Uzair Ansar's [p3-stack](https://github.com/uzairansaruzi/p3-stack) at commit `09909ebb5c0125e27fad3e57d96b81e832696d69` (2026-10-05, "skills: port pstack to T3 Code"), which ported pstack `4e5b1cf2cc`. Later pstack changes are merged here directly.
- License: MIT. The upstream license is reproduced verbatim in `LICENSE`, and it covers the adapted skills in `skills/`.

## Changes in this copy

- Skills install as plain directories side by side in one skills directory, and `p3-mode` reads the others from there. Cross-skill links and slash commands name skills instead, and paths inside a skill are relative to that skill's directory. `skills/p3` is a new entry skill that loads `p3-mode`.
- `agents/p3-agent.md` became the `p3-agent` skill, rewritten as a self-contained leaf-worker contract: the worker runs only the skill text its brief pastes, delegates nothing, and returns `P3_NEEDS` requests to its parent. `agents/comment-sicko.md` became `skills/no-comments/references/comment-sicko.md`, and it traces claims itself instead of running other skills.
- The `p3-models.md` file is replaced by the `models.read`, `models.write`, and `models.resolve` calls of a command in `skills/p3-mode/scripts/`, saved in `~/.p3/models.json` and validated against the caller's `orchestrator_capabilities` catalog. `setup-p3` is rewritten around them. Reasoning presets no longer map to a fixed effort ladder. A role whose model left the catalog is reported invalid; upstream's fallback to the closest model is removed.
- `p3-mode` gains Loading, Routing, Model configuration, Skill delivery, Waiting on delegates, and Scheduled ticks sections. `$p3` is the single entry point. Child briefs are closed: leaf and template briefs carry `worker.md` and the skill text they need, and only coordinating children read the installed skills.
- Every "drain with `task_status`" became T3's completion-wake protocol. Cross-model review picks from configured roles, never from the raw catalog, and a full-autonomy grant never replaces an invalid role's model.
- Scheduled audit ticks read their playbook from the installed skills with a cold-turn prompt instead of from the project's trunk.
- Concurrent writers create their own git worktree. `t3_thread_launch` is reserved for top-level threads the user asks for.
- `p3-help` setup guidance, `show-me-your-work` helper use, and `reflect` skill edits are adapted to this install.
- An optional `escalation` role (migrated from v1 `hardest tasks` entries) replaces pstack's hardcoded Fable 5.2 rule under a two-failure-at-top-step or user-request gate. `models.resolve` accepts an optional `effortStep` (`-3` to `1`) that steps a non-panel, non-escalation role's preset-managed reasoning option (`presetKeys`) inside the model's advertised `low` to `xhigh` ladder (stepping down from preset `max` when negative), so agents never edit `target.options` directly. Cursor's `-fast` slug rule stays out; users pin speed options explicitly per role.
- pstack's `poteto-mode/scripts/` (PR watcher, plan checker, orchestration store, worktree audit) are not shipped; T3 tools replace them. `statechart/scripts/` ships without its tests.
- Frontmatter is otherwise unchanged.
