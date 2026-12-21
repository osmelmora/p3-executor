# p3: pstack for T3 Code

[pstack](https://github.com/cursor/plugins/tree/main/pstack) is Lauren Tan's set of agent skills for Cursor. This repository ports it to T3 Code as p3: 62 plain skill directories that you install on disk, with one entry point, `$p3`. It works with T3's Claude and Codex providers.

The port started from Uzair Ansar's [p3-stack](https://github.com/uzairansaruzi/p3-stack) and now follows pstack directly. See [Credit](#credit).

## How it works

- `$p3` loads the `p3-mode` skill, which matches your request to a playbook and reads every other skill from the same directory when a step needs it.
- When a step delegates, the agent looks up which T3 provider and model you chose for that step's role, and T3 runs the child agent there. The model of your own conversation never changes.
- Your choices are saved in `~/.p3/models.json`, by a small command that ships inside the install. p3 calls no remote service.

## Install

You need T3 Code with the Claude provider, the Codex provider, or both, and Node.js 24 or newer.

This downloads the repository to a temporary directory, installs from it, and removes the download:

```sh
curl -fsSL https://raw.githubusercontent.com/osmelmora/p3-executor/main/install.sh | sh
```

It installs into `~/.claude/skills`, which Claude reads, and `~/.agents/skills`, which Codex reads. Pass installer options after `sh -s --`, for example `| sh -s -- --standalone`. Set `P3_REF` to a branch, tag, or commit to install that version instead of `main`.

From a clone, run the installer directly. It needs no `pnpm install`.

```sh
node scripts/install-local.ts                    # every skill, into ~/.claude/skills and ~/.agents/skills
node scripts/install-local.ts --project <repo>   # into <repo>/.claude/skills and <repo>/.agents/skills
node scripts/install-local.ts --standalone       # only the skills that work with nothing else set up
node scripts/install-local.ts --dry-run          # print what would change, write nothing
node scripts/install-local.ts --uninstall        # remove what an earlier install put there
```

`--claude` or `--codex` narrows the install to one provider's directory, and `--dir <path>` names an exact skills directory.

| Selection | What you get |
|---|---|
| Full (default) | All 62 skills. `$p3` is the entry point. |
| `--standalone` | The 42 skills that need no router, no model setup, and no delegation, such as `tdd`, `unslop`, `technical-writing`, `statechart`, `reframe`, `why`, `reflect`, and all 24 principles. `--list` prints them. |

The installer replaces only directories it installed, which it records in `.p3-install.json` in the skills directory. If a skill directory of the same name already exists, it stops and writes nothing. Remove the old directory, or pass `--force` to replace it.

### Restart, then choose your models

An agent session loads skills only when it starts. In T3, open the command palette and run **Restart agent session**, or start a new thread. Then send:

```text
$p3 configure models
```

The agent lists the providers and models your T3 offers, asks for a reasoning preset, and asks which model each role uses. You can choose by group, role by role, or this conversation's model everywhere. The choices save globally or for one repository. If you skip this step, your first p3 task runs setup first.

## Update

Run the install command again, then restart the agent session. From a clone, run `git pull` first. Your model choices stay.

## Use p3

Start each task with `$p3` and the task. T3 has no `/p3` command. Typing `$` in the composer lists skills, and by default the `/` menu also lists this one as `/skill:P3`. Choosing it from either list inserts `$p3`.

| To | Send |
|---|---|
| Run a task | `$p3 fix the flaky login test and show the passing run` |
| See your model choices | `$p3 show my model setup` |
| Change model choices | `$p3 configure models`, or `$p3 set bug-fix to Opus 5.5 at xhigh` |
| Ask which skill fits | `$p3 which skill reviews a PR?` |
| Ask for a skill by name | `$p3 run interrogate on this diff` |

There are no mode toggles. Start each new task with `$p3`.

### Where your choices are saved

`~/.p3/models.json` holds one global set of choices and optional overrides for single repositories. An override is keyed by the repository's `origin` remote and replaces only the roles it sets. `$p3 show my model setup` reads the saved choices back. Set `P3_HOME` to keep the file somewhere other than `~/.p3`. [Model configuration and child delivery](docs/MODEL-CONFIG.md) documents the command behind it.

### Roles

Setup asks for a model for each of these 10 roles. A panel role takes a list of 1 to 16 models. The runner and reviewer panels run one agent per entry, and `arena cross-judge pool` supplies the candidates for one judge. Setup suggests one panel entry per provider, because reviewers from different model families catch different problems.

| Role | Used for |
|---|---|
| `feature, refactoring` | Code changes in the Feature and Refactoring playbooks |
| `bug-fix` | Code changes in the Bug fix playbook |
| `perf-issue` | Code changes in the Perf issue playbook |
| `hillclimb` | Code changes in the Hillclimb playbook |
| `swarm workers` | Parallel workers in `swarm`, `recall`, verification, and the Shipping and multi-phase plan checks |
| `judgment and prose` | Delegated writing and judgment calls that produce no code, such as Comment Sicko and the decision-trail review |
| `escalation` | Optional escalation target, used only when you ask to escalate or two fresh runs of the normal role at its top step on the same brief fail its done check (migrated automatically from v1 `hardest tasks`) |
| `arena runners` (panel) | The competing attempts in `arena`, `architect`, and the Eval playbook |
| `arena cross-judge pool` (panel) | The models `arena` picks its one judge from, in list order. Only an entry on a provider other than yours can judge |
| `interrogate reviewers` (panel) | The adversarial multi-model review in `interrogate` |

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Typing `$` does not list `p3` | p3 is not in that provider's skills directory, or the session started before you installed it | Install for that provider, then run **Restart agent session** or start a new thread |
| The installer says a skill directory already exists and writes nothing | Something other than this installer put a skill of the same name there | Remove or rename it, or pass `--force` to replace it |
| A role shows as `invalid` | Its provider, model, or option left T3's catalog | Run `$p3 configure models` and choose a replacement. p3 never substitutes a model on its own |
| A child agent replies `P3_SKILLS_UNAVAILABLE` | That provider's child agents cannot read the installed skills or run the model command | No action. p3 records this and keeps that coordination in your thread |

## If you used the Executor app

This repository used to deliver p3 through an [Executor](https://executor.sh) app, which is where its name comes from. `main` no longer contains that version. Its last source is commit [`d236bfd`](https://github.com/osmelmora/p3-executor/tree/d236bfd).

To move over, install with `--force` so the new `p3` skill replaces the old wrapper skill, then run `$p3 configure models`. Choices saved in the app are not copied. An app you already deployed keeps running until you delete it.

## Develop

`mise.toml` pins Node.js and pnpm. Run `mise install` once, then:

```sh
pnpm install
pnpm verify         # typecheck, then tests
```

The tests read `skills/` as it ships, install it into temporary directories, and run the installed model command with Node alone. `test/fixtures/live-capabilities.json` is an unmodified `orchestrator_capabilities` result captured on 2026-10-10, with only its thread id replaced. No test delegates a task or calls a model.

[docs/MAINTAINING.md](docs/MAINTAINING.md) covers pstack syncs and the checks to run before a release.

| Path | What it holds |
|---|---|
| `skills/` | Every skill, exactly as it installs. `skills/p3` is the entry skill, and `skills/p3-mode/scripts` is the model command. |
| `install.sh` | The one-line install. It downloads the repository and runs `scripts/install-local.ts`. |
| `scripts/` | The installer (`install-local.ts`, `skills.ts`), the pstack sync (`sync-upstream.ts`), and the child-brief walkthrough (`child-briefs.ts`). |
| `test/` | The tests. |
| `docs/` | Maintenance steps and the model-configuration reference. |
| `UPSTREAM.json` | The pinned pstack commit, and the path map and name rewrites the sync uses. |
| `.dev/` | Ignored scratch, such as the upstream checkout. |

Upstream pin: `cursor/plugins@6e5454d3122958dd6a90e7299668a37cf2440ec3` (`pstack/`).

## Credit

pstack is by [Lauren Tan](https://x.com/poteto). [p3-stack](https://github.com/uzairansaruzi/p3-stack) is Uzair Ansar's T3 Code adaptation of it, and this repository builds on both. MIT. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
