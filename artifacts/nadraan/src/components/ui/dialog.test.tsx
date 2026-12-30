import * as React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./alert-dialog";

afterEach(cleanup);

it("کاربر با دکمه بستن فارسی پنجره را می‌بندد و کلاس‌های منطقی RTL و aria-labelledby برقرار است", () => {
  function Example() {
    const [open, setOpen] = React.useState(true);
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl">
          <DialogHeader data-testid="dialog-header">
            <DialogTitle>شروع ویزیت</DialogTitle>
            <DialogDescription>اطلاعات ویزیت</DialogDescription>
          </DialogHeader>
          <input aria-label="یادداشت" />
          <DialogFooter data-testid="dialog-footer">
            <button type="button">تایید</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
  render(<Example />);
  const dialog = screen.getByRole("dialog", { name: "شروع ویزیت" });
  expect(dialog).toBeTruthy();
  expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();

  const closeBtn = screen.getByRole("button", { name: "بستن" });
  expect(closeBtn.className).toContain("end-4");
  expect(closeBtn.className).not.toContain("right-4");

  const header = screen.getByTestId("dialog-header");
  expect(header.className).toContain("sm:text-start");
  expect(header.className).not.toContain("sm:text-left");

  const footer = screen.getByTestId("dialog-footer");
  expect(footer.className).toContain("sm:gap-2");
  expect(footer.className).not.toContain("sm:space-x-2");

  fireEvent.click(closeBtn);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("پنجره دیالوگ با کلید Escape بسته می‌شود", () => {
  function Example() {
    const [open, setOpen] = React.useState(true);
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>عنوان آزمایشی</DialogTitle>
            <DialogDescription>توضیح آزمایشی</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }
  render(<Example />);
  const dialog = screen.getByRole("dialog", { name: "عنوان آزمایشی" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("AlertDialog از کلاس‌های منطقی RTL و نقش alertdialog استفاده می‌کند", () => {
  render(
    <AlertDialog open={true}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader data-testid="alert-header">
          <AlertDialogTitle>حذف مورد</AlertDialogTitle>
          <AlertDialogDescription>آیا مطمئن هستید؟</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter data-testid="alert-footer">
          <AlertDialogCancel>انصراف</AlertDialogCancel>
          <AlertDialogAction>حذف</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  const dialog = screen.getByRole("alertdialog", { name: "حذف مورد" });
  expect(dialog).toBeTruthy();
  expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
  expect(dialog.getAttribute("aria-describedby")).toBeTruthy();

  const header = screen.getByTestId("alert-header");
  expect(header.className).toContain("sm:text-start");
  expect(header.className).not.toContain("sm:text-left");

  const footer = screen.getByTestId("alert-footer");
  expect(footer.className).toContain("sm:gap-2");
  expect(footer.className).not.toContain("sm:space-x-2");
});
