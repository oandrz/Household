// The months from this one on that have caps, and giving them the caps they
// lack: what the Templates dialog offers after a template gains a category.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, fetchAndParse } from "../../api/client";
import { addMissingCapsResponseSchema, upcomingMonthsResponseSchema } from "./budgetSchemas";
import type { NewCap } from "./templateDraft";
import { MONTH_WRITE_OPTIONS, withinTimeLimit } from "./useBudget";

// Never kept: an old list would offer months that have changed since.
export function useUpcomingMonths() {
  return useQuery({
    queryKey: ["budget-upcoming"] as const,
    queryFn: async () => (await fetchAndParse(upcomingMonthsResponseSchema, "/api/v1/budgets/upcoming")).months,
    gcTime: 0,
    staleTime: 0,
  });
}

// Answers the months that gained a cap, which can be fewer than were asked
// for. Throws a refusal.
export function useAddMissingCaps() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    ...MONTH_WRITE_OPTIONS,
    mutationFn: (body: { months: string[]; caps: NewCap[] }) =>
      withinTimeLimit(
        async (signal) =>
          (
            await fetchAndParse(addMissingCapsResponseSchema, "/api/v1/budgets/missing-caps", {
              method: "POST",
              body: JSON.stringify(body),
              signal,
            })
          ).added,
      ),
    // After a failure too: a request nobody answered may have been saved. Not
    // awaited, because the next write waits for this to finish.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["budget"] });
      void queryClient.invalidateQueries({ queryKey: ["budget-history"] });
    },
  });
  return mutation.mutateAsync;
}

// Whether a failed write certainly changed nothing. A 5xx may come from
// something between here and the server, and a lost connection says nothing
// at all, so neither can be reported as "nothing was added".
export function wasRefused(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status < 500;
}
