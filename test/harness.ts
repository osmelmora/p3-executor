import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileStore } from "../skills/p3-mode/scripts/file-store.ts";
import { readModels, resolveModels, writeModels, type ReadInput, type ResolveInput, type WriteInput } from "../skills/p3-mode/scripts/lib/service.ts";

export type Reply = { ok: true; value: unknown } | { ok: false; error: Record<string, unknown> };
type StoredFile = { version: 1; clock: number; scopes: Record<string, { revision: number; updatedAt: number; config: unknown }> };

const operations = {
  "models.read": (store: ReturnType<typeof fileStore>, input: unknown) => readModels(store, input as ReadInput),
  "models.write": (store: ReturnType<typeof fileStore>, input: unknown) => writeModels(store, input as WriteInput),
  "models.resolve": (store: ReturnType<typeof fileStore>, input: unknown) => resolveModels(store, input as ResolveInput),
};
const throughJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** The model operations over a fresh choices file, with input and output passed through JSON as the command does. */
export const modelChoices = () => {
  const file = join(mkdtempSync(join(tmpdir(), "p3-models-")), "models.json");
  const store = fileStore(file);
  const stored = (): StoredFile => {
    try {
      return JSON.parse(readFileSync(file, "utf8")) as StoredFile;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, clock: 0, scopes: {} };
      throw error;
    }
  };
  return {
    file,
    /** The saved scopes, keyed as stored. */
    scopes: () => stored().scopes,
    /** Puts a global document in the file as an earlier version would have left it. */
    putGlobal: (config: unknown) => {
      const { clock, scopes } = stored();
      const next: StoredFile = { version: 1, clock: Math.max(clock, 1), scopes: { ...scopes, global: { revision: 1, updatedAt: 0, config } } };
      writeFileSync(file, JSON.stringify(next));
    },
    call: async (operation: keyof typeof operations, input: unknown): Promise<Reply> => {
      try {
        return { ok: true, value: throughJson(operations[operation](store, throughJson(input))) };
      } catch (error) {
        const failure = error as Error;
        return { ok: false, error: { ...failure, message: failure.message } };
      }
    },
  };
};

type OptionFixture = {
  id: string;
  label: string;
  type: string;
  options?: { id: string; label: string; isDefault?: boolean; description?: string }[];
  [extra: string]: unknown;
};
export interface CatalogFixture {
  inheritedProviderInstanceId: string;
  inheritedModel: string;
  providers: {
    providerInstanceId: string;
    canRunChildTask: boolean;
    canRunCrossProviderChildTask: boolean;
    constraints: string[];
    models: { id: string; label: string; options?: OptionFixture[] }[];
    [extra: string]: unknown;
  }[];
  [extra: string]: unknown;
}

/** The live catalog shape orchestrator_capabilities returned on 2026-10-10, trimmed to what tests need. */
export const liveCatalog = (): CatalogFixture => ({
  parentThreadId: "thread:example",
  inheritedProviderInstanceId: "claudeAgent",
  inheritedModel: "claude-opus-5-5",
  runtimeMode: "full-access",
  providers: [
    {
      providerInstanceId: "codex",
      driverKind: "codex",
      displayName: "Codex",
      models: [
        {
          id: "gpt-6.1-sol",
          label: "GPT-6.1-Sol",
          options: [
            {
              id: "reasoningEffort",
              label: "Reasoning",
              type: "select",
              options: ["low", "medium", "high", "xhigh", "max", "ultra"].map((value) => ({
                id: value,
                label: value,
                ...(value === "low" ? { isDefault: true } : {}),
              })),
              currentValue: "low",
            },
            {
              id: "serviceTier",
              label: "Service Tier",
              type: "select",
              options: [
                { id: "default", label: "Standard", isDefault: true },
                { id: "priority", label: "Fast", description: "2x speed, increased usage" },
              ],
            },
          ],
        },
        {
          id: "gpt-6-luna",
          label: "GPT-6-Luna",
          options: [
            {
              id: "reasoningEffort",
              label: "Reasoning",
              type: "select",
              options: ["low", "medium", "high", "xhigh", "max"].map((value) => ({ id: value, label: value })),
            },
          ],
        },
      ],
      canRunChildTask: true,
      canRunCrossProviderChildTask: true,
      constraints: [],
    },
    {
      providerInstanceId: "claudeAgent",
      driverKind: "claudeAgent",
      displayName: "Claude",
      models: [
        {
          id: "claude-opus-5-5",
          label: "Claude Opus 5.5",
          options: [
            {
              id: "effort",
              label: "Reasoning",
              type: "select",
              options: ["low", "medium", "high", "xhigh", "max", "ultracode", "ultrathink"].map((value) => ({
                id: value,
                label: value,
              })),
              promptInjectedValues: ["ultrathink"],
            },
            { id: "fastMode", label: "Fast Mode", type: "boolean" },
          ],
        },
        {
          id: "claude-haiku-4-5",
          label: "Claude Haiku 4.5",
          options: [{ id: "thinking", label: "Thinking", type: "boolean" }],
        },
      ],
      canRunChildTask: true,
      canRunCrossProviderChildTask: true,
      constraints: [],
    },
    {
      providerInstanceId: "grok",
      driverKind: "grok",
      displayName: "Grok",
      models: [{ id: "grok-build", label: "Grok Build", options: [] }],
      canRunChildTask: false,
      canRunCrossProviderChildTask: false,
      constraints: ["Provider instance is disabled.", "Grok is disabled in T3 Code settings."],
    },
  ],
  features: { appOwnedSubagents: true },
});
