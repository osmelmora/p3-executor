# Maintaining p3

`skills/` is the only copy of the skill text, and it holds each skill exactly as it installs. Every change ends with `pnpm verify` green. A change reaches a machine when someone runs the installer there again (README, Update).

## Pull in upstream pstack changes

The adapted skills are a fork of [pstack](https://github.com/cursor/plugins/tree/main/pstack) at the commit in `UPSTREAM.json`. They started as Uzair Ansar's [p3-stack](https://github.com/uzairansaruzi/p3-stack) port, which stopped at pstack `4e5b1cf2cc`, so this repository now syncs from pstack directly. The sync script merges each changed upstream file three ways: the pinned commit is the base, `skills/` is ours, the new commit is theirs. Both upstream sides get the `rewrites` in `UPSTREAM.json` first (`poteto-mode` to `p3-mode` and the other p3 names), so a hunk conflicts only where upstream changed a line this port adapted.

```sh
node --import tsx scripts/sync-upstream.ts origin/main --dry-run   # list what would merge, conflict, or appear
node --import tsx scripts/sync-upstream.ts origin/main             # merge in place; pins the commit when clean
# after resolving conflict markers by hand:
node --import tsx scripts/sync-upstream.ts <commit> --record
```

Paths are relative to `root` (`pstack/`). `pathMap` routes `skills/poteto-mode/` to `p3-mode`, `skills/poteto-help/` to `p3-help`, `skills/setup-pstack/` to `setup-p3`, `agents/poteto-agent.md` to the `p3-agent` skill, and `agents/comment-sicko.md` to `no-comments/references/comment-sicko.md`. `notShipped` skips upstream's plugin files, guide, `poteto-mode/scripts/` (replaced by T3 tools), and from `statechart/scripts/` the tests and `tsconfig.json`, which only upstream's own typecheck reads. The `statechart` launcher ships: it is the one extensionless file, listed in `extensionless` in `test/source.test.ts`, and it must stay executable in git so the install keeps its mode. The script reports files upstream removed and upstream files with no mapping; handle those by hand.

Then audit every merged or added file. `pnpm test` fails on the mechanical cases, and the rest needs reading.

| Upstream text | p3 version |
|---|---|
| `/skill-name` invocations | "the **skill-name** skill" |
| `../other/SKILL.md` links | the skill's name in bold |
| `references/x.md` from a file inside `references/` or `playbooks/` | the path from the skill's directory (p3-mode's Loading p3 skills) |
| `p3-models.md`, "the `<role>` line" | "the `<role>` role, resolved through `models.resolve` (p3-mode's Model configuration)" |
| `agents/p3-agent.md` | the **p3-agent** leaf contract, pasted at the top of leaf briefs per p3-mode's Skill delivery |
| `t3_thread_launch` to give a worker a worktree | the worker creates its own worktree (p3-mode's Subagents section) |
| "fall back to the closest valid model", "a different model family", "one model per provider" | a configured role, honored exactly; no substitute (p3-mode's Model configuration step 6) |
| "drain with `task_status`", poll loops | collect results per p3-mode's Waiting on delegates |
| "re-read this playbook from trunk" | p3-mode's Scheduled ticks prompt, which reads the installed skills |
| A brief that tells a child to read a skill | a leaf brief pastes the text; a template's header lists the files and skills to paste; only coordinating children read the skills root |
| `auto` as a role value | `inherit-parent` |
| "pick each subagent's reasoning level and fast or standard speed" | dropped; a resolved target's options are never changed (p3-mode's Model configuration step 4) |
| A bundled script the agent runs | it runs from its path inside the skill's directory |

Run `node --import tsx scripts/child-briefs.ts` after every merge. A brief that names something it neither pastes nor leaves to the parent, or asks the child to read what it lacks, fails `test/child-briefs.test.ts`. A new upstream skill whose steps call `delegate_task` joins the parent-owned list pinned in that test, and leaf briefs never paste it. A new template adds its brief to `walkthroughBriefs` in the script.

A new upstream role needs five edits: `roleKinds` in `skills/p3-mode/scripts/lib/model-config.ts`, the setup groups in `skills/setup-p3/SKILL.md`, the role count in `test/model-config.test.ts` and `test/install.test.ts`, and the role table in README. Retiring a role moves its name from `roleKinds` to `retiredV1StoredRoles` (or `migratedV1StoredRoles` when renamed) in the same file so existing stored v1 documents continue to load.

After the sync, update the pin in `NOTICE.md` and `README.md`. `test/source.test.ts` fails until both name the commit in `UPSTREAM.json`.

## Write skill text

- Name another skill as "the **name** skill", never by path. How a skill or file is read belongs only in p3-mode's Loading p3 skills section.
- Name a model call as `models.read`, `models.write`, or `models.resolve`. How the command runs belongs only in that same section.
- A frontmatter `description` that contains a colon and a space must be quoted. `parseSkills` in `scripts/skills.ts` rejects one that is not, because YAML would misread it.
- The standalone set is computed, not listed: a skill qualifies when its text matches none of `routerDependent` in `scripts/skills.ts` and every skill it names in bold also qualifies. `test/install.test.ts` pins the count, so a change to it is a deliberate edit.

## Change the model command

The command is `skills/p3-mode/scripts/`: `models.ts` reads the input and prints the result, `file-store.ts` keeps the file, and `lib/` holds every operation. It runs from the installed copy with Node alone, so it must import nothing but Node's own modules and its own files, and use only TypeScript that Node can strip: no parameter properties, enums, or namespaces.

- Revisions come from the file's `clock`, so they never repeat across a scope's deletion and recreation. A write that saves a scope takes the next one.
- Each scope's `config` carries `version: 1`. A shape change bumps the version and teaches `parseScope` to read the old one, or the first read fails with `stored-config-corrupt` for everyone with saved choices.
- `executor-read` stays a valid `skillDelivery` mode because files saved by earlier versions can hold it.
- Rename an input field in the command and in the skill text in one change.

## Check before merging

- `pnpm verify` is green.
- `NOTICE.md` names the pinned upstream commit, and `LICENSE` matches upstream apart from this repository's own copyright line.
- `node scripts/install-local.ts --dir <an empty scratch directory>` installs 62 skills.
