import { MODE_CONFIGS } from "./config";

export function readBoardLink(search: string) {
  const params = new URLSearchParams(search);
  const [modeId, ...extraModes] = params.getAll("mode");
  const [seedText, ...extraSeeds] = params.getAll("seed");
  if (
    !modeId ||
    !Object.prototype.hasOwnProperty.call(MODE_CONFIGS, modeId) ||
    extraModes.length > 0 ||
    !seedText ||
    /\D/.test(seedText) ||
    extraSeeds.length > 0
  ) {
    return undefined;
  }

  const seed = Number(seedText);
  return seed <= 0xffffffff ? { modeId, seed } : undefined;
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
