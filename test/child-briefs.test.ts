import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditBrief, type Brief, fileText, loadSkills, parentOwned, principleNames, templateBody, walkthroughBriefs } from "../scripts/child-briefs.ts";

const partNames = (brief: Brief) => brief.parts.map((part) => (part.file === "SKILL.md" ? part.skill : `${part.skill}/${part.file}`));

describe("briefs for a child with no Executor tools", async () => {
  const skills = await loadSkills();
  const briefs = walkthroughBriefs(skills);
  const brief = (id: string) => briefs.find((entry) => entry.id === id)!;

  it("keep every workflow skill with the parent", () => {
    assert.deepEqual([...parentOwned(skills)].sort(), [
      "arena",
      "automate-me",
      "blast-radius",
      "create-verification-skill",
      "figure-it-out",
      "how",
      "interrogate",
      "maintain-verification-skill",
      "make-bot-ui",
      "no-comments",
      "no-prose",
      "p3-help",
      "p3-mode",
      "recall",
      "setup-p3",
      "show-me-your-work",
      "swarm",
    ]);
  });

  it("are closed: every skill or file they name is pasted or kept by the parent, and no sentence asks for a read the child cannot do", () => {
    for (const entry of briefs) {
      const audit = auditBrief(entry, skills);
      assert.deepEqual(audit.missing, [], `${entry.id} names something it neither pastes nor leaves to the parent`);
      assert.deepEqual(audit.unavailableReads, [], `${entry.id} asks the child to read something it lacks`);
    }
  });

  it("give a code worker worker.md, the leaf contract, and the transitive text of the skills it uses, without p3-mode", () => {
    const worker = brief("code-worker");
    assert.deepEqual(partNames(worker), [
      "p3-mode/worker.md",
      "p3-agent",
      "principle-fix-root-causes",
      "principle-test-behavior-not-implementation",
      "principle-prove-it-works",
      "principle-model-the-domain",
      "typescript-best-practices",
      "tdd",
      "principle-type-system-discipline",
      "principle-boundary-discipline",
      "typescript-best-practices/references/patterns.md",
    ]);
    assert.deepEqual(auditBrief(worker, skills).keptByParent, [
      "arena",
      "how",
      "interrogate",
      "no-comments",
      "p3-mode",
      "setup-p3",
      "show-me-your-work",
      "swarm",
    ]);
  });

  it("attach only files the template header or its dispatching skill tells the parent to attach", () => {
    const dispatcher: Record<string, string> = { "no-comments": "no-comments" };
    for (const entry of briefs.filter((candidate) => candidate.kind === "template")) {
      const [template, ...attachments] = entry.parts;
      const header = fileText(skills, template!.skill, template!.file).replace(templateBody(fileText(skills, template!.skill, template!.file)), "");
      const instructions = header + fileText(skills, dispatcher[template!.skill]!, "SKILL.md");
      for (const part of attachments.filter((candidate) => candidate.file !== "SKILL.md")) {
        assert.ok(instructions.includes(part.file), `${entry.id}: ${part.file} is named where the parent builds the brief`);
      }
    }
  });

  it("catch the round-2 gap: a principle named inside a list, or one that is not bundled, that the brief does not paste", () => {
    assert.deepEqual(principleNames("per the **a** and **b** principle skills, and the **c**, **d**, and **e** principle skills"), [
      "principle-a",
      "principle-b",
      "principle-c",
      "principle-d",
      "principle-e",
    ]);
    const worker = brief("code-worker");
    const withoutRootCauses: Brief = {
      ...worker,
      parentWritten: `${worker.parentWritten}\n\nFix the fault directly per the **fix-root-causes** principle skill.`,
      parts: worker.parts.filter((part) => part.skill !== "principle-fix-root-causes"),
    };
    assert.deepEqual(auditBrief(withoutRootCauses, skills).missing, ["principle-fix-root-causes"]);
    const misnamed: Brief = { ...worker, parentWritten: `${worker.parentWritten}\n\nKeep it small, per the **fix-root-causes** and **lazyness-protocol** principle skills.` };
    assert.deepEqual(auditBrief(misnamed, skills).missing, ["principle-lazyness-protocol"]);
  });

  it("catch the round-1 failure: a worker told to read a skill its brief does not carry", () => {
    const worker = brief("code-worker");
    const regressed: Brief = {
      ...worker,
      parts: [{ ...worker.parts[0]!, text: "Read the **p3-mode** skill in full before doing any work." }, ...worker.parts.slice(1)],
    };
    assert.deepEqual(auditBrief(regressed, skills).unavailableReads, ["Read the **p3-mode** skill in full before doing any work."]);
  });
});

describe("the leaf contract", async () => {
  const skills = await loadSkills();
  const agent = fileText(skills, "p3-agent");
  const mode = fileText(skills, "p3-mode");
  const workerRules = fileText(skills, "p3-mode", "worker.md");

  it("makes the worker a leaf that asks the parent instead of delegating or fetching", () => {
    assert.match(agent, /You are a leaf\./);
    assert.match(agent, /Never call `delegate_task`, `schedule_task`, or `t3_thread_launch`, and never pick a model/);
    assert.match(agent, /Run only the skills whose text your brief pastes\./);
    assert.match(agent, /`P3_NEEDS`/);
    assert.doesNotMatch(agent, /Read the \*\*p3-mode\*\* skill/);
    assert.doesNotMatch(agent, /omit `target`/);
  });

  it("ships worker.md with operator rules pasted rather than read from disk", () => {
    assert.match(workerRules, /You are working for the operator\./);
    assert.match(workerRules, /paste this file at the top of its brief/);
    assert.doesNotMatch(workerRules, /Read <path>\/worker\.md/);
  });

  it("is what p3-mode's Skill delivery tells the parent to open every leaf brief with, under every delivery mode", () => {
    assert.match(mode, /\*\*Leaf briefs\.\*\* Open with `worker\.md` and the text of the \*\*p3-agent\*\* skill\./);
    assert.match(mode, /A leaf brief always carries text, whatever the child's provider, so it never needs Executor\./);
    assert.doesNotMatch(mode, /this file's Non-negotiables, Principles, Autonomy, Writing the reply, and Comments sections/);
  });
});
