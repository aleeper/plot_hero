import { Parser, type Expression } from "expr-eval";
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

type Instruction = { type: string; value: unknown };
type Operand = "constant" | "coordinate" | "trig function";
const CONSTANT_TRIG_ERROR = "In Normal, use a constant argument for trig, like cos(pi/6). Use Expert for trig with x or y in the argument.";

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

function compileExpression(source: string, mode: ModeConfig, solvedFor?: "x" | "y") {
  const expression = parser.parse(insertMultiplication(source));
  if (solvedFor && expression.variables().includes(solvedFor)) {
    throw new Error(`Solve for ${solvedFor} first. The right side of ${solvedFor} = … must be free of ${solvedFor}.`);
  }
  if (!mode.math.allowVariableTrig && usesTrig(source)) {
    const { tokens } = expression as Expression & { tokens: Instruction[] };
    checkTrigArguments(tokens);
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

function checkTrigArguments(tokens: Instruction[]): Operand {
  // expr-eval emits postfix instructions. Keep coordinate dependence with each
  // operand so trig checks only the expression passed to that call.
  const stack: Operand[] = [];
  let coordinateInStatement = false;
  for (const { type, value } of tokens) {
    if (type === "INUMBER") {
      stack.push("constant");
      continue;
    }
    if (type === "IVAR") {
      const name = String(value);
      stack.push(name === "x" || name === "y" ? "coordinate" : TRIG_FUNCTIONS.has(name) ? "trig function" : "constant");
      continue;
    }
    if (type === "IEXPR") {
      stack.push(checkTrigArguments(value as Instruction[]));
      continue;
    }
    if (type === "IENDSTATEMENT") {
      const operand = stack.pop();
      if (operand === "trig function") throw new Error(CONSTANT_TRIG_ERROR);
      coordinateInStatement ||= operand === "coordinate";
      continue;
    }

    const count = type === "IOP1" || type === "IMEMBER" ? 1
      : type === "IOP2" ? 2
      : type === "IFUNCALL" ? Number(value) + 1
      : type === "IARRAY" ? Number(value) : -1;
    if (count < 0 || stack.length < count) throw new Error(CONSTANT_TRIG_ERROR);

    const operands = stack.splice(stack.length - count);
    const trigOperator = type === "IOP1" && TRIG_FUNCTIONS.has(String(value));
    // Parenthesized function names, such as (sin)(pi/6), use IFUNCALL.
    const trigCall = type === "IFUNCALL" && operands[0] === "trig function";
    if (trigCall) operands.shift();
    const usesCoordinate = operands.includes("coordinate");
    if (operands.includes("trig function") || ((trigOperator || trigCall) && usesCoordinate)) {
      throw new Error(CONSTANT_TRIG_ERROR);
    }
    stack.push(usesCoordinate ? "coordinate" : "constant");
  }

  if (stack.includes("trig function")) throw new Error(CONSTANT_TRIG_ERROR);
  return coordinateInStatement || stack.includes("coordinate") ? "coordinate" : "constant";
}

function buildExplicitY(exprSource: string, normalizedInput: string, mode: ModeConfig): ParsedEquation {
  const { expression, evaluate: evaluateExpr } = compileExpression(exprSource, mode, "y");
  return {
    kind: "y",
    normalizedInput,
    classify: () => ({ family: equationFamily("y", expression), trig: usesTrig(normalizedInput) }),
    evaluate: (x, y) => y - evaluateExpr(x, y),
    solveForY: (x) => evaluateExpr(x, 0),
  };
}

function buildExplicitX(exprSource: string, normalizedInput: string, mode: ModeConfig): ParsedEquation {
  const { expression, evaluate: evaluateExpr } = compileExpression(exprSource, mode, "x");
  return {
    kind: "x",
    normalizedInput,
    classify: () => ({ family: equationFamily("x", expression), trig: usesTrig(normalizedInput) }),
    evaluate: (x, y) => x - evaluateExpr(x, y),
    solveForX: (y) => evaluateExpr(0, y),
  };
}

function buildImplicit(lhs: string, rhs: string, normalizedInput: string, mode: ModeConfig): ParsedEquation {
  const lhsExpr = compileExpression(lhs, mode);
  const rhsExpr = compileExpression(rhs, mode);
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
    return buildExplicitY(normalizedInput, `y = ${normalizedInput}`, mode);
  }

  const [lhsRaw, rhsRaw] = pieces;
  const lhs = lhsRaw.trim().toLowerCase();
  const rhs = rhsRaw.trim();

  validateIdentifiers(lhsRaw, mode);
  validateIdentifiers(rhsRaw, mode);

  if (lhs === "y") {
    return buildExplicitY(rhs, normalizedInput, mode);
  }

  if (lhs === "x") {
    if (!mode.math.allowVertical) {
      throw new Error("Vertical equations are disabled for this mode.");
    }
    return buildExplicitX(rhs, normalizedInput, mode);
  }

  if (!mode.math.allowImplicit) {
    throw new Error("Implicit equations are disabled for this mode.");
  }

  return buildImplicit(lhsRaw, rhsRaw, normalizedInput, mode);
}
