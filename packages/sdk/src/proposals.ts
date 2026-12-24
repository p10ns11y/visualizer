import { parse } from "@adaptate/core/result";
import { z } from "zod";

export type AgentProposal = {
  id: string;
  by: "agent";
  status: "pending";
  name: string;
  arguments: Record<string, unknown>;
  at: string;
};

const proposalSchema = z.strictObject({
  id: z.string().min(1).max(80),
  by: z.literal("agent"),
  status: z.literal("pending"),
  name: z.string().min(1).max(80),
  arguments: z.record(z.string(), z.unknown()),
  at: z.string().min(1).max(40),
});

export function admitAgentProposal(raw: unknown): AgentProposal | undefined {
  const parsed = parse(proposalSchema as never, raw);
  return parsed.ok ? (parsed.value as AgentProposal) : undefined;
}

export function pendingAgentProposal(
  id: string,
  name: string,
  args: Record<string, unknown>,
  at = new Date().toISOString(),
): AgentProposal {
  return { id, by: "agent", status: "pending", name, arguments: args, at };
}
