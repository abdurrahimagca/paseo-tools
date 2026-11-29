import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export type Point = [number, number];
const coordinate = z.number().int().min(0).max(512);
export const saveSketchRpc = defineRpc({
  name: "chat.save-mobile-sketch",
  input: z.object({
    workspaceId: z.string().min(1),
    strokes: z.array(z.array(z.tuple([coordinate, coordinate])).min(1)).min(1)
      .refine(lines => lines.reduce((total, line) => total + line.length, 0) <= 50000),
  }),
  output: z.object({ path: z.string() }),
});

export function strokeSvg(lines: Point[][]) {
  const paths = lines.map(points => points.length === 1
    ? `<circle cx="${points[0][0]}" cy="${points[0][1]}" r="1.75"/>`
    : `<path d="M${points.join(" ")}" fill="none" stroke="black" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${paths.join("")}</svg>`;
}
