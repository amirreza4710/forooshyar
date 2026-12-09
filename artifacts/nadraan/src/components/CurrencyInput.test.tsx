import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { CurrencyInput } from "./CurrencyInput";

vi.stubGlobal("React", React);
afterEach(cleanup);

it("خطای مبلغ به ورودی مرتبط است و توضیح فراخواننده پس از اصلاح حفظ می‌شود", () => {
  const view = (value: string) => <><p id="amount-help">مبلغ پرداخت به ریال</p><CurrencyInput aria-label="مبلغ" aria-describedby="amount-help" value={value} onChange={() => {}} /></>;
  const { rerender } = render(view("نامعتبر"));
  const input = screen.getByRole("textbox", { name: "مبلغ" });
  const error = screen.getByRole("alert");
  expect(error.id).not.toBe("");
  expect(input.getAttribute("aria-describedby")?.split(/\s+/)).toEqual(["amount-help", error.id]);
  expect(input.getAttribute("aria-invalid")).toBe("true");

  rerender(view("۱۲۳"));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(input.getAttribute("aria-describedby")?.split(/\s+/)).toContain("amount-help");
  expect(input.hasAttribute("aria-invalid")).toBe(false);
});

it.each(["-1", "+100", "1e5", "NaN", "Infinity", "1.5", "100foo", "9007199254740992"])("ورودی نامعتبر %s به مبلغ تبدیل نمی‌شود", value => {
  const change = vi.fn();
  render(<CurrencyInput aria-label="مبلغ" value="" onChange={change} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
  expect(change).not.toHaveBeenCalledWith(value);
  expect(change).toHaveBeenLastCalledWith("");
  expect(screen.getByRole("alert")).toBeTruthy();
});
it.each(["e", "E", "+", "-"])("کلید %s اجازه ورود ندارد", key => {
  render(<CurrencyInput value="" onChange={() => {}} />);
  expect(fireEvent.keyDown(screen.getByRole("textbox"), { key })).toBe(false);
});
it("ارقام فارسی و عربی و جداکننده معتبر را می‌پذیرد و فقط واحد ریال دارد", () => {
  const change = vi.fn();
  const { rerender } = render(<CurrencyInput value="" onChange={change} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "١۰,۰۰۰,۰۰۰" } });
  expect(change).toHaveBeenLastCalledWith("10,000,000");
  rerender(<CurrencyInput value="10,000,000" onChange={change} />);
  expect(screen.getByText("۱۰٬۰۰۰٬۰۰۰ ریال")).toBeTruthy();
  expect(screen.queryByText(/تومان/)).toBeNull();
});
