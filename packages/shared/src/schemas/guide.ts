import { z } from 'zod';
import { TrackRoleSchema } from './midi.js';

export const StudioGuideStepSchema = z.object({
  id: z.string().min(1),
  trackRole: TrackRoleSchema,
  stockPlugin: z.string().min(1),
  presetPath: z.string().min(1),
  placementInstruction: z.string().min(1),
  mixTip: z.string().min(1),
  completed: z.boolean().default(false),
});
export type StudioGuideStep = z.infer<typeof StudioGuideStepSchema>;
