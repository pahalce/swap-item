import type { Evidence } from "../harness/evidence.ts";

export type Verdict = { outcome: "pass" | "fail" | "not-exercised"; reason: string };

export type Grader = (evidence: Evidence) => Verdict | Promise<Verdict>;

export const pass = (reason: string): Verdict => ({ outcome: "pass", reason });
export const fail = (reason: string): Verdict => ({ outcome: "fail", reason });
export const notExercised = (reason: string): Verdict => ({ outcome: "not-exercised", reason });
