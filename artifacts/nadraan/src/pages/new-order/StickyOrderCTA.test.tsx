// تست رگرسیون باگ دکمه ادامه در سبد خرید روی موبایل (اسکرین‌شات مهندس جان،
/// ۲۰۲۶-۱۲-۱۰): ناوبری پایین موبایل (۶۴px + safe-area، ‏z-40‏) دکمه چسبان را
// می‌پوشاند — چون `bottom-16` دقیقاً ۶۴px بود و z دکمه (z-30) کمتر از نوار.
// این تست قفل می‌کند که دکمه روی موبایل بالای ناوبری + safe-area بنشیند و
// روی آن نقاشی شود، و رفتار دسکتاپ عوض نشود.
import * as React from "react";
import { it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { StickyOrderCTA } from "./StickyOrderCTA";
vi.stubGlobal("React", React);

function renderCTA(props?: Partial<React.ComponentProps<typeof StickyOrderCTA>>) {
  return render(
    <StickyOrderCTA label="ادامه و انتخاب مشتری · ۳ قلم" amount={106500} onClick={() => {}} {...props} />
  );
}

it("روی موبایل بالای ناوبری پایین + safe-area می‌نشیند و روی آن نقاشی می‌شود", () => {
  const { container } = renderCTA();
  const wrapper = container.firstElementChild as HTMLElement;
  const tokens = wrapper.className.split(/\s+/);
  expect(tokens).toContain("bottom-[calc(4rem+env(safe-area-inset-bottom))]");
  expect(tokens).toContain("z-50");
  expect(tokens).not.toContain("bottom-16");
  expect(tokens).not.toContain("z-30");
});

it("روی دسکتاپ به لبه پایین می‌چسبد (رفتار دسکتاپ عوض نشده)", () => {
  const { container } = renderCTA();
  const wrapper = container.firstElementChild as HTMLElement;
  expect(wrapper.className.split(/\s+/)).toContain("lg:bottom-0");
});

it("دکمه غیرفعال دلیلش را نشان می‌دهد و مبلغ در برچسب تکرار می‌شود", () => {
  renderCTA({ disabled: true, disabledReason: "سبد خرید خالی است" });
  const button = screen.getByRole("button") as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toContain("سبد خرید خالی است");
  expect(button.textContent).toContain("۱۰۶٬۵۰۰");
});
