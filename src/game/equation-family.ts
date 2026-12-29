import type { Expression, Values } from "expr-eval";
import type { EquationFamily } from "./analytics-contract.ts";

interface Instruction {
  type: string;
  value: unknown;
}

interface Term {
  degree: number;
  constant?: number;
}

function binaryDegree(operator: unknown, left: Term, right: Term) {
  switch (operator) {
    case "+":
    case "-":
      return Math.max(left.degree, right.degree);
    case "*":
      return left.degree + right.degree;
    case "/":
      return right.constant !== undefined && right.constant !== 0 ? left.degree : undefined;
    case "^":
      return right.constant !== undefined && Number.isInteger(right.constant) && right.constant >= 0
        ? left.degree * right.constant
        : undefined;
  }
}

function polynomialDegree(expression: Expression, values: Values) {
  // expr-eval emits postfix instructions. Fold constants first and recognize
  // only operators that establish polynomial degree.
  const simplified = expression.simplify(values) as Expression & { tokens?: Instruction[] };
  const stack: Term[] = [];
  for (const { type, value } of simplified.tokens ?? []) {
    if (type === "INUMBER" && typeof value === "number" && Number.isFinite(value)) {
      stack.push({ degree: 0, constant: value });
    } else if (type === "IVAR" && (value === "x" || value === "y")) {
      stack.push({ degree: 1 });
    } else if (type === "IOP1" && (value === "+" || value === "-") && stack.length) {
      continue;
    } else if (type === "IOP2" && stack.length >= 2) {
      const right = stack.pop()!;
      const left = stack.pop()!;
      const degree = binaryDegree(value, left, right);
      if (degree === undefined) return undefined;
      stack.push({ degree });
    } else {
      return undefined;
    }
  }
  return stack.length === 1 ? stack[0].degree : undefined;
}

export function equationFamily(
  kind: "x" | "y" | "implicit",
  expression: Expression,
  right?: Expression,
): EquationFamily {
  const constants = { pi: Math.PI, e: Math.E };
  // Explicit plotting evaluates the solved coordinate at zero on the RHS.
  const values = kind === "implicit" ? constants : { ...constants, [kind]: 0 };

  try {
    const degree = polynomialDegree(expression, values);
    if (kind === "implicit" && right) {
      const otherDegree = polynomialDegree(right, values);
      return degree !== undefined && otherDegree !== undefined && Math.max(degree, otherDegree) === 1
        ? "line"
        : "implicit";
    }
    if (degree === undefined) return "other";
    if (degree === 0) return kind === "x" ? "line" : "constant";
    if (degree === 1) return "line";
    if (degree === 2) return "quadratic";
    return "higher_polynomial";
  } catch {
    // Analytics must stay independent of the plotter.
    return kind === "implicit" ? "implicit" : "other";
  }
}
