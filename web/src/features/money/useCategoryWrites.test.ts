import { createElement } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { stubFetchRoutes, type RouteResponse } from "../../test/fetchStub";
import { useCategoryWrites } from "./useCategoryWrites";

const RENT = { id: "cat-2", name: "Rent", kind: "expense", archived: false };

// Seeds one cached answer per screen a category write can make stale, so a
// test can read which of them were marked for a refresh.
const REFRESHED_KEYS = [
  ["categories"],
  ["categories", { includeArchived: true }],
  ["budget", "2026-06"],
  ["budget", "2026-07"],
];

// Screens that print a category's name beside a row of their own.
const NAMED_ON_KEYS = [["transactions", {}], ["bills", { includeArchived: false }]];

function renderWrites(routes: Record<string, RouteResponse>) {
  const fetchMock = stubFetchRoutes(routes);
  const queryClient = new QueryClient();
  for (const key of [...REFRESHED_KEYS, ...NAMED_ON_KEYS]) queryClient.setQueryData(key, {});
  const { result } = renderHook(() => useCategoryWrites(), {
    wrapper: ({ children }) => createElement(QueryClientProvider, { client: queryClient }, children),
  });
  const staleKeys = () =>
    [...REFRESHED_KEYS, ...NAMED_ON_KEYS].filter((key) => queryClient.getQueryState(key)?.isInvalidated);
  return { result, fetchMock, staleKeys };
}

afterEach(() => vi.unstubAllGlobals());

describe("useCategoryWrites", () => {
  it("create POSTs the name and kind, answers the new category and refreshes every month", async () => {
    let postBody: unknown;
    const { result, staleKeys } = renderWrites({
      "POST /api/v1/categories": {
        status: 201,
        body: { category: RENT },
        capture: (body) => {
          postBody = body;
        },
      },
    });

    let created: unknown;
    await act(async () => {
      created = await result.current.create("Rent", "expense");
    });

    expect(postBody).toEqual({ name: "Rent", kind: "expense" });
    expect(created).toEqual(RENT);
    expect(staleKeys()).toEqual(REFRESHED_KEYS);
  });

  it("rename PATCHes the name and refreshes every month and every screen that prints it", async () => {
    let patchBody: unknown;
    const { result, staleKeys } = renderWrites({
      "PATCH /api/v1/categories/cat-2": {
        status: 200,
        body: { category: { ...RENT, name: "Housing" } },
        capture: (body) => {
          patchBody = body;
        },
      },
    });

    await act(() => result.current.rename("cat-2", "Housing"));

    expect(patchBody).toEqual({ name: "Housing" });
    expect(staleKeys()).toEqual([...REFRESHED_KEYS, ...NAMED_ON_KEYS]);
  });

  it.each(["archive", "restore"] as const)("%s POSTs to its own route and refreshes every month", async (write) => {
    const { result, fetchMock, staleKeys } = renderWrites({
      [`POST /api/v1/categories/cat-2/${write}`]: { status: 200, body: { category: RENT } },
    });

    await act(() => result.current[write]("cat-2"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(staleKeys()).toEqual(REFRESHED_KEYS);
  });

  // "That name is taken" means this browser's list is behind the server's:
  // without a refresh the category it names could never be picked.
  it("refreshes after a refusal too, and still throws it", async () => {
    const { result, staleKeys } = renderWrites({
      "POST /api/v1/categories": {
        status: 409,
        body: { error: { code: "CATEGORY_NAME_TAKEN", message: "A category with that name already exists." } },
      },
    });

    await act(async () => {
      await expect(result.current.create("Rent", "expense")).rejects.toBeInstanceOf(ApiError);
    });

    expect(staleKeys()).toEqual(REFRESHED_KEYS);
  });
});
