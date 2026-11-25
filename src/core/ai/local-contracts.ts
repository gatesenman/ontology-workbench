import { z } from "zod";
export const localStateSchema = z.object({
  state: z.enum(["checking", "idle", "starting", "running", "error"]),
  model: z.string(),
  engine: z.string(),
  detail: z.string(),
  errorCode: z.string(),
});
export type LocalState = z.infer<typeof localStateSchema>;
