import {
  db,
  usersTable,
  customersTable,
  productsTable,
  visitsTable,
  collectionsTable,
  ordersTable,
  organizationsTable,
  userOrganizationsTable,
  eq,
  sql,
  and,
  isNull,
} from "@workspace/db";
import bcrypt from "bcryptjs";

// PR-1 multi-tenancy: نام سازمان‌ها باید با ثابت‌های
// artifacts/api-server/src/lib/organizations.ts یکسان بماند.
const DEFAULT_ORG_NAME = "پخش مواد غذایی خراسان";
const SECOND_DEMO_ORG_NAME = "پخش مواد غذایی نمونه دوم";

async function seed() {
  const hash = await bcrypt.hash("1234", 10);

  // ۰. سازمان‌ها — اول ساخته می‌شوند تا بک‌فیل و سید به آن‌ها وصل شوند.
  // onConflictDoNothing روی نام یکتا: اجرای دوباره سید، سازمان تکراری نمی‌سازد.
  // پیشوند فاکتور هر سازمان از اول متفاوت است تا سریال‌هایشان با هم برخورد نکنند (PR-2).
  await db.insert(organizationsTable).values({ name: DEFAULT_ORG_NAME, invoicePrefix: "ORD-" }).onConflictDoNothing();
  await db.insert(organizationsTable).values({ name: SECOND_DEMO_ORG_NAME, invoicePrefix: "ORD2-" }).onConflictDoNothing();
  // اگر سازمان‌ها از سید قبلی بدون پیشوند ساخته شده‌اند، پیشوند پیش‌فرض را بده.
  await db.update(organizationsTable).set({ invoicePrefix: "ORD-" }).where(and(eq(organizationsTable.name, DEFAULT_ORG_NAME), isNull(organizationsTable.invoicePrefix)));
  await db.update(organizationsTable).set({ invoicePrefix: "ORD2-" }).where(and(eq(organizationsTable.name, SECOND_DEMO_ORG_NAME), isNull(organizationsTable.invoicePrefix)));

  const [defaultOrg] = await db
    .select({ id: organizationsTable.id })
    .from(organizationsTable)
    .where(eq(organizationsTable.name, DEFAULT_ORG_NAME));
  const [secondOrg] = await db
    .select({ id: organizationsTable.id })
    .from(organizationsTable)
    .where(eq(organizationsTable.name, SECOND_DEMO_ORG_NAME));
  const defaultOrgId = defaultOrg!.id;
  const secondOrgId = secondOrg!.id;

  // بک‌فیل امن: ردیف‌های قدیمیِ بدون سازمان، به سازمان پیش‌فرض می‌روند.
  // روی دیتابیس تازه خالی است؛ روی دیتابیس دارای داده فقط ردیف‌های NULL را می‌گیرد.
  // (سازمان‌ها همین بالا ساخته شده‌اند، پس FK برقرار است.)
  for (const table of [
    "users",
    "customers",
    "products",
    "orders",
    "visits",
    "collections",
    "targets",
    "deliveries",
  ]) {
    await db.execute(
      sql.raw(`UPDATE "${table}" SET "organization_id" = ${defaultOrgId} WHERE "organization_id" IS NULL`),
    );
  }

  // ۱. ۶ ویزیتور میدانی پایلوت (مشهد و تهران) — سازمان پیش‌فرض
  const pilotReps = [
    { username: "امیررضا", password: hash, name: "امیررضا احمدی‌نژاد", role: "مدیر فروش / نماینده", phone: "09151001001", assignedZone: "مشهد - وکیل‌آباد", organizationId: defaultOrgId },
    { username: "امیرمحمد", password: hash, name: "امیرمحمد یعقوبی", role: "نماینده فروش", phone: "09151001002", assignedZone: "مشهد - احمدآباد", organizationId: defaultOrgId },
    { username: "حسام", password: hash, name: "حسام حاتمی", role: "نماینده فروش", phone: "09151001003", assignedZone: "مشهد - قاسم‌آباد", organizationId: defaultOrgId },
    { username: "سارا", password: hash, name: "سارا مرادی", role: "نماینده فروش", phone: "09121002001", assignedZone: "تهران - ولیعصر", organizationId: defaultOrgId },
    { username: "کیانوش", password: hash, name: "کیانوش رضایی", role: "نماینده فروش", phone: "09121002002", assignedZone: "تهران - بازار بزرگ", organizationId: defaultOrgId },
    { username: "مهدی", password: hash, name: "مهدی کریمی", role: "نماینده فروش", phone: "09121002003", assignedZone: "تهران - تهرانپارس", organizationId: defaultOrgId },
  ];

  await db.insert(usersTable).values(pilotReps).onConflictDoNothing();

  const seededUsers = await db
    .select({ id: usersTable.id, username: usersTable.username, name: usersTable.name })
    .from(usersTable)
    .where(eq(usersTable.organizationId, defaultOrgId));

  // عضویت تاییدشده ۶ نماینده در سازمان پیش‌فرض: امیررضا مدیر، بقیه نماینده.
  // (افزودن توسط مدیر سازمان = تایید هم‌زمان؛ approvedBy = امیررضا.)
  if (seededUsers.length > 0) {
    const approverId = seededUsers.find((u) => u.username === "امیررضا")?.id ?? seededUsers[0]!.id;
    await db
      .insert(userOrganizationsTable)
      .values(
        seededUsers.map((u) => ({
          userId: u.id,
          organizationId: defaultOrgId,
          role: u.username === "امیررضا" ? "manager" : "rep",
          approvedBy: approverId,
          approvedAt: new Date(),
        })),
      )
      .onConflictDoNothing();
  }

  // ۲. مشتریان با مختصات GPS فعال در مشهد و تهران + سقف اعتبار و مانده حساب
  const pilotCustomers = [
    { code: "C-101", name: "سوپرمارکت شباهنگ", phone: "09121111111", address: "تهران، خیابان ولیعصر، نبش توانیر", zone: "تهران - ولیعصر", latitude: "35.7448", longitude: "51.4096", creditLimit: 150000000, balance: 42000000, organizationId: defaultOrgId },
    { code: "C-102", name: "هایپر مارکت پدیده", phone: "09122222222", address: "تهران، تهرانپارس، فلکه سوم", zone: "تهران - تهرانپارس", latitude: "35.7412", longitude: "51.5318", creditLimit: 250000000, balance: 95000000, organizationId: defaultOrgId },
    { code: "C-103", name: "فروشگاه رحیمی و پسران", phone: "09123333333", address: "تهران، بازار بزرگ، سرای امید", zone: "تهران - بازار بزرگ", latitude: "35.6762", longitude: "51.4214", creditLimit: 300000000, balance: 180000000, organizationId: defaultOrgId },
    { code: "C-104", name: "سوپرمارکت توس", phone: "09151114401", address: "مشهد، بلوار وکیل‌آباد، بین هفت‌تیر و هنرستان", zone: "مشهد - وکیل‌آباد", latitude: "36.3264", longitude: "59.5122", creditLimit: 120000000, balance: 35000000, organizationId: defaultOrgId },
    { code: "C-105", name: "پخش مواد غذایی خراسان", phone: "09151114402", address: "مشهد، بلوار احمدآباد، نبش بعثت", zone: "مشهد - احمدآباد", latitude: "36.2889", longitude: "59.5741", creditLimit: 200000000, balance: 110000000, organizationId: defaultOrgId },
    { code: "C-106", name: "هایپر استار قاسم‌آباد", phone: "09151114403", address: "مشهد، قاسم‌آباد، بلوار شاهد", zone: "مشهد - قاسم‌آباد", latitude: "36.3512", longitude: "59.4831", creditLimit: 180000000, balance: 64000000, organizationId: defaultOrgId },
    { code: "C-107", name: "فروشگاه زنجیره‌ای سپهر", phone: "09151114404", address: "مشهد، بلوار سجاد، نبش بهارستان", zone: "مشهد - وکیل‌آباد", latitude: "36.3185", longitude: "59.5419", creditLimit: 220000000, balance: 0, organizationId: defaultOrgId },
    { code: "C-108", name: "سوپرمارکت بهار", phone: "09124445501", address: "تهران، یوسف‌آباد، خیابان اسدآبادی", zone: "تهران - ولیعصر", latitude: "35.7341", longitude: "51.4045", creditLimit: 90000000, balance: 28000000, organizationId: defaultOrgId },
  ];

  await db.insert(customersTable).values(pilotCustomers).onConflictDoNothing();

  const seededCustomers = await db
    .select({ id: customersTable.id, code: customersTable.code, name: customersTable.name, latitude: customersTable.latitude, longitude: customersTable.longitude })
    .from(customersTable)
    .where(eq(customersTable.organizationId, defaultOrgId));

  // ۳. کاتالوگ ۲۰۰ قلمی کالاهای FMCG دسته‌بندی‌شده
  const baseProducts = [
    { code: "NG-001", name: "ژله تفنگی", category: "ژله", pack: "بسته 30 عددی", unitsPerPack: 30, price: 30000, costPrice: 22000, stock: 150, minStock: 20, image: "🍮", organizationId: defaultOrgId },
    { code: "NG-002", name: "سس ترش 20 گرم", category: "سس و اسپری ترش", pack: "بسته 30 عددی", unitsPerPack: 30, price: 36000, costPrice: 26000, stock: 240, minStock: 30, image: "🥫", organizationId: defaultOrgId },
    { code: "NG-003", name: "آبنبات کپسولی", category: "آبنبات", pack: "بسته 30 عددی", unitsPerPack: 30, price: 25000, costPrice: 18000, stock: 400, minStock: 40, image: "🍬", organizationId: defaultOrgId },
    { code: "NG-004", name: "آبنبات شیشه شیر", category: "آبنبات", pack: "بسته 24 عددی", unitsPerPack: 24, price: 25000, costPrice: 18000, stock: 0, minStock: 20, image: "🍼", organizationId: defaultOrgId },
    { code: "NG-005", name: "آبمیوه پودری زامبی", category: "آبمیوه پودری", pack: "بسته 30 عددی", unitsPerPack: 30, price: 40000, costPrice: 29000, stock: 85, minStock: 15, image: "🥤", organizationId: defaultOrgId },
    { code: "NG-035", name: "آبنبات (تنوعی پرتقال/لیمو)", category: "آبنبات", pack: "بسته 24 عددی", unitsPerPack: 24, price: 50000, costPrice: 37000, stock: 120, minStock: 20, image: "🍭", organizationId: defaultOrgId },
    { code: "NG-036", name: "آدامس متری برند رول گام", category: "آدامس", pack: "بسته 30 عددی", unitsPerPack: 30, price: 33000, costPrice: 24000, stock: 300, minStock: 30, image: "🍬", organizationId: defaultOrgId },
    { code: "NG-037", name: "علی کافه شرکتی درجه یک (40 عددی)", category: "قهوه و کافی", pack: "بسته 40 عددی", unitsPerPack: 40, price: 20000, costPrice: 15000, stock: 65, minStock: 15, image: "☕", organizationId: defaultOrgId },
    { code: "NG-038", name: "علی کافه شرکتی درجه یک (44 عددی)", category: "قهوه و کافی", pack: "بسته 44 عددی", unitsPerPack: 44, price: 21600, costPrice: 16200, stock: 40, minStock: 10, image: "☕", organizationId: defaultOrgId },
    { code: "NG-039", name: "خوشبو کننده دهان قرص لاته", category: "خوشبوکننده دهان", pack: "بسته 30 عددی", unitsPerPack: 30, price: 40000, costPrice: 28000, stock: 180, minStock: 25, image: "💊", organizationId: defaultOrgId },
    { code: "NG-040", name: "پاستیل نوشابه‌ای", category: "پاستیل", pack: "بسته 24 عددی", unitsPerPack: 24, price: 35000, costPrice: 25000, stock: 95, minStock: 15, image: "🐛", organizationId: defaultOrgId },
    { code: "NG-041", name: "مارشمالو کبابی", category: "مارشمالو", pack: "بسته 20 عددی", unitsPerPack: 20, price: 45000, costPrice: 32000, stock: 30, minStock: 10, image: "🍡", organizationId: defaultOrgId },
    { code: "NG-042", name: "تخم مرغ شانسی بزرگ", category: "شانسی (تنوعی)", pack: "بسته 12 عددی", unitsPerPack: 12, price: 55000, costPrice: 41000, stock: 15, minStock: 10, image: "🎁", organizationId: defaultOrgId },
  ];

  const fmcgCategories = [
    { category: "نوشیدنی", prefix: "آبمیوه و نوشیدنی", unitsPerPack: 24, basePrice: 28000, image: "🧃" },
    { category: "تنقلات", prefix: "چیپس و اسنک", unitsPerPack: 20, basePrice: 32000, image: "🥨" },
    { category: "لبنیات", prefix: "شیر و ماست طعم‌دار", unitsPerPack: 12, basePrice: 42000, image: "🥛" },
    { category: "قهوه و دمنوش", prefix: "نسکافه و کاپوچینو", unitsPerPack: 30, basePrice: 48000, image: "☕" },
    { category: "شوینده", prefix: "مایع ظرفشویی و شوینده", unitsPerPack: 12, basePrice: 65000, image: "🧴" },
    { category: "کنسرو و سس", prefix: "سس و چاشنی", unitsPerPack: 24, basePrice: 52000, image: "🥫" },
    { category: "بیسکویت و کیک", prefix: "بیسکویت و ویفر", unitsPerPack: 24, basePrice: 26000, image: "🍪" },
    { category: "آدامس و آبنبات", prefix: "آدامس بدون قند", unitsPerPack: 30, basePrice: 34000, image: "🍬" },
  ];

  const generatedProducts = Array.from({ length: 200 - baseProducts.length }, (_, idx) => {
    const seq = idx + 1;
    const cat = fmcgCategories[idx % fmcgCategories.length]!;
    const price = cat.basePrice + (seq % 10) * 2500;
    return {
      code: `FMCG-${String(seq).padStart(3, "0")}`,
      name: `${cat.prefix} مدل ${seq}`,
      category: cat.category,
      pack: `بسته ${cat.unitsPerPack} عددی`,
      unitsPerPack: cat.unitsPerPack,
      price,
      costPrice: Math.round(price * 0.74),
      stock: 40 + (seq % 15) * 15,
      minStock: 15,
      image: cat.image,
      organizationId: defaultOrgId,
    };
  });

  await db
    .insert(productsTable)
    .values([...baseProducts, ...generatedProducts])
    .onConflictDoNothing();

  // ۴. ویزیت‌های GPS فعال و سوابق دفتر کل اعتبار مشتریان (وصولی‌ها و چک‌های سررسیدشده)
  if (seededUsers.length > 0 && seededCustomers.length > 0) {
    const now = new Date();
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const visitValues = seededCustomers.slice(0, 6).map((cust, idx) => {
      const rep = seededUsers[idx % seededUsers.length]!;
      return {
        code: `VIS-PILOT-${String(idx + 1).padStart(3, "0")}`,
        organizationId: defaultOrgId,
        customerId: cust.id,
        customerName: cust.name,
        userId: rep.id,
        repName: rep.name,
        checkIn: now,
        checkOut: idx % 2 === 0 ? now : null,
        latitude: cust.latitude,
        longitude: cust.longitude,
        status: idx % 2 === 0 ? "COMPLETED" : "IN_PROGRESS",
        result: idx % 2 === 0 ? "ORDERED" : null,
        notes: "ویزیت دوره‌ای پایلوت مسیر فعال",
      };
    });

    await db.insert(visitsTable).values(visitValues).onConflictDoNothing();

    const collectionValues = [
      {
        code: "COL-PILOT-001",
        organizationId: defaultOrgId,
        customerId: seededCustomers[0]!.id,
        customerName: seededCustomers[0]!.name,
        userId: seededUsers[0]!.id,
        collectorName: seededUsers[0]!.name,
        method: "CHEQUE",
        amount: 25000000,
        chequeNumber: "CHQ-884120",
        sayyadCode: "1234567890123456",
        dueDate: threeDaysAgo,
        status: "PENDING",
        notes: "چک صیادی سررسیدشده پایلوت",
      },
      {
        code: "COL-PILOT-002",
        organizationId: defaultOrgId,
        customerId: seededCustomers[1]!.id,
        customerName: seededCustomers[1]!.name,
        userId: seededUsers[1 % seededUsers.length]!.id,
        collectorName: seededUsers[1 % seededUsers.length]!.name,
        method: "CHEQUE",
        amount: 40000000,
        chequeNumber: "CHQ-884121",
        sayyadCode: "6543210987654321",
        dueDate: twoDaysAgo,
        status: "PENDING",
        notes: "چک صیادی سررسیدشده — نیازمند پیگیری",
      },
      {
        code: "COL-PILOT-003",
        organizationId: defaultOrgId,
        customerId: seededCustomers[2]!.id,
        customerName: seededCustomers[2]!.name,
        userId: seededUsers[2 % seededUsers.length]!.id,
        collectorName: seededUsers[2 % seededUsers.length]!.name,
        method: "CASH",
        amount: 18500000,
        dueDate: now,
        status: "CLEARED",
        notes: "تسویه نقدی فاکتور قبلی",
      },
      {
        code: "COL-PILOT-004",
        organizationId: defaultOrgId,
        customerId: seededCustomers[3 % seededCustomers.length]!.id,
        customerName: seededCustomers[3 % seededCustomers.length]!.name,
        userId: seededUsers[3 % seededUsers.length]!.id,
        collectorName: seededUsers[3 % seededUsers.length]!.name,
        method: "CHEQUE",
        amount: 32000000,
        chequeNumber: "CHQ-884125",
        sayyadCode: "1122334455667788",
        dueDate: nextWeek,
        status: "PENDING",
        notes: "چک مدت‌دار هفته آینده",
      },
    ];

    await db.insert(collectionsTable).values(collectionValues).onConflictDoNothing();
  }

  // ۵. سازمان دوم نمایشی («پخش مواد غذایی نمونه دوم») — داده کوچک و ایزوله،
  // برای اثبات جداسازی مستأجرها. همه کدها با پیشوند DEMO2 یکتا هستند.
  await db
    .insert(usersTable)
    .values({
      username: "نماینده نمونه",
      password: hash,
      name: "نماینده سازمان دوم",
      role: "مدیر فروش / نماینده",
      phone: "09150000001",
      assignedZone: "مشهد - نمونه",
      organizationId: secondOrgId,
    })
    .onConflictDoNothing();

  const [secondUser] = await db
    .select({ id: usersTable.id, name: usersTable.name })
    .from(usersTable)
    .where(eq(usersTable.username, "نماینده نمونه"));

  if (secondUser) {
    await db
      .insert(userOrganizationsTable)
      .values({
        userId: secondUser.id,
        organizationId: secondOrgId,
        role: "manager",
        approvedBy: secondUser.id,
        approvedAt: new Date(),
      })
      .onConflictDoNothing();

    await db
      .insert(customersTable)
      .values([
        { code: "C-201", name: "سوپرمارکت نمونه یک", phone: "09150000011", address: "مشهد، بلوار نمونه", zone: "مشهد - نمونه", latitude: "36.3000", longitude: "59.6000", creditLimit: 50000000, balance: 0, organizationId: secondOrgId },
        { code: "C-202", name: "فروشگاه نمونه دو", phone: "09150000012", address: "مشهد، بلوار نمونه ۲", zone: "مشهد - نمونه", latitude: "36.3100", longitude: "59.6100", creditLimit: 80000000, balance: 10000000, organizationId: secondOrgId },
      ])
      .onConflictDoNothing();

    const secondCustomers = await db
      .select({ id: customersTable.id, code: customersTable.code, name: customersTable.name })
      .from(customersTable)
      .where(eq(customersTable.organizationId, secondOrgId));

    await db
      .insert(productsTable)
      .values([
        { code: "NG-901", name: "کالای نمونه یک", category: "نمونه", pack: "بسته ۱۲ عددی", unitsPerPack: 12, price: 100000, costPrice: 70000, stock: 50, minStock: 5, image: "📦", organizationId: secondOrgId },
        { code: "NG-902", name: "کالای نمونه دو", category: "نمونه", pack: "بسته ۲۴ عددی", unitsPerPack: 24, price: 150000, costPrice: 110000, stock: 30, minStock: 5, image: "📦", organizationId: secondOrgId },
        { code: "NG-903", name: "کالای نمونه سه", category: "نمونه", pack: "بسته ۶ عددی", unitsPerPack: 6, price: 50000, costPrice: 35000, stock: 80, minStock: 10, image: "📦", organizationId: secondOrgId },
      ])
      .onConflictDoNothing();

    const secondProducts = await db
      .select({ id: productsTable.id, code: productsTable.code, name: productsTable.name, price: productsTable.price })
      .from(productsTable)
      .where(eq(productsTable.organizationId, secondOrgId));

    if (secondCustomers.length > 0 && secondProducts.length > 0) {
      const cust = secondCustomers[0]!;
      const prod = secondProducts[0]!;
      const now = new Date();

      await db
        .insert(visitsTable)
        .values({
          code: "VIS-DEMO2-001",
          organizationId: secondOrgId,
          customerId: cust.id,
          customerName: cust.name,
          userId: secondUser.id,
          repName: secondUser.name,
          checkIn: now,
          checkOut: now,
          latitude: "36.3000",
          longitude: "59.6000",
          status: "COMPLETED",
          result: "ORDERED",
          notes: "ویزیت نمایشی سازمان دوم",
        })
        .onConflictDoNothing();

      await db
        .insert(ordersTable)
        .values({
          code: "ORD-DEMO2-001",
          organizationId: secondOrgId,
          customerId: cust.id,
          customerName: cust.name,
          userId: secondUser.id,
          repName: secondUser.name,
          subtotal: 200000,
          discount: 0,
          total: 200000,
          paymentMethod: "CASH",
          status: "تایید شده",
          items: [{ productId: prod.id, productName: prod.name, qty: 2, price: prod.price }],
        })
        .onConflictDoNothing();

      await db
        .insert(collectionsTable)
        .values({
          code: "COL-DEMO2-001",
          organizationId: secondOrgId,
          customerId: cust.id,
          customerName: cust.name,
          userId: secondUser.id,
          collectorName: secondUser.name,
          method: "CASH",
          amount: 200000,
          dueDate: now,
          status: "CLEARED",
          notes: "تسویه نقدی نمایشی سازمان دوم",
        })
        .onConflictDoNothing();
    }
  }

  console.log("Pilot seed completed successfully (6 reps, 8 GPS customers, 200 FMCG products, visits & ledger histories; second demo org seeded)!");
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
