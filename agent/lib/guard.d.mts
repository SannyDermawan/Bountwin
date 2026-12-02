export declare const LIMITS: Readonly<{ issueChars: number; fileChars: number; files: number; contextChars: number; outputBytes: number }>;
export declare const FORBIDDEN: ReadonlyArray<{ re: RegExp; why: string }>;
export declare function clean(text: unknown, max: number): string;
export declare function untrusted(kind: string, text: unknown, max: number, attrs?: Record<string, string | number>): string;
export declare function contextFiles(files: Record<string, string>, limits?: typeof LIMITS): Record<string, string>;
export type AgentFile = { path?: unknown; content?: unknown };
export declare function validateTestOutput(
  answer: AgentFile | { files: AgentFile[] } | null | undefined,
  spec: { testPath: string; testName: string },
): { ok: boolean; reasons: string[]; file?: { path: string; content: string } };
