export declare const SYSTEM_PROMPT: string;
export type PromptContext = {
  repo: string;
  base: string;
  issueNo: number;
  issueTitle?: string;
  issueBody?: string;
  criteria?: string;
  testPath: string;
  testName: string;
  expectedFailure: string;
  files?: Record<string, string>;
};
export declare function buildMessages(ctx: PromptContext, feedback?: string | null): { role: "system" | "user"; content: string }[];
