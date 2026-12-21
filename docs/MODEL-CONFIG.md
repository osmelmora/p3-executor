# Model configuration and child delivery

Reference for the p3 model command and for how p3 briefs child agents. To change your choices, run `$p3 configure models` instead of running the command by hand.

## Model command

The command ships inside the install, at `p3-mode/scripts/models.ts` in the skills directory. It runs with Node alone:

```sh
node ~/.claude/skills/p3-mode/scripts/models.ts read
node ~/.claude/skills/p3-mode/scripts/models.ts write input.json     # or - to read stdin
node ~/.claude/skills/p3-mode/scripts/models.ts resolve input.json
node ~/.claude/skills/p3-mode/scripts/models.ts where                # prints the path of the choices file
```

The input is one JSON object, and the result is printed as JSON. A failure prints `{ "error": { code, message, ... } }` and exits 1. Skill text names each call as `models.read`, `models.write`, or `models.resolve`.

| Call | Does |
|---|---|
| `models.read({ project? })` | Returns the saved global choices and one project's overrides, the role list, and the reasoning presets. No catalog needed. |
| `models.write({ catalog, project?, expectedRevision?, budget?, set?, unset?, reset?, skillDelivery? })` | Patches one scope. Every entry it writes is checked against `catalog`; any problem rejects the whole write. |
| `models.resolve({ catalog, project?, roles?, effortStep? })` | Turns roles into `delegate_task` targets for this session, with optional bounded reasoning stepping. |

`catalog` is the `orchestrator_capabilities` result, passed as returned. The command cannot see the T3 catalog itself. Options may use the full form (`type` and `options`) or the compact form (`values`).

- **Roles.** The 9 upstream role names plus the optional `escalation` role (10 total), such as `bug-fix`, `judgment and prose`, and `escalation`. Three are panels (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`) and take 1 to 16 entries. `models.resolve` returns one delegate per entry. The runner and reviewer panels run every delegate, and Arena picks one judge from `arena cross-judge pool`. When reading a stored v1 document, the command migrates `hardest tasks` to `escalation` (unless `escalation` is already set), ignores the 7 other roles upstream retired, and writes only active roles on the next save.
- **Effort stepping.** `models.resolve` accepts an optional integer `effortStep` from `-3` to `1`, applied to every non-panel, non-escalation role in that call. For an entry whose reasoning option came from a preset (`presetKeys`), `resolve` steps that option within the model's advertised `low`, `medium`, `high`, `xhigh` values in `catalog`, clamped to `low` and `xhigh`. On a preset-managed `max` (`unlimited` preset), positive steps stay at `max` and negative steps step down into the `low` to `xhigh` ladder. Panels, `escalation`, `inherit-parent` entries, models absent from a truncated catalog, entries with no preset reasoning option (`provider-default`), and explicit non-preset pins stay untouched. Stored choices never change.
- **Entries.** `{ use: "model", providerInstanceId, model, options?, presetKeys? }` or `{ use: "inherit-parent" }`. An inherited delegate resolves to no `target`, so the child inherits the parent's provider, model, and options. A model entry without options sends no `options`, so T3 decides what the child inherits; save options to pin them.
- **Options.** Keys and values must match the model's catalog entry exactly. `select` options take one of their value ids, values beyond max included, and `boolean` options take `true` or `false`. Any other option type is rejected because the command cannot validate it.
- **Validation.** The provider instance must have `canRunChildTask`. When the catalog names the parent's provider, a different provider must not report `canRunCrossProviderChildTask: false`.
- **Precedence.** A project scope overrides global role by role. Roles it does not set fall through to global.
- **Project keys.** `project` is the repository's `origin` remote. Every key the command returns (`project`, `scope.project`) can be passed back as `project` and names the same scope.
  - URL forms over `https`, `http`, `ssh`, `git`, and `git+ssh`, and git's scp form `user@host:path`, share one key when they reach the same host, port, and path. On the scheme's default port (443, 80, 22, 9418) the key is `host/path`: `git@github.com:Acme/Web.git` and `https://github.com/acme/web` are both `github.com/acme/web`.
  - On any other port the key is `//host:port/path`: `ssh://git@git.example.com:2222/team/repo.git` is `//git.example.com:2222/team/repo`, separate from port 2223. The leading `//` matters. Git reads `git.example.com:2222/team/repo` as its scp form, the path `2222/team/repo` on the default port, so that value and `https://git.example.com/2222/team/repo` are both `git.example.com/2222/team/repo`, a different project.
  - The user, password or token, query, and fragment are never stored. A leading `/` and any trailing run of `/` and `.git` are dropped. The host is lowercased. IPv6 hosts keep their brackets (`//[2001:db8::1]:2222/team/repo`).
  - Path case is kept, because self-hosted servers can be case-sensitive, so a `Repo.GIT` there keeps its `.GIT`. Only `github.com` paths are lowercased, before the `.git` trim: `ssh://git@github.com:2222/Acme/Web.GIT` is `//github.com:2222/acme/web`.
  - Another scheme keeps its scheme (`file:///srv/repo`). A value that is neither a URL, a `//` key, nor the scp form, such as a local path, is kept as written without trailing slashes.
  - Rejected with `project-invalid`: a port that is not a number from 1 to 65535, a URL with no host, and a value whose key would change when passed back, such as a path that ends in a space once `/` and `.git` are dropped.
- **Revisions.** Every saved scope has a revision drawn from one counter for the whole file, so a revision is never reused, even after a scope is deleted and created again. `expectedRevision: 0` means the scope must not exist; a deleted scope reads as absent. A write whose `expectedRevision` is stale fails with `revision-conflict` and saves nothing.
- **Stale settings.** `resolve` marks a role `invalid` when its provider, model, or option left the catalog, and returns no target for it. Nothing is substituted.
- **Truncated model lists.** T3 can shorten a provider's list and report the rest in `omittedModels`. `resolve` passes a saved model that is absent from such a list through as a target, with its options unchecked, and T3 rejects it at delegation if it is gone. `write` still requires every model it saves to be listed, so add an unlisted model from an `orchestrator_capabilities` search first.
- **Reasoning presets** (`provider-default`, `small`, `medium`, `large`, `unlimited`, `custom`) are labels for what setup proposes, not spending caps. The command stores the label and never maps it to option values. `presetKeys` records which options came from a preset, so a re-run changes those and keeps the user's explicit ones.
- **Skill delivery.** `skillDelivery` records, per provider instance, a coordinating child's access to the install. `inline` means its children cannot read the skills root or run the command, so the parent keeps the coordination. Any other provider gets a brief line that makes the child reply `P3_SKILLS_UNAVAILABLE` and stop when it lacks that access. `executor-read` is a value from earlier versions. It still loads and means the same as no entry.

Choices live in `~/.p3/models.json`. `P3_HOME` changes the directory, and `P3_MODELS_FILE` names the file itself. A save writes a temporary file beside it and renames it into place. Reading never creates the file.

## Child delivery

T3 runs every child, and a child gets only its brief. p3-mode's Skill delivery makes every brief closed:

- **Leaf briefs**, the default, open with `p3-mode/worker.md` and the `p3-agent` leaf contract. The parent pastes the text of each skill and file the task needs, plus whatever that text names, transitively. Workflow skills that delegate (how, recall, arena, swarm, interrogate, no-comments, show-me-your-work, and the rest) stay with the parent, which runs any review, design, or verification itself on configured roles. The child runs only pasted text, delegates nothing, and returns `P3_NEEDS` requests for anything missing.
- **Template briefs** (Comment Sicko) paste `p3-mode/worker.md` and the files their dispatching skill lists, and are closed the same way.
- **Coordinating children** read the installed skills themselves and resolve their own roles, so they go only to providers whose children can read files and run commands on this machine.

`node --import tsx scripts/child-briefs.ts --write .dev/walkthroughs` assembles the exact text of a realistic code-worker brief and every template brief from `skills/`, and reports what each pastes, what the parent keeps, and anything missing. `test/child-briefs.test.ts` fails if any brief names something it neither pastes nor leaves to the parent, or asks the child to read something it lacks.
