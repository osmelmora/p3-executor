import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { principleNames } from "../scripts/child-briefs.ts";
import { parseSkills } from "../scripts/skills.ts";
import { roleKinds } from "../skills/p3-mode/scripts/lib/model-config.ts";

/** Example output the create-verification-skill skill copies into a project; its links are relative to itself there. */
const isExampleOutput = (skill: string, path: string) =>
  skill === "create-verification-skill" && path.startsWith("references/feature-map-example/");

describe("skills", () => {
  const parsed = parseSkills();
  const catalog = [...parsed.values()];
  const names = new Set(parsed.keys());

  it("parse, one per skills/ directory", () => {
    assert.equal(catalog.length, 62);
    for (const required of ["p3", "p3-mode", "setup-p3", "p3-agent", "p3-help", "principle-prove-it-works", "reframe"]) {
      assert.ok(names.has(required), `${required} ships`);
    }
  });

  it("carry valid frontmatter: names match directories, descriptions fit the format", () => {
    for (const [directory, skill] of parsed) {
      assert.equal(skill.name, directory, `${directory} names itself`);
      assert.match(skill.name, /^[a-z0-9]+(-[a-z0-9]+)*$/, skill.name);
      assert.ok(skill.name.length <= 64, `${skill.name} name length`);
      assert.ok(skill.description.trim().length > 0, `${skill.name} has a description`);
      assert.ok(skill.description.length <= 1024, `${skill.name} description length`);
    }
  });

  it("reject frontmatter that YAML would misread", () => {
    const skill = (description: string) => [{ path: "x/SKILL.md", content: `---\nname: x\ndescription: ${description}\n---\n`, mode: 0o644 }];
    assert.equal(parseSkills(skill('"Quoted: fine"')).get("x")!.description, "Quoted: fine");
    assert.throws(() => parseSkills(skill("Not quoted: broken")), /x\/SKILL\.md description: quote this value/);
    assert.throws(() => parseSkills([{ path: "x/notes.md", content: "", mode: 0o644 }]), /skills\/x: no SKILL\.md with frontmatter/);
  });

  it("resolve every linked or named resource inside the same skill", () => {
    const problems: string[] = [];
    for (const skill of catalog) {
      const paths = new Set(skill.files.map((file) => file.path));
      for (const file of skill.files) {
        if (isExampleOutput(skill.name, file.path)) continue;
        const targets = [
          ...[...file.content.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]!),
          ...[...file.content.matchAll(/`((?:references|playbooks|scripts)\/[^`\s]+\.(?:md|tsv|sh))`/g)].map((match) => match[1]!),
        ];
        for (const raw of targets) {
          if (/^(https?:|mailto:|#)/.test(raw)) continue;
          const target = raw.split("#")[0]!;
          if (target === "" || /[<*]/.test(target) || !/[./]/.test(target)) continue;
          const found = target.endsWith("/") ? [...paths].some((path) => path.startsWith(target)) : paths.has(target);
          if (!found) problems.push(`${skill.name}/${file.path} -> ${raw}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  it("name only skills that exist", () => {
    const problems: string[] = [];
    for (const skill of catalog) {
      for (const file of skill.files) {
        if (isExampleOutput(skill.name, file.path)) continue;
        for (const match of file.content.matchAll(/\*\*([a-z0-9-]+)\*\* (principle )?skill/g)) {
          const name = match[2] === undefined ? match[1]! : `principle-${match[1]}`;
          if (!names.has(name)) problems.push(`${skill.name}/${file.path}: ${match[0]}`);
        }
        for (const match of file.content.matchAll(/\*\*(principle-[a-z0-9-]+)\*\*/g)) {
          if (!names.has(match[1]!)) problems.push(`${skill.name}/${file.path}: ${match[0]}`);
        }
        for (const name of principleNames(file.content)) {
          if (!names.has(name)) problems.push(`${skill.name}/${file.path}: ${name}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  it("name only model roles that resolve", () => {
    const problems: string[] = [];
    const resolutionTerms = new Set(["configured", "unset", "invalid", "inherit-parent"]);
    const rolePattern = /`([a-z][a-z ,-]+)` role\b|role (?:is |from )?`([a-z][a-z ,-]+)`/g;
    for (const skill of catalog) {
      for (const file of skill.files) {
        for (const match of file.content.matchAll(rolePattern)) {
          const role = match[1] ?? match[2]!;
          if (resolutionTerms.has(role)) continue;
          if (!Object.hasOwn(roleKinds, role)) problems.push(`${skill.name}/${file.path}: ${role}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  });

  it("name other skills by name, never by a path or command that only one install layout has", () => {
    // `p3` is left out: `$p3` and `/p3` are how the user starts the entry skill.
    const skillNames = [...names].filter((name) => name !== "p3").join("|");
    const forbidden: [string, RegExp][] = [
      ["p3-models.md file", /p3-models\.md/],
      ["p3 installer", /\.\/install\.sh|`install\.sh`/],
      ["root agents/ brief", /agents\/(p3-agent|comment-sicko)\.md/],
      ["parent-relative path", /\]\(\.\.\/|`\.\.\//],
      ["filesystem path to a p3 skill", new RegExp(`(^|[\\s\`(:])(\\.?/)?skills/(${skillNames})/`)],
      ["home-directory p3 skill", new RegExp(`~/\\.agents/skills/(${skillNames})\\b`)],
      ["slash invocation of a p3 skill", new RegExp(`(^|[\\s(\`"'])/(${skillNames}|principle-[a-z-]+)\\b`)],
      ["upstream repository link", /github\.com\/uzairansaruzi/],
    ];
    const problems: string[] = [];
    for (const skill of catalog) {
      for (const file of skill.files) {
        file.content.split("\n").forEach((line, index) => {
          for (const [label, pattern] of forbidden) {
            if (pattern.test(line)) problems.push(`${skill.name}/${file.path}:${index + 1} ${label}: ${line.trim().slice(0, 120)}`);
          }
        });
      }
    }
    assert.deepEqual(problems, []);
  });

  it("route every p3-mode playbook entry to a playbook that ships", () => {
    const mode = catalog.find((skill) => skill.name === "p3-mode")!;
    const document = mode.files.find((file) => file.path === "SKILL.md")!.content;
    const section = document.slice(document.indexOf("## Playbooks"));
    const listLine = section.trim().split("\n").at(-1)!.replace(/\.$/, "");
    const listed = listLine.split(", ").map((title) => `playbooks/${title.toLowerCase().replace(/\s+/g, "-")}.md`);
    const shipped = mode.files.filter((file) => file.path.startsWith("playbooks/")).map((file) => file.path);
    assert.deepEqual([...new Set(listed)].sort(), shipped.sort());
  });

  it("reference only the three model calls the model command runs", () => {
    const referenced = new Set<string>();
    for (const skill of catalog) {
      for (const file of skill.files.filter((file) => file.path.endsWith(".md"))) {
        for (const match of file.content.matchAll(/\bmodels\.([a-z]+)\b/g)) if (match[1] !== "ts" && match[1] !== "json") referenced.add(match[1]!);
      }
    }
    assert.deepEqual([...referenced].sort(), ["read", "resolve", "write"]);
  });

  it("use only the two documented sentinels", () => {
    const text = (name: string) => parsed.get(name)!.files.map((file) => file.content).join("\n");
    const sentinels = new Set<string>();
    for (const skill of catalog) for (const file of skill.files) for (const m of file.content.matchAll(/\bP3_[A-Z_]+\b/g)) sentinels.add(m[0]);
    // Environment variables the model command reads.
    for (const variable of ["P3_HOME", "P3_MODELS_FILE"]) sentinels.delete(variable);
    assert.deepEqual([...sentinels].sort(), ["P3_NEEDS", "P3_SKILLS_UNAVAILABLE"]);
    for (const sentinel of sentinels) {
      assert.ok(text("p3-mode").includes(sentinel), `p3-mode handles ${sentinel}`);
      assert.ok(text("p3-help").includes(sentinel), `p3-help explains ${sentinel}`);
    }
  });

  const lines = (pattern: RegExp) =>
    catalog.flatMap((skill) =>
      skill.files.flatMap((file) =>
        file.content.split("\n").flatMap((line, index) => (pattern.test(line) ? [`${skill.name}/${file.path}:${index + 1}`] : [])),
      ),
    );

  it("route every delegate wait through p3-mode's Waiting on delegates, never polling task_status or launching parallel waits", () => {
    assert.deepEqual(lines(/[Dd]rain(ed)? (?:it |them |results |the candidates |background work )?with `task_status`|`task_status` until|poll(?:ing)? (?:for|until) (?:every |each )?(?:worker|delegate|child|task)/), []);
    assert.deepEqual(lines(/completion wakes? \(p3-mode|when T3 wakes this thread for it/), [], "callers defer to the rule instead of restating the wake path");
    const waitLines = lines(/mode: "wait"/);
    assert.equal(waitLines.length, 1, "only the rule itself names mode: \"wait\"");
    assert.ok(waitLines[0]!.startsWith("p3-mode/SKILL.md:"), `unexpected mode: "wait" in ${waitLines[0]}`);
    const mode = catalog.find((skill) => skill.name === "p3-mode")!.files.find((file) => file.path === "SKILL.md")!.content;
    for (const branch of ["**Stay in the turn**", "**Fall back to ending the turn**", "**End the turn**"]) assert.ok(mode.includes(branch), `rule has the ${branch} branch`);
    assert.match(mode, /Call `t3_thread_wait` on each `childThreadId` in turn/);
    assert.match(mode, /`task_status` is not `result_available`/);
    assert.match(mode, /Never poll `task_status` in a loop, sleep, or spawn a watcher to wait for a child\./);
    const callers = lines(/per p3-mode's Waiting on delegates/);
    assert.ok(callers.length >= 20, `skills point at the wait rule (${callers.length})`);
  });

  it("arm scheduled ticks with p3-mode's cold-turn prompt, never from the application's trunk", () => {
    assert.deepEqual(lines(/\bre-?read\b[^.]*from trunk|git show origin\/main:skills/i), []);
    for (const playbook of ["autopilot-full", "autopilot-stack"]) {
      const text = parsed.get("p3-mode")!.files.find((file) => file.path === `playbooks/${playbook}.md`)!.content;
      assert.match(text, /schedule_task/, `${playbook} arms a tick`);
      assert.match(text, /p3-mode's Scheduled ticks prompt/, `${playbook} uses the cold-turn prompt`);
    }
  });

  it("never let autonomy or diversity override a configured or invalid role", () => {
    assert.deepEqual(
      lines(/different provider or model family|different model family|retry on a different model|one model per provider instance|Under a full-autonomy grant, run that role/),
      [],
    );
    const capabilityPicks = lines(/orchestrator_capabilities/).filter(
      (where) => !/^(p3-mode\/scripts\/.*|p3-mode\/SKILL\.md|setup-p3\/SKILL\.md|how\/SKILL\.md|why\/SKILL\.md):/.test(where),
    );
    assert.deepEqual(capabilityPicks, [], "only the router, its model command, setup, and catalog-for-resolve lines read capabilities");
    const mode = catalog.find((skill) => skill.name === "p3-mode")!.files.find((file) => file.path === "SKILL.md")!.content;
    const step6 = /\n6\. (.+)\n/.exec(mode.slice(mode.indexOf("## Model configuration")))![1]!;
    assert.match(step6, /never omit `target` to run it on this conversation's model instead/);
    assert.match(step6, /is not a model choice\. Only the user's explicit approval of a named replacement lets that role run/);
    const trail = catalog.find((skill) => skill.name === "show-me-your-work")!.files.find((file) => file.path === "SKILL.md")!.content;
    assert.match(trail, /on the `judgment and prose` role, resolved through `models\.resolve`/);
  });

  it("refresh the catalog for each task, dispatch wave, and rejected target", () => {
    const mode = catalog.find((skill) => skill.name === "p3-mode")!.files.find((file) => file.path === "SKILL.md")!.content;
    assert.match(mode, /1\. Call `orchestrator_capabilities` at the start of each task, before each dispatch wave .*, and again after `delegate_task` rejects a target\. Never reuse a catalog from an earlier task or wave\./);
    assert.doesNotMatch(mode, /once per conversation/i);
    const setup = catalog.find((skill) => skill.name === "setup-p3")!.files.find((file) => file.path === "SKILL.md")!.content;
    assert.match(setup, /Call `orchestrator_capabilities` again right before saving/);
  });
});
