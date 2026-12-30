// Same unions as the runner's decision layer (packages/runner/src/events.ts): which layer decided, and how.
export type Verdict = "allow" | "reject" | "ask";
export type Lane = "rule" | "si" | "human";
