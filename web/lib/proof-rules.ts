// Pure rules the server applies to proof evidence, kept free of I/O so they are unit-tested.

/**
 * A reproduction PR may add exactly the test file named in the terms and change nothing else, so a
 * reviewer (or an agent steered by a prompt injection) cannot ship production code through it.
 * Returns the reason it is refused, or null when it is acceptable.
 */
export function reproFilesProblem(files: readonly string[], testPath: string): string | null {
  const changed = [...new Set(files.map((f) => f.replace(/^\.\//, "")))].sort();
  if (changed.length === 1 && changed[0] === testPath) return null;
  if (!changed.length) return `A reproduction PR must add ${testPath}. It changes nothing.`;
  const others = changed.filter((f) => f !== testPath);
  if (others.length === changed.length) return `A reproduction PR must add ${testPath} and nothing else. It changes: ${others.join(", ")}`;
  return `A reproduction PR may only add ${testPath}. It also changes: ${others.join(", ")}`;
}
