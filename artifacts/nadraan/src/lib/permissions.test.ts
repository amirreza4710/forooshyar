import { describe, expect, it } from "vitest";
import {
  canAccessRoute,
  canActorManageTarget,
  canManageActiveOrgWorkingFields,
  getAssignableRoles,
} from "./permissions";

describe("قانون سلسله‌مراتب کاربران — هم‌سطح مجاز، بالاتر ممنوع", () => {
  it("مدیر عامل همه را مدیریت می‌کند", () => {
    for (const target of ["مدیر عامل", "مدیر فروش", "سرپرست فروش", "نماینده فروش", "موزع / راننده"]) {
      expect(canActorManageTarget("مدیر عامل", target)).toBe(true);
    }
  });

  it("مدیر فروش مدیر هم‌سطح را مدیریت می‌کند (تسهیل قانون)", () => {
    expect(canActorManageTarget("مدیر فروش", "مدیر فروش")).toBe(true);
    expect(canActorManageTarget("مدیر فروش / نماینده", "manager")).toBe(true);
  });

  it("مدیر فروش مدیر عامل را مدیریت نمی‌کند", () => {
    expect(canActorManageTarget("مدیر فروش", "مدیر عامل")).toBe(false);
    expect(canActorManageTarget("مدیر فروش", "مدیر سیستم")).toBe(false);
    expect(canActorManageTarget("مدیر فروش", "admin")).toBe(false);
  });

  it("مدیر فروش سطوح پایین‌تر را مدیریت می‌کند", () => {
    for (const target of ["سرپرست فروش", "حسابدار / مدیر مالی", "انباردار", "نماینده فروش", "موزع / راننده"]) {
      expect(canActorManageTarget("مدیر فروش", target)).toBe(true);
    }
  });

  it("غیرادمین (سرپرست و نماینده) هیچ‌کس را مدیریت نمی‌کند", () => {
    for (const actor of ["سرپرست فروش", "نماینده فروش", "حسابدار / مدیر مالی", "انباردار", "موزع / راننده"]) {
      expect(canActorManageTarget(actor, "نماینده فروش")).toBe(false);
      expect(canActorManageTarget(actor, actor)).toBe(false);
    }
  });

  it("مدیر عامل همه نقش‌ها را می‌تواند واگذار کند", () => {
    const roles = getAssignableRoles("مدیر عامل").map(r => r.id);
    expect(roles).toContain("مدیر عامل");
    expect(roles).toContain("مدیر فروش");
    expect(roles).toHaveLength(7);
  });

  it("مدیر فروش نقش خودش و پایین‌تر را می‌تواند واگذار کند، نه مدیر عامل", () => {
    const roles = getAssignableRoles("مدیر فروش").map(r => r.id);
    expect(roles).toContain("مدیر فروش");
    expect(roles).not.toContain("مدیر عامل");
    expect(roles).toHaveLength(6);
  });

  it("غیرادمین هیچ نقشی نمی‌تواند واگذار کند", () => {
    for (const actor of ["سرپرست فروش", "نماینده فروش", "حسابدار / مدیر مالی", "انباردار", "موزع / راننده"]) {
      expect(getAssignableRoles(actor)).toHaveLength(0);
    }
  });
});

describe("دسترسی فرانت‌اند به پنل دولوپر (/dev-admin)", () => {
  it("مدیر عامل و مدیر فروش عبور می‌کنند (سطح ≤ ۲)", () => {
    expect(canAccessRoute("مدیر عامل", "/dev-admin")).toBe(true);
    expect(canAccessRoute("مدیر فروش", "/dev-admin")).toBe(true);
  });

  it("سطح ۳ به پایین عبور نمی‌کنند — گیت واقعی سمت سرور است", () => {
    for (const role of [
      "سرپرست فروش",
      "حسابدار / مدیر مالی",
      "انباردار",
      "ویزیتور / نماینده فروش",
      "موزع / راننده",
    ]) {
      expect(canAccessRoute(role, "/dev-admin")).toBe(false);
    }
  });

  it("نقش نامشخص و خالی عبور نمی‌کنند", () => {
    expect(canAccessRoute("نقش خیالی", "/dev-admin")).toBe(false);
    expect(canAccessRoute(undefined, "/dev-admin")).toBe(false);
  });
});


describe("نمایش مدیریت کاری سازمان فعال", () => {
  const manager = { id: 10, isActive: true, isApproved: true, role: "manager" };
  it("shows scoped create/edit for an approved active manager with the existing working role", () => {
    expect(canManageActiveOrgWorkingFields("مدیر فروش", 10, [manager])).toBe(true);
    expect(canActorManageTarget("مدیر فروش", "نماینده فروش")).toBe(true);
    expect(canActorManageTarget("مدیر فروش", "مدیر عامل")).toBe(false);
  });
  it("does not turn a working-role promotion into organization manager membership", () => {
    expect(canManageActiveOrgWorkingFields("مدیر فروش", 10, [{ ...manager, role: "rep" }])).toBe(false);
    expect(canManageActiveOrgWorkingFields("نماینده فروش", 10, [manager])).toBe(false);
  });
  it("waits for the approved active organization rather than another or pending membership", () => {
    expect(canManageActiveOrgWorkingFields("مدیر فروش", 11, [manager])).toBe(false);
    expect(canManageActiveOrgWorkingFields("مدیر فروش", 10, [{ ...manager, isApproved: false }])).toBe(false);
    expect(canManageActiveOrgWorkingFields("مدیر فروش", 10, [{ ...manager, isActive: false }])).toBe(false);
    expect(canManageActiveOrgWorkingFields("مدیر فروش", 10, undefined)).toBe(false);
    expect(canManageActiveOrgWorkingFields("مدیر فروش", 10, [manager, { ...manager, id: 11 }])).toBe(false);
  });
});
