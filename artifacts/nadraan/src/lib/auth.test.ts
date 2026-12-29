import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getToken, getUser, saveAuth, clearAuth, isAuthenticated, getRefreshToken, clearActiveOrganization, authScope, AuthUser } from "./auth";

let storage: Record<string, string> = {};
const localStorageMock = {
  getItem: (key: string) => storage[key] ?? null,
  setItem: (key: string, value: string) => { storage[key] = String(value); },
  removeItem: (key: string) => { delete storage[key]; },
  clear: () => { storage = {}; },
};

vi.stubGlobal("localStorage", localStorageMock);

describe("auth localStorage wrappers", () => {
  beforeEach(() => {
    localStorageMock.clear();
  });

  afterEach(() => {
    localStorageMock.clear();
  });

  describe("getToken", () => {
    it("should return null if token is not set", () => {
      expect(getToken()).toBeNull();
    });

    it("should return the token if it is set", () => {
      localStorage.setItem("nadraan_token", "test-token");
      expect(getToken()).toBe("test-token");
    });
  });

  describe("getUser", () => {
    it("should return null if user is not set", () => {
      expect(getUser()).toBeNull();
    });

    it("should return null if user is invalid JSON", () => {
      localStorage.setItem("nadraan_user", "{invalid-json");
      expect(getUser()).toBeNull();
    });

    it("should return the parsed user object if set", () => {
      const user: AuthUser = { id: 1, username: "testuser", name: "Test User", role: "admin" };
      localStorage.setItem("nadraan_user", JSON.stringify(user));
      expect(getUser()).toEqual(user);
    });
  });

  describe("saveAuth", () => {
    it("should save the token and user to localStorage", () => {
      const user: AuthUser = { id: 1, username: "testuser", name: "Test User", role: "admin" };
      saveAuth("test-token", user);

      expect(localStorage.getItem("nadraan_token")).toBe("test-token");
      expect(localStorage.getItem("nadraan_user")).toBe(JSON.stringify(user));
    });
  });

  describe("clearAuth", () => {
    it("should remove the token and user from localStorage", () => {
      localStorage.setItem("nadraan_token", "test-token");
      localStorage.setItem("nadraan_user", "{}");

      clearAuth();

      expect(localStorage.getItem("nadraan_token")).toBeNull();
      expect(localStorage.getItem("nadraan_user")).toBeNull();
    });
  });

  describe("isAuthenticated", () => {
    it("should return false if token is not set", () => {
      expect(isAuthenticated()).toBe(false);
    });

    it("should return true if token is set", () => {
      localStorage.setItem("nadraan_token", "test-token");
      expect(isAuthenticated()).toBe(true);
    });
  });
});

import { refreshAccessToken } from "./auth-refresh";

describe("personal and organization sessions", () => {
  const person: AuthUser = { id: 7, username: "fixture", name: "کاربر نمونه", role: "ویزیتور / نماینده فروش", organization: { id: 2, name: "نمونه" } };
  beforeEach(() => { localStorageMock.clear(); });
  afterEach(() => { localStorageMock.clear(); vi.unstubAllGlobals(); vi.stubGlobal("localStorage", localStorageMock); });

  it("keeps the personal account after the selected organization ends", () => {
    saveAuth("fixture-access", person, "fixture-refresh");
    clearActiveOrganization();
    expect(getUser()).toEqual({ ...person, organization: null });
    expect(getToken()).toBe("fixture-access");
    expect(getRefreshToken()).toBeNull();
    expect(authScope(getUser())).toBe("7:personal");
  });

  it("renews an ordinary active organization session", async () => {
    saveAuth("fixture-access", person, "fixture-refresh");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ token: "fixture-renewed", user: person, refreshToken: "fixture-renewed-refresh", organization: person.organization }), { status: 200 })));
    expect(await refreshAccessToken()).toBe("fixture-renewed");
    expect(getUser()?.organization).toEqual(person.organization);
    expect(getRefreshToken()).toBe("fixture-renewed-refresh");
  });

  it("accepts a personal-session refresh outcome without selecting an organization", async () => {
    saveAuth("fixture-access", person, "fixture-refresh");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ token: "fixture-renewed", user: person, refreshToken: "fixture-renewed-refresh", organization: null }), { status: 200 })));
    expect(await refreshAccessToken()).toBeNull();
    expect(getUser()?.organization).toBeNull();
    expect(getToken()).toBe("fixture-renewed");
  });
});
