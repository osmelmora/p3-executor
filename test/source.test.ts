import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { root, skillFiles, skillsDir, type SkillFile } from "../scripts/skills.ts";

const allowedExtension = /\.(ts|json|md|tsv|sh|mjs|tla|cfg|mmd|lean)$/;
const extensionless = new Set(["statechart/scripts/statechart"]);
const secretPatterns: readonly [string, RegExp][] = [
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ["OpenAI-style key", /\bsk-[A-Za-z0-9_-]{20,}\b/],
  ["Anthropic key", /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
];

/** What must not reach a user's skills directory. Each violation names the file and the rule. */
const audit = (files: readonly Pick<SkillFile, "path" | "content">[]): string[] =>
  files.flatMap(({ path, content }) => {
    const violations: string[] = [];
    if (!extensionless.has(path) && !allowedExtension.test(path)) violations.push(`${path}: unexpected file type`);
    if (/(^|\/)(node_modules|\.git|dist|build|coverage|test|tests|__tests__)\/|\.(test|spec)\.ts$|(^|\/)\.env/.test(path)) violations.push(`${path}: development artifact`);
    if (/(^|\/)(package-lock\.json|bun\.lockb?|yarn\.lock|pnpm-lock\.yaml|tsconfig\.json)$/.test(path)) violations.push(`${path}: lockfile or build config`);
    for (const [label, pattern] of secretPatterns) if (pattern.test(content)) violations.push(`${path}: looks like it contains a ${label}`);
    return violations;
  });

describe("source", () => {
  it("holds only skill files, all valid UTF-8, with no development artifacts or secrets", () => {
    const files = skillFiles();
    assert.deepEqual(audit(files), []);
    for (const file of files) {
      assert.ok(Buffer.from(file.content, "utf8").equals(readFileSync(join(skillsDir, file.path))), `${file.path} is valid UTF-8`);
    }
  });

  it("flags development artifacts, unexpected files, and secrets", () => {
    const violations = audit([
      { path: "p3-mode/scripts/lib/model-config.test.ts", content: "x" },
      { path: "how/photo.png", content: "x" },
      { path: "how/.env.json", content: "x" },
      { path: "how/tsconfig.json", content: "{}" },
      { path: "how/settings.ts", content: `const token = "ghp_${"a".repeat(36)}";` },
    ]);
    assert.deepEqual(violations, [
      "p3-mode/scripts/lib/model-config.test.ts: development artifact",
      "how/photo.png: unexpected file type",
      "how/.env.json: development artifact",
      "how/tsconfig.json: lockfile or build config",
      "how/settings.ts: looks like it contains a GitHub token",
    ]);
  });

  it("names one pstack pin everywhere, and maps upstream paths to files that exist", () => {
    const upstream = JSON.parse(readFileSync(join(root, "UPSTREAM.json"), "utf8")) as { commit: string; pathMap: Record<string, string> };
    assert.match(upstream.commit, /^[0-9a-f]{40}$/);
    for (const file of ["NOTICE.md", "README.md"]) {
      assert.ok(readFileSync(join(root, file), "utf8").includes(upstream.commit), `${file} names ${upstream.commit}`);
    }
    for (const local of Object.values(upstream.pathMap)) assert.ok(existsSync(join(root, local)), `UPSTREAM.json maps to ${local}`);
    assert.ok(existsSync(join(root, "LICENSE")));
  });
});
