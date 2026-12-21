# Maintaining the p3 Executor app

Every change ends with `pnpm verify` green and a redeploy (README, Update). A deploy is the user's call.

## Pull in upstream pstack changes

The adapted skills are a fork of [pstack](https://github.com/cursor/plugins/tree/main/pstack) at the commit in `UPSTREAM.json`. They started as Uzair Ansar's [p3-stack](https://github.com/uzairansaruzi/p3-stack) port, which stopped at pstack `4e5b1cf2cc`, so this repository now syncs from pstack directly. The sync script merges each changed upstream file three ways: the pinned commit is the base, `app/` is ours, the new commit is theirs. Both upstream sides get the `rewrites` in `UPSTREAM.json` first (`poteto-mode` to `p3-mode` and the other p3 names), so a hunk conflicts only where upstream changed a line this app adapted.

```sh
node --import tsx scripts/sync-upstream.ts origin/main --dry-run   # list what would merge, conflict, or appear
node --import tsx scripts/sync-upstream.ts origin/main             # merge in place; pins the commit when clean
# after resolving conflict markers by hand:
node --import tsx scripts/sync-upstream.ts <commit> --record
```

Paths are relative to `root` (`pstack/`). `pathMap` routes `skills/poteto-mode/` to `p3-mode`, `skills/poteto-help/` to `p3-help`, `skills/setup-pstack/` to `setup-p3`, `agents/poteto-agent.md` to the `p3-agent` skill, and `agents/comment-sicko.md` to `no-comments/references/comment-sicko.md`. `notShipped` skips upstream's plugin files, guide, `poteto-mode/scripts/` (replaced by T3 tools), and from `statechart/scripts/` the tests and `tsconfig.json`, which only upstream's own typecheck reads. The `statechart` launcher ships: it is the one extensionless file besides `LICENSE`, listed in `extensionless` in `scripts/bundle.ts`, and it must stay executable in git so the on-disk install keeps its mode. The script reports files upstream removed and upstream files with no mapping; handle those by hand.

Then audit every merged or added file. `pnpm test` fails on the mechanical cases, and the rest needs reading.

| Upstream text | Executor version |
|---|---|
| `/skill-name` invocations | "the **skill-name** skill" |
| `../other/SKILL.md` links | the skill's name in bold |
| `references/x.md` from a file inside `references/` or `playbooks/` | the path from the skill's directory, which is the Executor `file` value |
| `p3-models.md`, "the `<role>` line" | "the `<role>` role, resolved through `models.resolve` (p3-mode's Model configuration)" |
| `agents/p3-agent.md` | the **p3-agent** leaf contract, pasted at the top of leaf briefs per p3-mode's Skill delivery |
| `t3_thread_launch` to give a worker a worktree | the worker creates its own worktree (p3-mode's Subagents section) |
| "fall back to the closest valid model", "a different model family", "one model per provider" | a configured role, honored exactly; no substitute (p3-mode's Model configuration step 6) |
| "drain with `task_status`", poll loops | collect results per p3-mode's Waiting on delegates |
| "re-read this playbook from trunk" | p3-mode's Scheduled ticks prompt, which reads from this app |
| A brief that tells a child to read a skill | a leaf brief pastes the text; a template's header lists the files and skills to paste; only coordinating children read this app |
| `auto` as a role value | `inherit-parent` |
| "pick each subagent's reasoning level and fast or standard speed" | dropped; a resolved target's options are never changed (p3-mode's Model configuration step 4) |
| A bundled script the agent runs | Executor returns it as text; save it outside the repository first |

Run `node --import tsx scripts/child-briefs.ts` after every merge. A brief that names something it neither pastes nor leaves to the parent, or asks the child to read what it lacks, fails `test/child-briefs.test.ts`. A new upstream skill whose steps call `delegate_task` joins the parent-owned list pinned in that test, and leaf briefs never paste it. A new template adds its brief to `walkthroughBriefs` in the script.

A new upstream role needs five edits: `roleKinds` in `app/lib/model-config.ts`, the setup groups in `skills/setup-p3/SKILL.md`, the role count in `test/model-config.test.ts` and `test/local-target.test.ts`, and the role table in README. Retiring a role moves its name from `roleKinds` to `retiredV1StoredRoles` (or `migratedV1StoredRoles` when renamed) in `app/lib/model-config.ts` so existing stored v1 documents continue to load.

## Keep the on-disk install in step

`app/skills/` is the only copy of the skill text. The on-disk install (README, Install the skills on disk instead) is rendered from it by `scripts/local-target.ts`, which applies the replacements in `local/overlay.md`, adds the entry skill in `local/p3/`, and adds the model command. Nothing rendered is committed.

The model command is `local/models/` plus `app/lib/model-config.ts` and `app/lib/service.ts`, copied into `p3-mode/scripts/` with their import paths rewritten. Those two modules hold every model operation and must import nothing but each other, so they run under Node's type stripping: no parameter properties, enums, or namespaces. `app/lib/store.ts` is the app's SQL storage and `local/models/file-store.ts` is the file storage, both behind `ScopeStore` in `service.ts`. A change to the operations therefore reaches both installs, and a storage change must keep both stores passing their tests.

- Write new skill text so it holds for both installs. Say "the **name** skill", "`models.resolve` (p3-mode's Model configuration)", and "the p3 Executor app". Avoid "this app", and keep how a skill or file is read inside p3-mode's Loading p3 skills section.
- Text that must differ gets a block in `local/overlay.md`. A block's executor text must occur exactly once in its file. When a sync or an edit changes that text, the render throws and `test/local-target.test.ts` fails, naming the file. Update the block to match.
- The on-disk install never uses Executor. `test/local-target.test.ts` fails when any rendered file outside the shared code in `p3-mode/scripts/lib/` mentions it. A new mention in a skill needs either neutral wording in the source or a new overlay block.
- The standalone set is computed, not listed: a skill qualifies when its text matches none of `routerDependent` in `scripts/local-target.ts` and every skill it names in bold also qualifies. The test pins the count, so a change to it is a deliberate edit.

## Upgrade the `apps` framework

Do this when the app needs something a newer version adds, or when a deploy fails and names the `apps` version. A host that runs a newer version is not a reason by itself: Executor builds the app on the version `app/package.json` pins, so an older pin still deploys. `framework.release` (or `executor apps framework`) returns the version to upgrade to.

1. Set the exact version in both `app/package.json` `dependencies.apps` and the root `package.json` `devDependencies.apps`. The bundle audit fails when they differ.
2. `pnpm install`, then read the release's notes in the Executor `app-authoring` skill (`upgrades/<version>.md`, when one exists).
3. `pnpm verify`. The tests drive the app through the new framework's own handler, so changed contracts fail there. `test/bundle.test.ts` also fails when `node_modules` holds a different `apps` than the pin.
4. Regenerate the MCP payload (`node --import tsx scripts/deploy-payload.ts`) so no chunk carries the old pin, then redeploy. Stored configuration survives, because a deploy keeps the app's database.

## Deploy through Executor MCP

Use this path when you have a shell in this repository but not the Executor CLI (README, Install step 2). An agent with Executor connected makes the management calls. Run `pnpm install` at the repository root first, because the payload script runs through `tsx`.

`node --import tsx scripts/deploy-payload.ts` writes `.dev/deploy/chunk-NN.json` (each under 60,000 characters, so it fits one `execute` program) and `manifest.json`. It replaces the whole directory, so run it after every change to `app/`, a framework bump included.

1. In `execute`, discover the management app with `tools.search` and call `context.get({})` for the organization. The pin does not have to match `framework.release` (Upgrade the `apps` framework).
2. Create the app from chunk 1: `appManagement.create({ path: { organization }, body: { name: "p3", files: <chunk-01> } })`. Chunk 1 holds `index.ts`, `package.json`, `lib/`, and `migrations/`.
3. For each later chunk, one `execute`: read `appManagement.source`, then `appManagement.commit` with `expected: source.revision.commit` and the source files plus the chunk. A commit replaces the whole file list, so always include the files already saved. An entry with `append: true` is a later part of a file too large for one chunk: append its `content` to the saved file at that path instead of adding a file.
4. Read the source once more and compare it with `manifest.json`: every path present, each `content.length` equal to its `chars`. Then `appManagement.deploy({ path: { organization, app }, body: { commit } })`.

Deploying applies `migrations/0001_model_config.sql` and `migrations/0002_revision_clock.sql` in order.

**Check the deployment** in a new `execute`, with no delegation:

- `tools.p3.models.read({})` returns `configured: false` and 10 roles on a new app.
- `skills({ app: "p3" })` lists 61 skills.
- `skills({ app: "p3", name: "p3-mode" })` reads the router.

## Change stored configuration

- Applied migrations never change. Add the next numbered file, such as `app/migrations/0003_<name>.sql`, for a schema change.
- Revisions come from the single-row `model_config_clock` table (`0002_revision_clock.sql`), so they never repeat across a scope's deletion and recreation. Keep every write that saves a scope on `nextRevision` in `app/lib/store.ts`.
- The JSON document in `model_config_scopes.document` carries `version: 1`. A shape change bumps the version and teaches `parseScope` to read the old one, or the first read fails with `stored-config-corrupt`.
- Tool input changes must stay readable by older agent text in `skills/`. Rename a field in both places in one change.

## Check before deploying

- `pnpm verify` is green.
- `pnpm check:bundle --list` shows only `app/` source, skills, migrations, `LICENSE`, and `NOTICE.md`.
- `NOTICE.md` names the pinned upstream commit, and `LICENSE` matches upstream.
- `node scripts/install-local.ts --dir <an empty scratch directory>` installs 62 skills.
- `wrapper/p3/SKILL.md` still parses as skill `p3` and reads `{app: "p3", name: "p3-mode"}`. Installing it is a copy into `~/.agents/skills/p3/` and `~/.claude/skills/p3/` (README, Install step 3).
