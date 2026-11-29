import { afterEach, expect, it, vi } from "vitest";
import { onlineManager, QueryObserver } from "@tanstack/react-query";
import { getListCustomersQueryKey, getListProductsQueryKey, getListOrdersQueryKey } from "@workspace/api-client-react";
import { queryClient } from "./query-client";

afterEach(() => { queryClient.clear(); onlineManager.setOnline(true); vi.useRealTimers(); });

it("retains field catalogs for an hour and refreshes after ten minutes", () => {
  for (const key of [getListCustomersQueryKey(), getListProductsQueryKey()]) {
    expect(queryClient.getQueryDefaults(key)).toMatchObject({ staleTime: 600000, gcTime: 3600000 });
  }
  expect(queryClient.getQueryDefaults(getListOrdersQueryKey()).staleTime).toBeUndefined();
});

it.each([getListCustomersQueryKey(), getListProductsQueryKey()].map(queryKey => ({ queryKey })))("shows previously loaded data offline after a stale remount: $queryKey", ({ queryKey }) => {
  vi.useFakeTimers();
  const cached = [{ id: 1, name: "داده قبلی" }];
  queryClient.setQueryData(queryKey, cached);
  vi.advanceTimersByTime(11 * 60 * 1000);
  onlineManager.setOnline(false);
  const request = vi.fn(async () => cached);
  const observer = new QueryObserver(queryClient, { queryKey, queryFn: request });
  const unsubscribe = observer.subscribe(() => {});
  expect(observer.getCurrentResult().data).toEqual(cached);
  expect(observer.getCurrentResult().fetchStatus).toBe("paused");
  expect(request).not.toHaveBeenCalled();
  unsubscribe();
  vi.advanceTimersByTime(59 * 60 * 1000);
  expect(queryClient.getQueryData(queryKey)).toEqual(cached);
});

it("collects an unused catalog after one hour", () => {
  vi.useFakeTimers();
  const key = getListProductsQueryKey();
  queryClient.setQueryData(key, []);
  vi.advanceTimersByTime(59 * 60 * 1000);
  expect(queryClient.getQueryData(key)).toEqual([]);
  vi.advanceTimersByTime(60 * 1000);
  expect(queryClient.getQueryData(key)).toBeUndefined();
});
