export interface Theme {
  id: string;
  name: string;
  sky: string;
  ink: string;
  accent: string;
  action: string;
  target: string;
  highlight: string;
  blocker: string;
  motif: "star" | "eyes" | "ornament" | "pumpkin";
  tinsel?: boolean;
}

export const themes: Theme[] = [
  {
    id: "hero", name: "Star Patrol", sky: "#193961", ink: "#080f24",
    accent: "#ffda62", action: "#c71e42", target: "#e51e40",
    highlight: "#ff8b72", blocker: "#1763ca", motif: "star",
  },
  {
    id: "villain", name: "Goblin Gang", sky: "#193b32", ink: "#081810",
    accent: "#c3ff74", action: "#7435b3", target: "#45b538",
    highlight: "#eeff91", blocker: "#813ccc", motif: "eyes",
  },
  {
    id: "festive", name: "Festive", sky: "#10433f", ink: "#041918",
    accent: "#ffe299", action: "#bc163d", target: "#cf0739",
    highlight: "#ffafa4", blocker: "#137faf", motif: "ornament", tinsel: true,
  },
  {
    id: "halloween", name: "Halloween", sky: "#382453", ink: "#110a20",
    accent: "#ffc063", action: "#9e3d08", target: "#ee6509",
    highlight: "#ffdf66", blocker: "#7948d6", motif: "pumpkin",
  },
];

const key = "plot-hero-theme";

export function loadTheme() {
  try {
    const id = localStorage.getItem(key);
    return themes.find(theme => theme.id === id) ?? themes[0];
  } catch {
    return themes[0];
  }
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(key, theme.id);
  } catch {
    // The selection still works for this session when storage is unavailable.
  }
}
