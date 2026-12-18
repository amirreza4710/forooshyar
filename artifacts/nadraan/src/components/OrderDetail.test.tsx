import * as React from "react";
import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { OrderDetail } from "./OrderDetail";
vi.stubGlobal("React", React);
const state = vi.hoisted(() => ({ data: { id: 1, customerName: "فروشگاه", code: "O1", total: 100, status: "در انتظار", items: [{ productId: 2, productName: "کالا", qty: 2, price: 50 }] } as unknown, org: null as unknown, isLoading: false, isError: false }));
vi.mock("@workspace/api-client-react", () => ({ useGetOrderInvoice: () => ({ ...state, data: state.data ? { order: state.data, organization: state.org } : state.data, refetch: () => {} }) }));
beforeEach(() => { state.data = { id: 1, customerName: "فروشگاه", code: "O1", total: 100, status: "در انتظار", items: [{ productId: 2, productName: "کالا", qty: 2, price: 50 }] }; state.org = null; state.isLoading = false; state.isError = false; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("تغییر داده مالی حین پیش‌نمایش ارسال به چاپگر را مسدود می‌کند", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  const { rerender } = render(<OrderDetail id={1} />);
  fireEvent.click(screen.getByRole("button", { name: "پیش‌نمایش چاپ" }));
  state.data = { id: 1, subtotal: 100, discount: 0, total: 50, items: [] };
  rerender(<OrderDetail id={1} />);
  const send = screen.getByRole("button", { name: "ارسال به چاپگر" }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.click(send);
  expect(print).not.toHaveBeenCalled();
});
it("پیش‌نمایش یکتا بین کاغذ حرارتی و استاندارد جابه‌جا می‌شود و بدون چاپ بسته می‌شود", () => {
  state.data = { id: 1, customerName: "مشتری نمونه", customerPhone: "09123456789", total: 100, items: [{ productId: 1, productName: "محصول نمونه", qty: 2, price: 50 }] };
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  render(<OrderDetail id={1} />);
  fireEvent.click(screen.getByRole("button", { name: "پیش‌نمایش چاپ" }));
  const dialog = screen.getByRole("dialog", { name: "پیش‌نمایش چاپ" });
  expect(within(dialog).getByText("محصول نمونه")).toBeTruthy();
  expect(within(dialog).getByText(/09123456789/)).toBeTruthy();
  expect(document.querySelectorAll("#order-print")).toHaveLength(1);
  expect(document.querySelector("#order-print")?.classList.contains("thermal-receipt")).toBe(true);
  const toggle = within(dialog).getByRole("switch", { name: /برگه استاندارد/ });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(document.querySelector("#order-print")?.classList.contains("a4-receipt")).toBe(true);
  fireEvent.click(within(dialog).getByRole("button", { name: "بستن" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.querySelectorAll("#order-print")).toHaveLength(1);
  expect(print).not.toHaveBeenCalled();
  print.mockRestore();
});
it("جزئیات واقعی سفارش و محدودیت مالی آن روشن است", () => { render(<OrderDetail id={1} />); expect(screen.getByText("فروشگاه")).toBeTruthy(); expect(screen.getAllByText("کالا").length).toBeGreaterThanOrEqual(1); expect(screen.getByText(/فاکتور مالی قطعی نیست/)).toBeTruthy(); expect(screen.getByRole("button", { name: "پیش‌نمایش چاپ" })).toBeTruthy(); });
it("اقلام دریافت‌نشده را سفارش خالی معرفی نمی‌کند", () => { state.data = { id: 1, total: 100, customerName: "فروشگاه", status: "در انتظار" }; render(<OrderDetail id={1} />); expect(screen.getByText(/اقلام سفارش دریافت نشده/)).toBeTruthy(); expect((screen.getByRole("button", { name: "پیش‌نمایش چاپ" }) as HTMLButtonElement).disabled).toBe(true); });

it("تفاوت مبلغ نهایی با اقلام اولیه را روشن می‌کند و چاپ مبهم را متوقف می‌کند", () => {
  state.data = { id: 3, customerName: "آزمایشی", subtotal: 36, discount: 0, total: 24, status: "تکمیل شده", items: [{ productId: 1, productName: "کالا", qty: 3, price: 12 }] };
  render(<OrderDetail id={3} />);
  expect(screen.getByRole("alert").textContent).toContain("جزئیات تعدیل");
  expect(screen.getByText("اقلام ثبت اولیه سفارش")).toBeTruthy();
  expect((screen.getByRole("button", { name: "پیش‌نمایش چاپ" }) as HTMLButtonElement).disabled).toBe(true);
});

it.each([12, 0])("مبلغ نهایی سرور را پس از کسر مرجوعی دوباره کاهش نمی‌دهد: %s", (total) => {
  state.data = { id: 3, subtotal: 36, discount: 12, total, returnedAmount: 24 - total, returnedItems: [], items: [] };
  render(<OrderDetail id={3} />);
  expect(screen.getByText(`کسر مبلغ مرجوعی: −${(24 - total).toLocaleString("fa-IR")} ریال`)).toBeTruthy();
  expect(screen.getByText(`مبلغ نهایی قابل دریافت: ${total.toLocaleString("fa-IR")} ریال`)).toBeTruthy();
});
it.each([0, undefined])("برای سفارش بدون مرجوعی ردیف کسر نمایش نمی‌دهد: %s", (returnedAmount) => {
  state.data = { id: 1, total: 100, returnedAmount, items: [] };
  render(<OrderDetail id={1} />);
  expect(screen.queryByText(/کسر مبلغ مرجوعی/)).toBeNull();
  expect(screen.queryByText(/مبلغ نهایی قابل دریافت/)).toBeNull();
});

it.each([12, 0])("مرجوعی توضیح‌داده‌شده قفل چاپ را باز می‌کند: %s", total => {
  state.data = { id: 3, subtotal: 36, discount: 12, returnedAmount: 24 - total, total, items: [{productId:1,productName:"کالا",qty:3,price:12}] };
  const print = vi.spyOn(window,"print").mockImplementation(()=>{});
  try { render(<OrderDetail id={3}/>); expect(screen.queryByRole("alert")).toBeNull(); const button=screen.getByRole("button",{name:"پیش‌نمایش چاپ"}) as HTMLButtonElement; expect(button.disabled).toBe(false); fireEvent.click(button); expect(print).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole("button",{name:"ارسال به چاپگر"})); expect(print).toHaveBeenCalledOnce(); expect(button.className).toContain("print:hidden"); } finally {print.mockRestore();}
});
it("تعدیل نامنطبق با مرجوعی همچنان چاپ را می‌بندد",()=>{
  state.data={id:3,subtotal:36,discount:0,returnedAmount:10,total:24,items:[]};render(<OrderDetail id={3}/>);expect(screen.getByRole("alert")).toBeTruthy();expect((screen.getByRole("button",{name:"پیش‌نمایش چاپ"}) as HTMLButtonElement).disabled).toBe(true);
});
it("اقلام مرجوعی با مبلغ مؤثر قرارداد و مشخصات مشتری نمایش دارند",()=>{
  state.data={id:3,customerName:"فروشگاه",customerPhone:"09123456789",customerAddress:"خیابان نمونه، پلاک ۱۲",subtotal:1000,discount:200,returnedAmount:800,total:0,items:[],returnedItems:[{productId:1,productName:"کالای مرجوعی",qty:1,price:800,restock:true},{productId:2,productName:"اشانتیون برگشتی",qty:1,price:0,restock:false}]};
  render(<OrderDetail id={3}/>);expect(screen.getByText(/09123456789/)).toBeTruthy();expect(screen.getByText(/خیابان نمونه/)).toBeTruthy();const section=screen.getByRole("region",{name:"اقلام مرجوعی حین تحویل"});expect(within(section).getByText("کالای مرجوعی")).toBeTruthy();expect(within(section).getByText(/مبلغ کسرشده: ۸۰۰ ریال/)).toBeTruthy();expect(within(section).getByText(/مبلغ کسرشده: ۰ ریال/)).toBeTruthy();
});
it.each([undefined, []])("بدون اقلام مرجوعی، بخش خالی ساخته نمی‌شود",returnedItems=>{state.data={id:1,total:100,items:[],returnedItems};render(<OrderDetail id={1}/>);expect(screen.queryByRole("region",{name:"اقلام مرجوعی حین تحویل"})).toBeNull();expect(screen.queryByText(/undefined|null/)).toBeNull();});
it("جمع اقلام مرجوعی نامنطبق با مبلغ کسرشده چاپ نمی‌شود",()=>{
  state.data={id:3,subtotal:1000,discount:200,returnedAmount:800,total:0,items:[],returnedItems:[{productId:1,productName:"کالا و اشانتیون",qty:2,price:800,restock:true}]};render(<OrderDetail id={3}/>);expect(screen.getByText(/جمع اقلام مرجوعی با مبلغ کسرشده سازگار نیست/)).toBeTruthy();expect((screen.getByRole("button",{name:"پیش‌نمایش چاپ"}) as HTMLButtonElement).disabled).toBe(true);
});

it("واحد بسته بندی اقلام را به صورت عدد یا کارتن همراه با ضریب و خرد به درستی نمایش می‌دهد", () => {
  state.data = {
    id: 4,
    customerName: "فروشگاه تست بسته بندی",
    total: 300,
    status: "در انتظار",
    items: [
      { productId: 1, productName: "شیر تکی", qty: 2, price: 50, pack: "عدد", unitsPerPack: 1 },
      { productId: 2, productName: "کیک کارتنی کامل", qty: 24, price: 10, pack: "کارتن", unitsPerPack: 24 },
      { productId: 3, productName: "روغن کارتنی همراه با خرد", qty: 26, price: 20, pack: "کارتن", unitsPerPack: 24 },
    ],
  };
  render(<OrderDetail id={4} />);
  // اقلام حالا در جدول فشرده‌اند: تعداد و قیمت واحد ستون‌های جدا هستند
  expect(screen.getByText("۲ عدد")).toBeTruthy();
  expect(screen.getByText("۱ کارتن (۲۴ عددی)")).toBeTruthy();
  expect(screen.getByText("۱ کارتن + ۲ عدد خرد (۲۴ عددی)")).toBeTruthy();
  expect(screen.getByText("شیر تکی")).toBeTruthy();
  expect(screen.getByText("کیک کارتنی کامل")).toBeTruthy();
  expect(screen.getByText("روغن کارتنی همراه با خرد")).toBeTruthy();
});

it("واحد بسته بندی اقلام مرجوعی را نیز با کارتن و عدد به درستی نمایش می‌دهد", () => {
  state.data = {
    id: 5,
    customerName: "فروشگاه تست مرجوعی کارتن",
    total: 0,
    subtotal: 240,
    discount: 0,
    returnedAmount: 240,
    status: "تکمیل شده",
    items: [],
    returnedItems: [
      { productId: 1, productName: "آبمیوه کارتن", qty: 12, price: 20, pack: "کارتن", unitsPerPack: 12, restock: true },
    ],
  };
  render(<OrderDetail id={5} />);
  const section = screen.getByRole("region", { name: "اقلام مرجوعی حین تحویل" });
  expect(within(section).getByText(/تعداد مرجوعی: ۱ کارتن \(۱۲ عددی\)/)).toBeTruthy();
});

it("سربرگ فاکتور نام و نشانی سازمان فعال را نشان می‌دهد", () => {
  state.org = { id: 1, name: "پخش نمونه الف", address: "مشهد، بلوار نمونه", phone: "051-12345678", economicId: "12345678901", footerText: "پاصفحه نمونه", signatureText: "مدیر فروش", invoicePrefix: "ALF-", invoiceNote: null };
  state.data = { id: 7, customerName: "فروشگاه", code: "ALF-1", total: 100, status: "در انتظار", items: [{ productId: 1, productName: "کالا", qty: 1, price: 100 }] };
  render(<OrderDetail id={7} />);
  expect(screen.getByText("پخش نمونه الف")).toBeTruthy();
  expect(screen.getByText(/مشهد، بلوار نمونه/)).toBeTruthy();
  expect(screen.getByText(/12345678901/)).toBeTruthy();
  expect(screen.getByText(/فاکتور فروش/)).toBeTruthy();
  expect(screen.getByText(/ALF-1/)).toBeTruthy();
  expect(screen.getByText("پاصفحه نمونه")).toBeTruthy();
  expect(screen.getByText("مدیر فروش")).toBeTruthy();
});

it("یادداشت سفارشی سازمان جای متن پیش‌فرض می‌نشیند و رشته خالی آن را پنهان می‌کند", () => {
  state.org = { id: 1, name: "سازمان", invoiceNote: "یادداشت سفارشی فاکتور" };
  state.data = { id: 8, customerName: "فروشگاه", code: "X-1", total: 100, status: "در انتظار", items: [] };
  const { unmount } = render(<OrderDetail id={8} />);
  expect(screen.getByText("یادداشت سفارشی فاکتور")).toBeTruthy();
  expect(screen.queryByText(/فاکتور مالی قطعی نیست/)).toBeNull();
  unmount();
  state.org = { id: 1, name: "سازمان", invoiceNote: "" };
  render(<OrderDetail id={8} />);
  expect(screen.queryByText(/فاکتور مالی قطعی نیست/)).toBeNull();
  expect(screen.queryByText("یادداشت سفارشی فاکتور")).toBeNull();
});

it("ردیف مالیات بر ارزش افزوده با نرخ و مبلغ ثبت‌شده نمایش دارد و چاپ را نمی‌بندد (Fix B)", () => {
  state.data = { id: 9, customerName: "فروشگاه", code: "O9", subtotal: 100000, discount: 0, vatRate: 10, vatAmount: 10000, total: 110000, status: "در انتظار", items: [{ productId: 1, productName: "کالا", qty: 1, price: 100000 }] };
  render(<OrderDetail id={9} />);
  expect(screen.getByText(/مالیات بر ارزش افزوده \(۱۰٪\): ۱۰٬۰۰۰ ریال/)).toBeTruthy();
  expect(screen.getByText(/مبلغ کل: ۱۱۰٬۰۰۰ ریال/)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect((screen.getByRole("button", { name: "پیش‌نمایش چاپ" }) as HTMLButtonElement).disabled).toBe(false);
});

it("سفارش بدون مالیات ردیف مالیات ندارد و جمع دقیقاً مثل قبل است (Fix B)", () => {
  state.data = { id: 10, customerName: "فروشگاه", code: "O10", subtotal: 100000, discount: 20000, vatRate: 0, vatAmount: 0, total: 80000, status: "در انتظار", items: [{ productId: 1, productName: "کالا", qty: 1, price: 100000 }] };
  render(<OrderDetail id={10} />);
  expect(screen.queryByText(/مالیات بر ارزش افزوده/)).toBeNull();
  expect(screen.getByText(/مبلغ کل: ۸۰٬۰۰۰ ریال/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "پیش‌نمایش چاپ" }) as HTMLButtonElement).disabled).toBe(false);
});

it("جمع نهایی ناسازگار با مالیات ثبت‌شده چاپ را می‌بندد (Fix B)", () => {
  state.data = { id: 11, customerName: "فروشگاه", code: "O11", subtotal: 100000, discount: 0, vatRate: 10, vatAmount: 10000, total: 100000, status: "در انتظار", items: [{ productId: 1, productName: "کالا", qty: 1, price: 100000 }] };
  render(<OrderDetail id={11} />);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect((screen.getByRole("button", { name: "پیش‌نمایش چاپ" }) as HTMLButtonElement).disabled).toBe(true);
});

it("باز کردن صفحه چاپ فاکتور در تب جدید با noopener,noreferrer انجام می‌شود", () => {
  const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
  render(<OrderDetail id={1} />);
  fireEvent.click(screen.getByRole("button", { name: "پیش‌نمایش چاپ" }));
  fireEvent.click(screen.getByRole("button", { name: "مشاهده صفحه چاپ فاکتور" }));
  expect(openSpy).toHaveBeenCalledWith("/orders/1/invoice", "_blank", "noopener,noreferrer");
});
