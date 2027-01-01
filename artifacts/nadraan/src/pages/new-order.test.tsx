// تست‌های جریان مرحله‌ای ثبت سفارش: کاتالوگ → سبد → مشتری → تایید.
// وضعیت مشترک در sessionStorage می‌ماند، پس mount دوباره = رفرش صفحه است.
import * as React from "react";
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, act, within } from "@testing-library/react";
import { Router, Route, Switch } from "wouter";
import ProductsStep from "./new-order/steps/ProductsStep";
import CartStep from "./new-order/steps/CartStep";
import CustomerStep from "./new-order/steps/CustomerStep";
import ReviewStep from "./new-order/steps/ReviewStep";
import {
  OrderDraftProvider,
  DRAFT_STORAGE_KEY,
  ORDER_DRAFT_CLEAR_EVENT,
} from "./new-order/OrderDraftContext";
vi.stubGlobal("React", React);

const ITEM = { productId: 1, productName: "کالا", qty: 1, price: 50, image: "📦", stock: 10 };

const m = vi.hoisted(() => ({
  visit: { id: 12, code: "V12", customerId: 3, status: "IN_PROGRESS", orderId: null as number | null },
  products: [{ id: 1, name: "کالا", price: 50, stock: 10 }] as unknown,
  customers: [
    { id: 3, name: "مشتری اول", phone: "0912", creditLimit: 200 },
    { id: 4, name: "مشتری دیگر", phone: "0913" },
  ] as unknown,
  org: undefined as unknown,
  create: vi.fn(),
  success: (_data: unknown) => {},
  fail: (_err: unknown) => {},
  createCustomer: vi.fn(),
  createCustomerSuccess: (_data: unknown) => {},
  createCustomerPending: false,
}));
vi.mock("@workspace/api-client-react", () => ({
  useGetVisit: () => ({ data: m.visit }),
  getGetVisitQueryKey: () => ["visit"],
  useGetActiveOrganization: () => ({ data: m.org }),
  useListProducts: () => ({ data: m.products }),
  useListCustomers: () => ({ data: m.customers }),
  useCreateOrder: (options: { mutation: { onSuccess: (data: unknown) => void; onError: (err: unknown) => void } }) => {
    m.success = options.mutation.onSuccess;
    m.fail = options.mutation.onError;
    return { mutate: m.create, isPending: false };
  },
  useCreateCustomer: (options: { mutation: { onSuccess: (data: unknown) => void } }) => {
    m.createCustomerSuccess = options.mutation.onSuccess;
    return { mutate: m.createCustomer, isPending: m.createCustomerPending };
  },
  getListTargetsQueryKey: () => ["targets"],
  getGetTargetsSummaryQueryKey: () => ["target-summary"],
  getListOrdersQueryKey: () => ["orders"],
  getListProductsQueryKey: () => ["products"],
  getListCustomersQueryKey: () => ["customers"],
  getListVisitsQueryKey: () => ["visits"],
  getGetVisitsSummaryQueryKey: () => ["summary"],
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

function seedDraft(draft: Record<string, unknown>) {
  sessionStorage.setItem(
    DRAFT_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      cart: [],
      customerId: null,
      discount: "0",
      paymentMethod: "CASH",
      notes: "",
      visitId: null,
      ...draft,
    })
  );
}

function renderStep(ui: React.ReactElement) {
  return render(<OrderDraftProvider>{ui}</OrderDraftProvider>);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  sessionStorage.clear();
  m.products = [{ id: 1, name: "کالا", price: 50, stock: 10 }];
  m.customers = [
    { id: 3, name: "مشتری اول", phone: "0912", creditLimit: 200 },
    { id: 4, name: "مشتری دیگر", phone: "0913" },
  ];
  m.org = undefined;
  m.createCustomerPending = false;
  m.visit = { id: 12, code: "V12", customerId: 3, status: "IN_PROGRESS", orderId: null };
  history.replaceState(null, "", "/");
});

it("هشدار اعتبار با مبلغ خالص سفارش و مانده مشتری به‌روز می‌شود", async () => {
  m.customers = [{ id: 3, name: "مشتری اول", creditLimit: 200, balance: 160 }];
  seedDraft({ cart: [ITEM], customerId: 3, paymentMethod: "CREDIT" });
  renderStep(<ReviewStep />);
  expect(screen.getByText(/مبلغ سفارش از اعتبار باقی‌مانده/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("تخفیف سفارش"), { target: { value: "10" } });
  expect(screen.queryByText(/مبلغ سفارش از اعتبار باقی‌مانده/)).toBeNull();
});

it("برای سفارش نقدی هشدار سقف اعتبار نمایش داده نمی‌شود", async () => {
  m.customers = [{ id: 3, name: "مشتری اول", creditLimit: 200, balance: 160 }];
  seedDraft({ cart: [ITEM], customerId: 3, paymentMethod: "CASH" });
  renderStep(<ReviewStep />);
  expect(screen.queryByText(/مبلغ سفارش از اعتبار باقی‌مانده/)).toBeNull();
});

it("سفارش همان مشتری شناسه ویزیت تأییدشده دارد", async () => {
  history.replaceState(null, "", "/new-order?visitId=12");
  const { unmount } = renderStep(<ProductsStep />);
  await waitFor(() => expect(screen.getByText("متصل به ویزیت V12")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "افزودن به سبد" }));
  fireEvent.click(screen.getByRole("button", { name: /مشاهده سبد/ }));
  expect(window.location.pathname).toBe("/new-order/cart");
  unmount();
  renderStep(<ReviewStep />);
  fireEvent.click(screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" }));
  expect(m.create.mock.calls[0][0].data).toMatchObject({ customerId: 3, visitId: 12 });
});

it("در حالت قفل ویزیت، مشتری قابل تغییر نیست", async () => {
  seedDraft({ cart: [ITEM], visitId: 12, customerId: 3 });
  history.replaceState(null, "", "/new-order/customer?visitId=12");
  renderStep(<CustomerStep />);
  await waitFor(() =>
    expect(screen.getAllByText(/متصل به ویزیت V12/).length).toBe(2)
  ); // بنر ویزیت + بج قفل روی کارت مشتری
  expect(screen.queryByRole("button", { name: "تغییر مشتری" })).toBeNull();
  expect(screen.queryByPlaceholderText("جستجوی نام، تلفن یا کد مشتری...")).toBeNull();
});

it("ویزیت بسته یا نامعتبر ثبت سفارش را مسدود می‌کند", () => {
  m.visit = { id: 12, code: "V12", customerId: 3, status: "COMPLETED", orderId: 5 };
  seedDraft({ cart: [ITEM], visitId: 12, customerId: 3 });
  renderStep(<ReviewStep />);
  expect(
    (screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" }) as HTMLButtonElement).disabled
  ).toBe(true);
  expect(screen.getByText("ویزیت معتبر و باز برای همین مشتری لازم است")).toBeTruthy();
  expect(m.create).not.toHaveBeenCalled();
});

it("سفارش جدید بعد از موفقیت شناسه ویزیت مصرف‌شده را پاک می‌کند", async () => {
  history.replaceState(null, "", "/new-order/review?visitId=12");
  seedDraft({ cart: [ITEM], visitId: 12, customerId: 3 });
  renderStep(<ReviewStep />);
  act(() => m.success({ id: 1, code: "O1", total: 50 }));
  expect(screen.getByText("سفارش با موفقیت ثبت شد")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "ثبت سفارش جدید دیگر" }));
  expect(window.location.search).toBe("");
  const saved = JSON.parse(sessionStorage.getItem(DRAFT_STORAGE_KEY)!);
  expect(saved.cart).toEqual([]);
  expect(saved.visitId).toBeNull();
});

it("پاسخ نامعتبر محصولات را کاتالوگ خالی معرفی نمی‌کند", () => {
  m.products = {};
  renderStep(<ProductsStep />);
  expect(screen.getByText(/دریافت محصولات ناموفق بود/)).toBeTruthy();
});

it("تخفیف و روش پرداخت طبق قرارداد همراه سفارش ارسال می‌شوند", () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  renderStep(<ReviewStep />);
  fireEvent.change(screen.getByLabelText("تخفیف سفارش"), { target: { value: "۱۰" } });
  fireEvent.click(screen.getByRole("radio", { name: "اعتباری" }));
  fireEvent.click(screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" }));
  expect(m.create.mock.calls[0][0].data).toMatchObject({ discount: 10, paymentMethod: "CREDIT" });
});

it("اشانتیون با مبلغ صفر و نشانگر قرارداد ارسال می‌شود", () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  const { unmount } = renderStep(<CartStep />);
  fireEvent.click(screen.getByLabelText("اشانتیون کالا"));
  unmount();
  renderStep(<ReviewStep />);
  fireEvent.click(screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" }));
  expect(m.create.mock.calls[0][0].data.items[0]).toMatchObject({ isBonus: true, price: 0 });
});

it("تخفیف بیش از جمع سفارش ارسال نمی‌شود و با اصلاح دوباره بررسی می‌شود", () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  renderStep(<ReviewStep />);
  fireEvent.change(screen.getByLabelText("تخفیف سفارش"), { target: { value: "۶۰" } });
  expect(screen.getByRole("alert").textContent).toContain("تخفیف نمی‌تواند بیشتر");
  expect(
    (screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" }) as HTMLButtonElement).disabled
  ).toBe(true);
  fireEvent.change(screen.getByLabelText("تخفیف سفارش"), { target: { value: "۱۰" } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(
    (screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" }) as HTMLButtonElement).disabled
  ).toBe(false);
  expect(m.create).not.toHaveBeenCalled();
});

it("تخفیف با کالای اشانتیون (جمع صفر) ثبت را مسدود می‌کند", () => {
  seedDraft({ cart: [{ ...ITEM, isBonus: true }], customerId: 3, discount: "10" });
  renderStep(<ReviewStep />);
  expect(
    (screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" }) as HTMLButtonElement).disabled
  ).toBe(true);
  expect(m.create).not.toHaveBeenCalled();
});

it.each([null, { id: 1, name: "کالا", price: "نامعتبر", stock: 10 }])(
  "ردیف نامعتبر محصول ثبت سفارش را مسدود می‌کند: %s",
  (row) => {
    m.products = [row];
    renderStep(<ProductsStep />);
    expect(screen.getByText(/دریافت محصولات ناموفق بود/)).toBeTruthy();
  }
);

it.each([null, { id: 3, name: "مشتری", phone: 123 }])(
  "ردیف نامعتبر مشتری ثبت سفارش را مسدود می‌کند: %s",
  (row) => {
    m.customers = [row];
    seedDraft({ cart: [ITEM] });
    renderStep(<CustomerStep />);
    expect(screen.getByText(/دریافت مشتریان ناموفق بود/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "ادامه به تایید سفارش" }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(m.create).not.toHaveBeenCalled();
  }
);

it("پیش‌نمایش سفارش مالیات سازمان را با نرخ نشان می‌دهد (Fix B)", () => {
  m.org = { id: 1, name: "سازمان", vatRate: 10 };
  seedDraft({ cart: [ITEM], customerId: 3 });
  renderStep(<ReviewStep />);
  // جمع ۵۰، مالیات ۱۰٪ = ۵، مبلغ کل ۵۵ (بلوک مبالغ + CTA چسبان)
  expect(screen.getByText(/مالیات بر ارزش افزوده \(۱۰٪\)/)).toBeTruthy();
  expect(screen.getAllByText("۵۵ ریال").length).toBeGreaterThanOrEqual(1);
});

it("بدون نرخ مالیات، پیش‌نمایش ردیف مالیات ندارد و جمع مثل قبل است (Fix B)", () => {
  m.org = { id: 1, name: "سازمان", vatRate: 0 };
  seedDraft({ cart: [ITEM], customerId: 3 });
  renderStep(<ReviewStep />);
  expect(screen.queryByText(/مالیات بر ارزش افزوده/)).toBeNull();
  expect(screen.getAllByText("۵۰ ریال").length).toBeGreaterThanOrEqual(1);
  expect(screen.queryByText("۵۵ ریال")).toBeNull();
});

it("سبد بعد از mount دوباره (رفرش) حفظ می‌شود", async () => {
  history.replaceState(null, "", "/new-order");
  const { unmount } = renderStep(<ProductsStep />);
  fireEvent.click(screen.getByRole("button", { name: "افزودن به سبد" }));
  unmount();
  renderStep(<CartStep />);
  expect(screen.getByText("کالا")).toBeTruthy();
  expect(screen.getByRole("button", { name: "افزایش کالا" })).toBeTruthy();
  expect(screen.getAllByText("۵۰ ریال").length).toBeGreaterThanOrEqual(1);
});

it("بازگشت به مرحله قبل داده را پاک نمی‌کند", async () => {
  history.replaceState(null, "", "/new-order");
  const first = renderStep(<ProductsStep />);
  fireEvent.click(screen.getByRole("button", { name: "افزودن به سبد" }));
  fireEvent.click(screen.getByRole("button", { name: /مشاهده سبد/ }));
  expect(window.location.pathname).toBe("/new-order/cart");
  first.unmount();
  const second = renderStep(<CartStep />);
  expect(screen.getByText("کالا")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "بازگشت به کاتالوگ" }));
  expect(window.location.pathname).toBe("/new-order");
  second.unmount();
  renderStep(<ProductsStep />);
  expect(screen.getByRole("button", { name: "افزایش کالا" })).toBeTruthy();
});

it("نشانگر پیشرفت مرحله تکمیل‌شده را به عقب می‌برد", () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  history.replaceState(null, "", "/new-order/review");
  renderStep(<ReviewStep />);
  fireEvent.click(screen.getByRole("button", { name: "بازگشت به مرحله مشتری" }));
  expect(window.location.pathname).toBe("/new-order/customer");
});

it("دکمه سبد خالی دلیل غیرفعال بودن را نشان می‌دهد", () => {
  renderStep(<ProductsStep />);
  expect(screen.getByText("اول یک کالا به سبد اضافه کنید")).toBeTruthy();
  expect(
    (screen.getByRole("button", { name: /مشاهده سبد/ }) as HTMLButtonElement).disabled
  ).toBe(true);
});

it("تعریف مشتری جدید از قدم مشتری و انتخاب خودکار آن", () => {
  seedDraft({ cart: [ITEM] });
  renderStep(<CustomerStep />);
  fireEvent.click(screen.getByRole("button", { name: "+ مشتری جدید" }));
  fireEvent.change(screen.getByPlaceholderText("مثال: سوپرمارکت بهار"), {
    target: { value: "سوپرمارکت بهار" },
  });
  fireEvent.change(screen.getByPlaceholderText("09123456789"), { target: { value: "09120000000" } });
  fireEvent.click(screen.getByRole("button", { name: "ثبت و انتخاب مشتری" }));
  expect(m.createCustomer.mock.calls[0][0].data).toMatchObject({
    name: "سوپرمارکت بهار",
    phone: "09120000000",
  });
  act(() => m.createCustomerSuccess({ id: 9 }));
  expect(
    (screen.getByRole("button", { name: "ادامه به تایید سفارش" }) as HTMLButtonElement).disabled
  ).toBe(false);
});

it("مودال موفقیت دکمه چاپ فاکتور دارد", () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  history.replaceState(null, "", "/new-order/review");
  renderStep(<ReviewStep />);
  act(() => m.success({ id: 7, code: "O7", total: 50 }));
  expect(screen.getByText("سفارش با موفقیت ثبت شد")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "چاپ فاکتور" }));
  expect(window.location.pathname).toBe("/orders/7/invoice");
});

it("خطای موجودی سرور ردیف خاطی را در سبد هایلایت می‌کند", async () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  history.replaceState(null, "", "/new-order/review");
  render(
    <OrderDraftProvider>
      <Router>
        <Switch>
          <Route path="/new-order/review" component={ReviewStep} />
          <Route path="/new-order/cart" component={CartStep} />
        </Switch>
      </Router>
    </OrderDraftProvider>
  );
  act(() =>
    m.fail({
      response: { data: { error: "موجودی کافی نیست (محصول #1): موجود 0, درخواستی 1" } },
    })
  );
  expect(screen.getByRole("alert").textContent).toContain("موجودی کافی نیست");
  fireEvent.click(screen.getByRole("button", { name: /مشاهده ردیف خاطی/ }));
  await waitFor(() =>
    expect(
      screen.getByText("موجودی این کالا کافی نیست — تعداد را کم کنید یا آن را حذف کنید.")
    ).toBeTruthy()
  );
});

it("خروج، سبد درون‌حافظه‌ای را پاک می‌کند", () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  renderStep(<ProductsStep />);
  expect(
    (screen.getByRole("button", { name: /مشاهده سبد/ }) as HTMLButtonElement).disabled
  ).toBe(false);
  act(() => {
    window.dispatchEvent(new Event(ORDER_DRAFT_CLEAR_EVENT));
  });
  expect(
    (screen.getByRole("button", { name: /مشاهده سبد/ }) as HTMLButtonElement).disabled
  ).toBe(true);
});

it("مودال مشتری جدید با معناشناسی Radix Dialog، role=alert، بستن با Escape و بازگشت تمرکز کار می‌کند", async () => {
  seedDraft({ cart: [ITEM] });
  renderStep(<CustomerStep />);

  const headerOpener = screen.getByRole("button", { name: "+ مشتری جدید" });
  headerOpener.focus();
  fireEvent.click(headerOpener);

  const dialog = screen.getByRole("dialog", { name: "افزودن مشتری جدید" });
  expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
  expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
  expect(dialog.getAttribute("dir")).toBe("rtl");
  expect(within(dialog).getAllByRole("button", { name: "بستن" })).toHaveLength(1);

  fireEvent.click(within(dialog).getByRole("button", { name: "ثبت و انتخاب مشتری" }));
  expect(within(dialog).getByRole("alert").textContent).toContain("نام مشتری الزامی است");

  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(headerOpener));

  const searchInput = screen.getByLabelText("جستجوی مشتری");
  fireEvent.change(searchInput, { target: { value: "ناموجود" } });
  const emptyOpener = screen.getByRole("button", { name: /افزودن این مشتری/ });
  emptyOpener.focus();
  fireEvent.click(emptyOpener);

  const emptyDialog = screen.getByRole("dialog", { name: "افزودن مشتری جدید" });
  fireEvent.keyDown(emptyDialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(emptyOpener));
});

it("مودال مشتری جدید هنگام انتظار بسته نمی‌شود و پس از قطع اتصال بازکننده، تمرکز به جست‌وجو برمی‌گردد", async () => {
  seedDraft({ cart: [ITEM] });
  m.createCustomerPending = true;
  const { rerender } = renderStep(<CustomerStep />);

  const searchInput = screen.getByLabelText("جستجوی مشتری");
  fireEvent.change(searchInput, { target: { value: "ناموجود" } });
  const emptyOpener = screen.getByRole("button", { name: /افزودن این مشتری/ });
  emptyOpener.focus();
  fireEvent.click(emptyOpener);

  const dialog = screen.getByRole("dialog", { name: "افزودن مشتری جدید" });
  expect((within(dialog).getByRole("button", { name: "در حال ثبت..." }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(dialog, { key: "Escape" });
  fireEvent.click(within(dialog).getByRole("button", { name: "انصراف" }));
  expect(screen.getByRole("dialog", { name: "افزودن مشتری جدید" })).toBeTruthy();

  m.createCustomerPending = false;
  m.customers = [{ id: 9, name: "ناموجود", phone: "09120000000" }];
  rerender(
    <OrderDraftProvider>
      <CustomerStep />
    </OrderDraftProvider>
  );
  act(() => m.createCustomerSuccess({ id: 9 }));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(searchInput));
});

it("مودال موفقیت سفارش با معناشناسی Radix Dialog، بستن با Escape و بازگشت تمرکز ایمن کار می‌کند", async () => {
  seedDraft({ cart: [ITEM], customerId: 3 });
  history.replaceState(null, "", "/new-order/review");
  renderStep(<ReviewStep />);

  const submitBtn = screen.getByRole("button", { name: "تایید و ثبت سفارش نهایی" });
  submitBtn.focus();
  fireEvent.click(submitBtn);
  act(() => m.success({ id: 7, code: "O7", total: 50 }));

  const dialog = screen.getByRole("dialog", { name: "سفارش با موفقیت ثبت شد" });
  expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
  expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
  expect(dialog.getAttribute("dir")).toBe("rtl");
  expect(within(dialog).getByRole("button", { name: "بستن" })).toBeTruthy();

  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "تغییر مشتری" }))
  );
});
