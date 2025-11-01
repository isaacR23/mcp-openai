import { z } from "@zod/zod";

// ============================================================================
// INCOMING SCHEMA (What ChatGPT sends to the server)
// ============================================================================

export const incomingSchema = z.object({
  jsonrpc: z.literal("2.0"),
  method: z.string(),
  id: z.union([z.string(), z.number(), z.null()]).optional(), // Optional for notifications
  params: z.record(z.string(), z.unknown()).optional(),
});

export type IncomingRequest = z.infer<typeof incomingSchema>;

// ============================================================================
// OUTGOING SCHEMA (What ChatGPT expects from the server)
// ============================================================================

export const outgoingSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  result: z.unknown().optional(),
  error: z.object({
    code: z.number(),
    message: z.string(),
    data: z.unknown().optional(),
  }).optional(),
});

export type OutgoingResponse = z.infer<typeof outgoingSchema>;
