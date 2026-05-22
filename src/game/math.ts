import { Parser } from "expr-eval";
import { MODE_CONFIGS } from "./config";
import type { ModeConfig, ParsedEquation } from "./types";

const BASE_FUNCTIONS = new Set([
  "x",
  "y",
  "pi",
  "e",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "log",
  "ln",
  "exp",
  "sqrt",
  "abs",
]);

const TRIG_FUNCTIONS = new Set(["sin", "cos", "tan", "asin", "acos", "atan"]);
const LOG_FUNCTIONS = new Set(["log", "ln"]);
const EXP_FUNCTIONS = new Set(["exp"]);
const ROOT_FUNCTIONS = new Set(["sqrt"]);
const ABS_FUNCTIONS = new Set(["abs"]);

const parser = new Parser({
  operators: {
    add: true,
    concatenate: false,
    conditional: false,
    divide: true,
    factorial: false,
    logical: false,
    multiply: true,
    power: true,
    remainder: false,
    subtract: true,
  },
});

function normalizeInput(input: string) {
  return input
    .trim()
    .replace(/\s+/g, " ")
    .replace(/π/gi, "pi")
    .replace(/≤|≥/g, "=")
    .replace(/[A-Za-z_][A-Za-z0-9_]*/g, (identifier) => identifier.toLowerCase());
}

function validateIdentifiers(expression: string, mode: ModeConfig) {
  const identifiers = expression.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];

  for (const identifier of identifiers) {
    const lower = identifier.toLowerCase();

    if (!BASE_FUNCTIONS.has(lower)) {
      throw new Error(`Unsupported identifier "${identifier}".`);
    }

    if (TRIG_FUNCTIONS.has(lower) && !mode.math.allowTrig) {
      throw new Error("Trig functions are only allowed in expert mode.");
    }

    if (LOG_FUNCTIONS.has(lower) && !mode.math.allowLog) {
      throw new Error("Logarithms are disabled for this mode.");
    }

    if (EXP_FUNCTIONS.has(lower) && !mode.math.allowExp) {
      throw new Error("Exponentials are disabled for this mode.");
    }

    if (ROOT_FUNCTIONS.has(lower) && !mode.math.allowRoots) {
      throw new Error("Roots are disabled for this mode.");
    }

    if (ABS_FUNCTIONS.has(lower) && !mode.math.allowAbs) {
      throw new Error("Absolute values are disabled for this mode.");
    }
  }
}

function compileExpression(source: string) {
  const expression = parser.parse(source);

  return (x: number, y: number) => {
    const value = expression.evaluate({
      x,
      y,
      pi: Math.PI,
      e: Math.E,
    });

    if (typeof value !== "number" || !Number.isFinite(value)) {
      return Number.NaN;
    }

    return value;
  };
}

function buildExplicitY(exprSource: string, normalizedInput: string): ParsedEquation {
  const evaluateExpr = compileExpression(exprSource);
  return {
    kind: "y",
    normalizedInput,
    evaluate: (x, y) => y - evaluateExpr(x, y),
    solveForY: (x) => evaluateExpr(x, 0),
  };
}

function buildExplicitX(exprSource: string, normalizedInput: string): ParsedEquation {
  const evaluateExpr = compileExpression(exprSource);
  return {
    kind: "x",
    normalizedInput,
    evaluate: (x, y) => x - evaluateExpr(x, y),
    solveForX: (y) => evaluateExpr(0, y),
  };
}

function buildImplicit(lhs: string, rhs: string, normalizedInput: string): ParsedEquation {
  const lhsExpr = compileExpression(lhs);
  const rhsExpr = compileExpression(rhs);
  return {
    kind: "implicit",
    normalizedInput,
    evaluate: (x, y) => lhsExpr(x, y) - rhsExpr(x, y),
  };
}

export function parseEquation(input: string, modeId: string): ParsedEquation {
  const mode = MODE_CONFIGS[modeId];
  const normalizedInput = normalizeInput(input);

  if (!normalizedInput) {
    throw new Error("Enter an equation first.");
  }

  const pieces = normalizedInput.split("=");
  if (pieces.length > 2) {
    throw new Error("Use a single equals sign in the equation.");
  }

  if (pieces.length === 1) {
    validateIdentifiers(normalizedInput, mode);
    return buildExplicitY(normalizedInput, `y = ${normalizedInput}`);
  }

  const [lhsRaw, rhsRaw] = pieces;
  const lhs = lhsRaw.trim().toLowerCase();
  const rhs = rhsRaw.trim();

  validateIdentifiers(lhsRaw, mode);
  validateIdentifiers(rhsRaw, mode);

  if (lhs === "y") {
    return buildExplicitY(rhs, normalizedInput);
  }

  if (lhs === "x") {
    if (!mode.math.allowVertical) {
      throw new Error("Vertical equations are disabled for this mode.");
    }
    return buildExplicitX(rhs, normalizedInput);
  }

  if (!mode.math.allowImplicit) {
    throw new Error("Implicit equations are disabled for this mode.");
  }

  return buildImplicit(lhsRaw, rhsRaw, normalizedInput);
}
