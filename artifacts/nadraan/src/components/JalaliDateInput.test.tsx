import * as React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JalaliDateInput } from "./JalaliDateInput";

vi.stubGlobal("React", React);

describe("JalaliDateInput — ورودی تاریخ جلالی (PR-3c)", () => {
  it("مقدار میلادی را جلالی نشان می‌دهد و تایپ جلالی را میلادی برمی‌گرداند", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<JalaliDateInput aria-label="از تاریخ" value="2026-12-09" onChange={onChange} />);
    const input = screen.getByLabelText("از تاریخ") as HTMLInputElement;
    expect(input.value).toBe("۱۴۰۵/۰۹/۱۸");
    expect(input.placeholder).not.toMatch(/mm\/dd\/yyyy/i);
    await user.clear(input);
    await user.type(input, "۱۴۰۴/۰۱/۱۵");
    await user.tab();
    expect(onChange).toHaveBeenCalledWith("2025-04-04");
  });
  it("تاریخ نامعتبر را قبول نمی‌کند و به مقدار قبلی برمی‌گردد", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<JalaliDateInput aria-label="تا تاریخ" value="2026-12-09" onChange={onChange} />);
    const input = screen.getByLabelText("تا تاریخ") as HTMLInputElement;
    await user.clear(input);
    await user.type(input, "۱۴۰۴/۱۳/۰۱");
    await user.tab();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(input.value).toBe("۱۴۰۵/۰۹/۱۸");
  });
  it("پاک‌کردن ورودی مقدار خالی برمی‌گرداند", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<JalaliDateInput aria-label="از تاریخ" value="2026-12-09" onChange={onChange} />);
    const input = screen.getByLabelText("از تاریخ") as HTMLInputElement;
    await user.clear(input);
    await user.tab();
    expect(onChange).toHaveBeenCalledWith("");
  });
});
