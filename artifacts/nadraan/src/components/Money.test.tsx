import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Money } from "./Money";

vi.stubGlobal("React", React);

describe("Money — نمایش یکتای مبلغ (PR-3a)", () => {
  it("مبلغ را با ارقام فارسی و فقط واحد ریال نشان می‌دهد", () => {
    render(<Money value={12500} />);
    expect(screen.getByText("۱۲٬۵۰۰ ریال")).toBeTruthy();
  });
  it("رگرسیون خط‌خوردگی: نه عنصر s/del دارد، نه کلاس خط‌خوردگی", () => {
    const { container } = render(
      <div>
        <Money value={12500} />
      </div>,
    );
    expect(container.querySelector("s, del")).toBeNull();
    const el = container.querySelector("[data-money]");
    expect(el).not.toBeNull();
    // رشته را می‌سازیم تا خود تست باعث تولید کلاس در باندل Tailwind نشود.
    expect(el!.className).not.toMatch(new RegExp(`line${"-"}through`));
    // گارد صریح: زیرخط/خط‌خوردگی ارث‌برده خنثی می‌شود.
    expect(el!.className).toMatch(/no-underline/);
    expect(el!.textContent).toBe("۱۲٬۵۰۰ ریال");
  });
});
