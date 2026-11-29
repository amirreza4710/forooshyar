import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useNetworkStatus } from "./use-network-status";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it.each([true, false])("reads initial connectivity %s", online => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
  expect(renderHook(() => useNetworkStatus()).result.current).toBe(online);
});
it("updates on disconnect and reconnect and removes listeners", () => {
  const state = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  const remove = vi.spyOn(window, "removeEventListener");
  const { result, unmount } = renderHook(() => useNetworkStatus());
  act(() => { state.mockReturnValue(false); window.dispatchEvent(new Event("offline")); });
  expect(result.current).toBe(false);
  act(() => { state.mockReturnValue(true); window.dispatchEvent(new Event("online")); });
  expect(result.current).toBe(true);
  unmount();
  expect(remove).toHaveBeenCalledWith("online", expect.any(Function));
  expect(remove).toHaveBeenCalledWith("offline", expect.any(Function));
});
