import * as opencode from "./opencode.mjs";
import * as claudeCode from "./claude-code.mjs";
import * as cursor from "./cursor.mjs";
import * as geminiCli from "./gemini-cli.mjs";
import * as codex from "./codex.mjs";
import * as generic from "./generic.mjs";

/** Dedicated adapters first, generic last. */
export const ADAPTERS = Object.freeze([opencode, claudeCode, cursor, geminiCli, codex, generic]);
export const ADAPTER_IDS = Object.freeze(ADAPTERS.map((adapter) => adapter.id));

export function getAdapter(adapterId) {
  return ADAPTERS.find((adapter) => adapter.id === adapterId) ?? null;
}
