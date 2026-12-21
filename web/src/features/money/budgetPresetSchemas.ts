// Zod mirrors of the saved-budget DTOs in
// api/internal/adapter/http/budget_preset_handlers.go (budgetPresetDTO and
// the two responses that wrap it). A saved budget is a named set of caps and
// an income, kept apart from any month: loading one fills the Budget dialog,
// and nothing changes a month until that dialog is saved.
import { z } from "zod";

// expectedIncomeMinor is nullable, not optional: the Go field is a pointer,
// so "no income given" arrives as null, never as a missing key.
// categoryCount and totalMinor are worked out by the server from `lines`, so
// a list can show them without adding anything up here.
export const budgetPresetSchema = z.object({
  id: z.string(),
  name: z.string(),
  expectedIncomeMinor: z.number().int().nullable(),
  lines: z.array(z.object({ categoryId: z.string(), capMinor: z.number().int() })),
  categoryCount: z.number().int(),
  totalMinor: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BudgetPreset = z.infer<typeof budgetPresetSchema>;

// The body of both POST and PUT: a saved budget is always written whole.
export type BudgetPresetBody = {
  name: string;
  expectedIncomeMinor: number | null;
  lines: { categoryId: string; capMinor: number }[];
};

// GET /api/v1/budget-presets answers newest first; `presets` is always an
// array, never null.
export const budgetPresetListResponseSchema = z.object({
  presets: z.array(budgetPresetSchema),
});

// POST, PUT and PATCH each answer with the one saved budget as stored.
export const budgetPresetResponseSchema = z.object({
  preset: budgetPresetSchema,
});
