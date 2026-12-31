// Fetch and write the household's own templates: the named sets of caps a
// person can use for any month. The API and this file call them budget
// presets; the Templates dialog calls them templates. Built on TanStack Query,
// the same house pattern useBudget.ts and useGoals.ts use.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, fetchAndParse } from "../../api/client";
import {
  budgetPresetListResponseSchema,
  budgetPresetResponseSchema,
  type BudgetPreset,
  type BudgetPresetBody,
} from "./budgetPresetSchemas";

export const budgetPresetsQueryKey = () => ["budget-presets"] as const;

function presetPath(id: string) {
  return `/api/v1/budget-presets/${encodeURIComponent(id)}`;
}

// useBudgetPresets lists the saved budgets, newest first, and exposes the four
// writes on them. Each write invalidates budgetPresetsQueryKey() and nothing
// else: a saved budget is separate from every month, so writing one never
// changes a month's caps or the category list. A refusal (409
// BUDGET_PRESET_NAME_TAKEN, 422 BUDGET_PRESET_NAME_REQUIRED, 409
// LIMIT_REACHED) is left as the ApiError apiFetch throws, for the caller to
// show.
export function useBudgetPresets(): {
  presets: BudgetPreset[];
  isLoading: boolean;
  isError: boolean;
  create(body: BudgetPresetBody): Promise<BudgetPreset>;
  replace(id: string, body: BudgetPresetBody): Promise<BudgetPreset>;
  rename(id: string, name: string): Promise<BudgetPreset>;
  remove(id: string): Promise<void>;
  // Asks for the list again, for a Try again button.
  reload(): void;
  // The list as the server has it now, not the copy kept for a while. Throws
  // when it cannot be read.
  readLatest(): Promise<BudgetPreset[]>;
} {
  const queryClient = useQueryClient();
  // Returned from each onSettled so a caller's `await` waits for the refetch.
  // onSettled, not onSuccess: a refusal such as "not found" or "that name is
  // taken" means this browser's list is behind the server's.
  const invalidatePresets = () => queryClient.invalidateQueries({ queryKey: budgetPresetsQueryKey() });

  const query = useQuery({
    queryKey: budgetPresetsQueryKey(),
    queryFn: async () => (await fetchAndParse(budgetPresetListResponseSchema, "/api/v1/budget-presets")).presets,
  });

  const createMutation = useMutation({
    mutationFn: async (body: BudgetPresetBody) =>
      (
        await fetchAndParse(budgetPresetResponseSchema, "/api/v1/budget-presets", {
          method: "POST",
          body: JSON.stringify(body),
        })
      ).preset,
    onSettled: invalidatePresets,
  });

  const replaceMutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: BudgetPresetBody }) =>
      (
        await fetchAndParse(budgetPresetResponseSchema, presetPath(id), {
          method: "PUT",
          body: JSON.stringify(body),
        })
      ).preset,
    onSettled: invalidatePresets,
  });

  // PATCH carries only the name, so a rename can never touch the caps.
  const renameMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) =>
      (
        await fetchAndParse(budgetPresetResponseSchema, presetPath(id), {
          method: "PATCH",
          body: JSON.stringify({ name }),
        })
      ).preset,
    onSettled: invalidatePresets,
  });

  // DELETE answers 204 with no body, so there is nothing to parse.
  const removeMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch<unknown>(presetPath(id), { method: "DELETE" });
    },
    onSettled: invalidatePresets,
  });

  return {
    presets: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    create: (body) => createMutation.mutateAsync(body),
    replace: (id, body) => replaceMutation.mutateAsync({ id, body }),
    rename: (id, name) => renameMutation.mutateAsync({ id, name }),
    remove: (id) => removeMutation.mutateAsync(id),
    reload: () => void query.refetch(),
    readLatest: async () => (await query.refetch({ throwOnError: true })).data ?? [],
  };
}
