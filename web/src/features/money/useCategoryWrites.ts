// Every write to a household's category list. Separate from useBudget because
// categories are created wherever one is picked, on screens with no budget
// month to hand.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch, fetchAndParse } from "../../api/client";
import { categoryResponseSchema, type Category } from "./budgetSchemas";
import { categoriesQueryKey } from "./useTransactions";

export function useCategoryWrites() {
  const queryClient = useQueryClient();

  // Both keys are prefixes. ["categories"] also covers the list that includes
  // archived ones, and ["budget"] covers every month, because a category's
  // name and archived state show in all of them.
  //
  // Returned from onSettled, so a write only resolves once the lists on screen
  // are fresh. onSettled, not onSuccess: a refusal such as "that name is
  // taken" means this browser's list is behind the server's.
  function refresh() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: categoriesQueryKey() }),
      queryClient.invalidateQueries({ queryKey: ["budget"] }),
    ]);
  }

  const createMutation = useMutation({
    // Answers the created category: the caller needs its id straight away, to
    // select it or to put a cap on it.
    mutationFn: async (body: { name: string; kind: "expense" | "income" }): Promise<Category> =>
      (
        await fetchAndParse(categoryResponseSchema, "/api/v1/categories", {
          method: "POST",
          body: JSON.stringify(body),
        })
      ).category,
    onSettled: refresh,
  });

  const renameMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      await apiFetch<unknown>(`/api/v1/categories/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
    },
    // These lists print the category's name beside each row. Only a rename
    // changes that; creating or archiving a category leaves their rows alone.
    onSettled: () =>
      Promise.all([
        refresh(),
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["bills"] }),
      ]),
  });

  const archiveMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch<unknown>(`/api/v1/categories/${encodeURIComponent(id)}/archive`, { method: "POST" });
    },
    onSettled: refresh,
  });

  const restoreMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch<unknown>(`/api/v1/categories/${encodeURIComponent(id)}/restore`, { method: "POST" });
    },
    onSettled: refresh,
  });

  return {
    create: (name: string, kind: "expense" | "income"): Promise<Category> =>
      createMutation.mutateAsync({ name, kind }),
    rename: (id: string, name: string): Promise<void> => renameMutation.mutateAsync({ id, name }),
    archive: (id: string): Promise<void> => archiveMutation.mutateAsync(id),
    restore: (id: string): Promise<void> => restoreMutation.mutateAsync(id),
  };
}
