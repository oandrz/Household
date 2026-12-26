import { createElement } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { stubFetchRoutes } from "../../test/fetchStub";
import { budgetPresetsQueryKey, useBudgetPresets } from "./useBudgetPresets";

const normalMonth = {
  id: "preset-1",
  name: "Normal month",
  expectedIncomeMinor: 900000,
  lines: [{ categoryId: "cat-1", capMinor: 80000 }],
  categoryCount: 1,
  totalMinor: 80000,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
};

const holidayMonth = { ...normalMonth, id: "preset-2", name: "Holiday month", expectedIncomeMinor: null };

// A fresh QueryClient per test, `retry: false` so a malformed response shows
// on `isError` at once instead of after react-query's retry backoff. Returned
// so a test can watch which keys a write invalidates.
function renderUseBudgetPresets() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rendered = renderHook(() => useBudgetPresets(), {
    wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children),
  });
  return { queryClient, ...rendered };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useBudgetPresets", () => {
  it("lists the saved budgets through the schema", async () => {
    stubFetchRoutes({
      "GET /api/v1/budget-presets": { status: 200, body: { presets: [holidayMonth, normalMonth] } },
    });

    const { result } = renderUseBudgetPresets();

    expect(result.current.isLoading).toBe(true);
    expect(result.current.presets).toEqual([]);
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.isError).toBe(false);
    expect(result.current.presets).toEqual([holidayMonth, normalMonth]);
  });

  it("create POSTs the body to /api/v1/budget-presets and invalidates only the saved-budget list", async () => {
    let postBody: unknown;
    stubFetchRoutes({
      "GET /api/v1/budget-presets": { status: 200, body: { presets: [] } },
      "POST /api/v1/budget-presets": {
        status: 201,
        body: { preset: normalMonth },
        capture: (body) => {
          postBody = body;
        },
      },
    });
    const { result, queryClient } = renderUseBudgetPresets();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    const body = {
      name: "Normal month",
      expectedIncomeMinor: 900000,
      lines: [{ categoryId: "cat-1", capMinor: 80000 }],
    };
    const created = await result.current.create(body);

    expect(postBody).toEqual(body);
    expect(created).toEqual(normalMonth);
    // A saved budget never changes a month, so no budget or category key may
    // be refreshed by this write.
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: budgetPresetsQueryKey() });
  });

  it("replace PUTs the whole body to the preset's own route", async () => {
    let putBody: unknown;
    stubFetchRoutes({
      "GET /api/v1/budget-presets": { status: 200, body: { presets: [normalMonth] } },
      "PUT /api/v1/budget-presets/preset-1": {
        status: 200,
        body: { preset: { ...normalMonth, totalMinor: 90000 } },
        capture: (body) => {
          putBody = body;
        },
      },
    });
    const { result } = renderUseBudgetPresets();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const body = { name: "Normal month", expectedIncomeMinor: null, lines: [{ categoryId: "cat-1", capMinor: 90000 }] };
    const replaced = await result.current.replace("preset-1", body);

    expect(putBody).toEqual(body);
    expect(replaced.totalMinor).toBe(90000);
  });

  it("rename PATCHes only the name", async () => {
    let patchBody: unknown;
    stubFetchRoutes({
      "GET /api/v1/budget-presets": { status: 200, body: { presets: [normalMonth] } },
      "PATCH /api/v1/budget-presets/preset-1": {
        status: 200,
        body: { preset: { ...normalMonth, name: "Usual month" } },
        capture: (body) => {
          patchBody = body;
        },
      },
    });
    const { result } = renderUseBudgetPresets();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const renamed = await result.current.rename("preset-1", "Usual month");

    expect(patchBody).toEqual({ name: "Usual month" });
    expect(renamed.name).toBe("Usual month");
  });

  it("remove DELETEs the preset and refreshes the list", async () => {
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/budget-presets": [
        { status: 200, body: { presets: [normalMonth] } },
        { status: 200, body: { presets: [] } },
      ],
      "DELETE /api/v1/budget-presets/preset-1": { status: 204, body: null },
    });
    const { result } = renderUseBudgetPresets();
    await waitFor(() => expect(result.current.presets).toHaveLength(1));

    await result.current.remove("preset-1");

    expect(fetchMock).toHaveBeenCalledWith("/api/v1/budget-presets/preset-1", expect.objectContaining({ method: "DELETE" }));
    await waitFor(() => expect(result.current.presets).toEqual([]));
  });

  // Someone else in the household deleted it first. Without a refresh the row
  // would stay on screen, offering to delete it again.
  it("refreshes the list after a refusal too, and still throws it", async () => {
    stubFetchRoutes({
      "GET /api/v1/budget-presets": [
        { status: 200, body: { presets: [normalMonth] } },
        { status: 200, body: { presets: [] } },
      ],
      "DELETE /api/v1/budget-presets/preset-1": {
        status: 404,
        body: { error: { code: "NOT_FOUND", message: "That could not be found." } },
      },
    });
    const { result } = renderUseBudgetPresets();
    await waitFor(() => expect(result.current.presets).toHaveLength(1));

    await expect(result.current.remove("preset-1")).rejects.toBeInstanceOf(ApiError);

    await waitFor(() => expect(result.current.presets).toEqual([]));
  });

  it("reload asks for the list again after a failed load", async () => {
    stubFetchRoutes({
      "GET /api/v1/budget-presets": [
        { status: 500, body: { error: { code: "INTERNAL", message: "Something broke." } } },
        { status: 200, body: { presets: [normalMonth] } },
      ],
    });
    const { result } = renderUseBudgetPresets();
    await waitFor(() => expect(result.current.isError).toBe(true));

    result.current.reload();

    await waitFor(() => expect(result.current.presets).toEqual([normalMonth]));
    expect(result.current.isError).toBe(false);
  });

  it("reports an error when the list response is malformed", async () => {
    stubFetchRoutes({
      "GET /api/v1/budget-presets": { status: 200, body: { presets: [{ ...normalMonth, totalMinor: "80000" }] } },
    });

    const { result } = renderUseBudgetPresets();

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.presets).toEqual([]);
  });

  it("create throws when the response is malformed", async () => {
    stubFetchRoutes({
      "GET /api/v1/budget-presets": { status: 200, body: { presets: [] } },
      "POST /api/v1/budget-presets": { status: 201, body: { preset: { id: "preset-1" } } },
    });
    const { result } = renderUseBudgetPresets();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await expect(
      result.current.create({ name: "Normal month", expectedIncomeMinor: null, lines: [] }),
    ).rejects.toThrow();
  });
});
