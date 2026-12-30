import { MODE_CONFIGS } from "./config";

const BOARD_CODE_PREFIXES: Record<string, string> = { normal: "N", expert: "E" };

export interface BoardDetails {
  modeId: string;
  seed: number;
}

export function readBoardLink(search: string) {
  const params = new URLSearchParams(search);
  const [modeId, ...extraModes] = params.getAll("mode");
  const [seedText, ...extraSeeds] = params.getAll("seed");
  if (extraModes.length || extraSeeds.length) return;
  return readBoardDetails(modeId, seedText);
}

function readBoardDetails(modeId?: string, seedText?: string): BoardDetails | undefined {
  if (!modeId || !Object.prototype.hasOwnProperty.call(MODE_CONFIGS, modeId) || !seedText || /\D/.test(seedText)) {
    return undefined;
  }

  const seed = Number(seedText);
  return seed <= 0xffffffff ? { modeId, seed } : undefined;
}

export function createBoardCode(modeId: string, seed: number) {
  const digits = String(seed).padStart(10, "0");
  return `${BOARD_CODE_PREFIXES[modeId]}-${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function readBoardCode(code: string): BoardDetails | undefined {
  const match = /^([A-Z])\s*-?\s*(\d{5})\s*-?\s*(\d{5})$/i.exec(code.trim());
  if (!match) return;

  const [, prefix, first, second] = match;
  const modeId = Object.keys(BOARD_CODE_PREFIXES).find((mode) => BOARD_CODE_PREFIXES[mode] === prefix.toUpperCase());
  return readBoardDetails(modeId, first + second);
}

export function createBoardLink(pageUrl: string, modeId: string, seed: number) {
  const url = new URL(pageUrl);
  url.search = new URLSearchParams({ mode: modeId, seed: String(seed) }).toString();
  url.hash = "";
  return url.href;
}

export function createPracticeLink(pageUrl: string) {
  const url = new URL(pageUrl);
  url.search = "?play=practice";
  url.hash = "";
  return url.href;
}

export function clearBoardLink() {
  const url = new URL(window.location.href);
  if (url.searchParams.has("mode") || url.searchParams.has("seed")) {
    url.searchParams.delete("mode");
    url.searchParams.delete("seed");
    url.searchParams.set("play", "practice");
    window.history.replaceState(window.history.state, "", url);
  }
}
