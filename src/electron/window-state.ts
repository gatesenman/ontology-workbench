import { z } from "zod";

export const windowStateSchema = z.object({
  x: z.number().int().finite(),
  y: z.number().int().finite(),
  width: z.number().int().min(1000).max(10000),
  height: z.number().int().min(700).max(10000),
  maximized: z.boolean(),
});
export type WindowState = z.infer<typeof windowStateSchema>;
type Area = { x: number; y: number; width: number; height: number };

export function restoreWindowState(input: unknown, areas: Area[]): WindowState | undefined {
  const parsed = windowStateSchema.safeParse(input);
  if (!parsed.success) return undefined;
  const state = parsed.data;
  const area = areas.find((a) =>
    state.x + state.width > a.x + 100 && state.x < a.x + a.width - 100 &&
    state.y >= a.y && state.y < a.y + a.height - 100,
  ) ?? areas[0];
  if (!area) return undefined;
  const width = Math.min(state.width, Math.max(1000, area.width));
  const height = Math.min(state.height, Math.max(700, area.height));
  return {
    x: Math.max(area.x, Math.min(state.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(state.y, area.y + area.height - height)),
    width, height, maximized: state.maximized,
  };
}
