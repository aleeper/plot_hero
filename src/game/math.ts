import { Parser } from "expr-eval";
import { MODE_CONFIGS } from "./config";
import { equationFamily } from "./equation-family";
import type { ModeConfig, ParsedEquation } from "./types";

const SCALAR_IDENTIFIERS = new Set(["x", "y", "pi", "e"]);
const FUNCTION_NAMES = new Set([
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

    if (!SCALAR_IDENTIFIERS.has(lower) && !FUNCTION_NAMES.has(lower)) {
      if (/^[xy]{2,}$/.test(lower)) {
        throw new Error(`Use * to multiply variables. Did you mean "${[...lower].join("*")}"?`);
      }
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

function insertMultiplication(source: string) {
  // Keep numbers, identifiers, strings, and comments intact while finding adjacent factors.
  const tokens = /(?<number>0x[0-9a-f]+|0b[01]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|[a-z_][a-z0-9_]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\S/g;
  let result = "";
  let end = 0;
  let endsFactor = false;
  let endsFunctionName = false;

  for (const match of source.matchAll(tokens)) {
    const token = match[0];
    if (token.startsWith("/*")) continue;

    const startsFactor = token === "(" || SCALAR_IDENTIFIERS.has(token) || FUNCTION_NAMES.has(token);
    result += source.slice(end, match.index);
    if (endsFactor && startsFactor) result += "*";
    result += token;
    end = match.index + token.length;

    // A parenthesized function name can still be called, as in (sin)(x).
    endsFunctionName = FUNCTION_NAMES.has(token) || (token === ")" && endsFunctionName);
    endsFactor = Boolean(match.groups?.number) || SCALAR_IDENTIFIERS.has(token) || (token === ")" && !endsFunctionName);
  }

  return result + source.slice(end);
}

function compileExpression(source: string, solvedFor?: "x" | "y") {
  const expression = parser.parse(insertMultiplication(source));
  if (solvedFor && expression.variables().includes(solvedFor)) {
    throw new Error(`Solve for ${solvedFor} first. The right side of ${solvedFor} = … must be free of ${solvedFor}.`);
  }

  function evaluate(x: number, y: number) {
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
  }
  return { expression, evaluate };
}

function usesTrig(input: string) {
  return (input.match(/[a-z_][a-z0-9_]*/g) ?? []).some((identifier) => TRIG_FUNCTIONS.has(identifier));
}

function buildExplicitY(exprSource: string, normalizedInput: string): ParsedEquation {
  const { expression, evaluate: evaluateExpr } = compileExpression(exprSource, "y");
  return {
    kind: "y",
    normalizedInput,
    classify: () => ({ family: equationFamily("y", expression), trig: usesTrig(normalizedInput) }),
    evaluate: (x, y) => y - evaluateExpr(x, y),
    solveForY: (x) => evaluateExpr(x, 0),
  };
}

function buildExplicitX(exprSource: string, normalizedInput: string): ParsedEquation {
  const { expression, evaluate: evaluateExpr } = compileExpression(exprSource, "x");
  return {
    kind: "x",
    normalizedInput,
    classify: () => ({ family: equationFamily("x", expression), trig: usesTrig(normalizedInput) }),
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
    classify: () => ({
      family: equationFamily("implicit", lhsExpr.expression, rhsExpr.expression),
      trig: usesTrig(normalizedInput),
    }),
    evaluate: (x, y) => lhsExpr.evaluate(x, y) - rhsExpr.evaluate(x, y),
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
