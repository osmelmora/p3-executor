/**
 * The p3 skills and how they install. `skills/` holds every skill exactly as it installs: an install copies
 * those directories, with their file modes, into a skills directory such as `~/.claude/skills`.
 *
 * Runs on Node's built-in type stripping, so it needs no dependencies and no `pnpm install`.
 */
import { createHash } from "node:crypto";
import { chmodSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const skillsDir = join(root, "skills");

export const entrySkill = "p3";
export const manifestName = ".p3-install.json";

/** One skill file. `path` is `<skill>/<path inside the skill>`. */
export interface SkillFile {
  readonly path: string;
  readonly content: string;
  readonly mode: number;
}

export interface Manifest {
  readonly version: string;
  readonly mode: "full" | "standalone";
  readonly upstream: string;
  readonly skills: readonly string[];
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

/** Every file under `skills/`. */
export const skillFiles = (): SkillFile[] =>
  walk(skillsDir)
    .filter((path) => !path.endsWith(".DS_Store"))
    .map((path) => ({
      path: relative(skillsDir, path).split(sep).join("/"),
      content: readFileSync(path, "utf8"),
      mode: statSync(path).mode & 0o777,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));

/** One parsed skill: its frontmatter `name` and `description`, and its files relative to its own directory. */
export interface Skill {
  readonly name: string;
  readonly description: string;
  readonly files: readonly { readonly path: string; readonly content: string }[];
}

/** One frontmatter value: a JSON-style quoted string, or a plain scalar that YAML reads unchanged. */
const scalar = (where: string, raw: string): string => {
  if (raw.startsWith('"')) return JSON.parse(raw) as string;
  if (/^[\s'\[\]{}>|*&!%#`@,?-]|: |:$| #/.test(raw)) throw new Error(`${where}: quote this value, YAML would not read it as plain text: ${raw.slice(0, 80)}`);
  return raw;
};

/** Parses every skill. A missing SKILL.md, or a `name` or `description` it cannot read, throws and names the skill. */
export const parseSkills = (files: readonly SkillFile[] = skillFiles()): ReadonlyMap<string, Skill> =>
  new Map(
    skillNames(files).map((directory) => {
      const own = files
        .filter((file) => file.path.startsWith(`${directory}/`))
        .map((file) => ({ path: file.path.slice(directory.length + 1), content: file.content }));
      const document = own.find((file) => file.path === "SKILL.md");
      const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(document?.content ?? "")?.[1];
      if (frontmatter === undefined) throw new Error(`skills/${directory}: no SKILL.md with frontmatter`);
      const field = (key: string): string => {
        const raw = new RegExp(`^${key}: (.+)$`, "m").exec(frontmatter)?.[1];
        if (raw === undefined) throw new Error(`skills/${directory}/SKILL.md: no "${key}" in the frontmatter`);
        return scalar(`skills/${directory}/SKILL.md ${key}`, raw);
      };
      return [directory, { name: field("name"), description: field("description"), files: own }];
    }),
  );

export const skillNames = (files: readonly SkillFile[]): string[] =>
  [...new Set(files.map((file) => file.path.split("/")[0]!))].sort();

const skillText = (files: readonly SkillFile[], skill: string): string =>
  files
    .filter((file) => file.path.startsWith(`${skill}/`) && file.path.endsWith(".md"))
    .map((file) => file.content)
    .join("\n");

/** Text that only works with the p3 router, its model command, or T3 delegation. */
export const routerDependent = /p3-mode|setup-p3|\$p3\b|\bmodels\.[a-z]+|\bP3_[A-Z]+|delegate_task/;

/** The skills a skill's text names in bold: `**how**`, or `**prove-it-works**` for `principle-prove-it-works`. */
export const namedSkills = (files: readonly SkillFile[], skill: string): string[] => {
  const names = new Set(skillNames(files));
  const found = new Set<string>();
  for (const match of skillText(files, skill).matchAll(/\*\*([a-z0-9-]+)\*\*/g)) {
    for (const name of [match[1]!, `principle-${match[1]}`]) if (names.has(name) && name !== skill) found.add(name);
  }
  return [...found].sort();
};

/**
 * Skills that work alone: no router, no delegation, and every skill they name is in the set
 * too. These install with nothing else set up.
 */
export const standaloneSkills = (files: readonly SkillFile[]): string[] => {
  const set = new Set(
    skillNames(files).filter((skill) => skill !== entrySkill && !routerDependent.test(skillText(files, skill))),
  );
  for (let changed = true; changed; ) {
    changed = false;
    for (const skill of set) {
      if (namedSkills(files, skill).some((name) => !set.has(name))) {
        set.delete(skill);
        changed = true;
      }
    }
  }
  return [...set].sort();
};

/** A short content hash of the files, so an agent can tell one install from the next. */
export const versionOf = (files: readonly SkillFile[]): string => {
  const hash = createHash("sha256");
  for (const file of files) hash.update(`${file.path}\0${file.content}\0`);
  return hash.digest("hex").slice(0, 12);
};

export interface Selection {
  readonly manifest: Manifest;
  readonly files: readonly SkillFile[];
}

export const select = (mode: Manifest["mode"], files: readonly SkillFile[] = skillFiles()): Selection => {
  const skills = mode === "full" ? skillNames(files) : standaloneSkills(files);
  const picked = files.filter((file) => skills.includes(file.path.split("/")[0]!));
  const upstream = (JSON.parse(readFileSync(join(root, "UPSTREAM.json"), "utf8")) as { commit: string }).commit;
  return { manifest: { version: versionOf(picked), mode, upstream, skills }, files: picked };
};

const exists = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

const validName = (name: unknown): name is string => typeof name === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name);

/** The manifest a previous install left in a skills directory, or undefined when there is none. */
export const readManifest = (dest: string): Manifest | undefined => {
  const path = join(dest, manifestName);
  if (!exists(path)) return undefined;
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Manifest;
  if (!Array.isArray(manifest.skills) || !manifest.skills.every(validName)) {
    throw new Error(`${path}: not a p3 install manifest`);
  }
  return manifest;
};

export interface InstallPlan {
  readonly dest: string;
  /** Skills in the selection that already exist in `dest` and that no earlier p3 install put there. */
  readonly conflicts: readonly string[];
  /** Skills an earlier p3 install put there that the selection no longer has. */
  readonly stale: readonly string[];
  readonly unchanged: boolean;
}

export const planInstall = (dest: string, selection: Selection): InstallPlan => {
  const previous = readManifest(dest);
  const owned = new Set(previous?.skills ?? []);
  const wanted = new Set(selection.manifest.skills);
  return {
    dest,
    conflicts: selection.manifest.skills.filter((name) => !owned.has(name) && exists(join(dest, name))),
    stale: [...owned].filter((name) => !wanted.has(name)),
    unchanged:
      previous?.version === selection.manifest.version &&
      previous.mode === selection.manifest.mode &&
      selection.manifest.skills.every((name) => exists(join(dest, name))),
  };
};

/**
 * Writes the selection into `dest`. Replaces only directories a p3 install owns, unless `force` is set.
 * Without `force`, a conflict throws before anything is written.
 */
export const install = (dest: string, selection: Selection, options: { force?: boolean } = {}): InstallPlan => {
  const plan = planInstall(dest, selection);
  if (plan.conflicts.length > 0 && !options.force) {
    throw new Error(`${dest}: not installed by p3, so left alone: ${plan.conflicts.join(", ")}`);
  }
  mkdirSync(dest, { recursive: true });
  for (const name of [...plan.stale, ...selection.manifest.skills]) rmSync(join(dest, name), { recursive: true, force: true });
  for (const file of selection.files) {
    const path = join(dest, ...file.path.split("/"));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, file.content);
    chmodSync(path, file.mode);
  }
  writeFileSync(join(dest, manifestName), `${JSON.stringify(selection.manifest, null, 2)}\n`);
  return plan;
};

/** Removes what the manifest in `dest` lists, and the manifest. Returns the removed skill names. */
export const uninstall = (dest: string): string[] => {
  const previous = readManifest(dest);
  if (previous === undefined) return [];
  for (const name of previous.skills) rmSync(join(dest, name), { recursive: true, force: true });
  rmSync(join(dest, manifestName));
  return [...previous.skills];
};
