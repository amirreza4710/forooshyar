import * as React from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./auth-context";
import { clearAuth, saveAuth, type AuthUser } from "./auth";
import { DRAFT_STORAGE_KEY, ORDER_DRAFT_CLEAR_EVENT } from "@/pages/new-order/OrderDraftContext";

vi.stubGlobal("React", React);

const member: AuthUser = { id: 7, username: "fixture", name: "کاربر نمونه", role: "ویزیتور / نماینده فروش", organization: { id: 2, name: "نمونه یک" } };
const otherOrg = { ...member, organization: { id: 3, name: "نمونه دو" } };
const personal = { ...member, organization: null };
const cacheKey = ["fixture-orders"];
let client: QueryClient;

function mount() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}><AuthProvider>{children}</AuthProvider></QueryClientProvider>
  );
  return renderHook(() => useAuth(), { wrapper });
}

function emitStorage(key: string | null, storageArea: Storage = localStorage) {
  window.dispatchEvent(new StorageEvent("storage", { key, storageArea }));
}

function rememberWorkingState() {
  client.setQueryData(cacheKey, ["fixture-order"]);
  sessionStorage.setItem(DRAFT_STORAGE_KEY, "fixture-draft");
}

function expectWorkingStateCleared() {
  expect(client.getQueryData(cacheKey)).toBeUndefined();
  expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBeNull();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  client = new QueryClient();
  saveAuth("fixture-access", member, "fixture-refresh");
});
afterEach(() => {
  cleanup();
  client.clear();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("ordinary shared session across tabs (jsdom storage-event fixtures)", () => {
  it("updates organization choice and clears previous working state", () => {
    const { result } = mount();
    rememberWorkingState();
    const draftEvent = vi.fn();
    window.addEventListener(ORDER_DRAFT_CLEAR_EVENT, draftEvent);
    try {
      act(() => { saveAuth("fixture-second-org", otherOrg, "fixture-second-refresh"); emitStorage("nadraan_user"); });
      expect(result.current.user).toEqual(otherOrg);
      expect(result.current.token).toBe("fixture-second-org");
      expectWorkingStateCleared();
      expect(draftEvent).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener(ORDER_DRAFT_CLEAR_EVENT, draftEvent); }
  });
  it("keeps personal profile and removes organization working data until a later explicit choice", () => {
    const { result } = mount();
    rememberWorkingState();
    act(() => { saveAuth("fixture-personal", personal, null); emitStorage("nadraan_user"); });
    expect(result.current.user).toEqual(personal);
    expect(result.current.token).toBe("fixture-personal");
    expectWorkingStateCleared();
  });
  it("reflects ordinary logout and new account sign-in", () => {
    const { result } = mount();
    rememberWorkingState();
    act(() => { clearAuth(); emitStorage("nadraan_token"); });
    expect(result.current.user).toBeNull();
    expect(result.current.token).toBeNull();
    expectWorkingStateCleared();
    const colleague = { ...member, id: 12, name: "همکار نمونه" };
    act(() => { saveAuth("fixture-colleague", colleague); emitStorage("nadraan_user"); });
    expect(result.current.user).toEqual(colleague);
    expect(result.current.token).toBe("fixture-colleague");
  });
  it("updates routine token renewal without discarding same-organization working state", () => {
    const { result } = mount();
    rememberWorkingState();
    act(() => { saveAuth("fixture-renewed", member, "fixture-renewed-refresh"); emitStorage("nadraan_token"); });
    expect(result.current.token).toBe("fixture-renewed");
    expect(result.current.user).toEqual(member);
    expect(client.getQueryData(cacheKey)).toEqual(["fixture-order"]);
    expect(sessionStorage.getItem(DRAFT_STORAGE_KEY)).toBe("fixture-draft");
  });
  it("ignores ordinary unrelated preference updates and recognizes localStorage.clear", () => {
    const { result } = mount();
    rememberWorkingState();
    act(() => emitStorage("theme"));
    act(() => emitStorage("nadraan_token", sessionStorage));
    expect(result.current.user).toEqual(member);
    expect(client.getQueryData(cacheKey)).toEqual(["fixture-order"]);
    act(() => { localStorage.clear(); emitStorage(null); });
    expect(result.current.user).toBeNull();
    expect(result.current.token).toBeNull();
    expectWorkingStateCleared();
  });
});
