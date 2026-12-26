import {
  db,
  usersTable,
  customersTable,
  productsTable,
  visitsTable,
  collectionsTable,
  ordersTable,
  targetsTable,
  organizationsTable,
  userOrganizationsTable,
  eq,
  sql,
  and,
  isNull,
} from "@workspace/db";
import bcrypt from "bcryptjs";
import { isFinanceOrSupervisorRole } from "@workspace/db/role-policy";

// PR-1 multi-tenancy: نام سازمان‌ها باید با ثابت‌های
// artifacts/api-server/src/lib/organizations.ts یکسان بماند.
const DEFAULT_ORG_NAME = "پخش مواد غذایی خراسان";
const SECOND_DEMO_ORG_NAME = "پخش مواد غذایی نمونه دوم";

async function seed() {
  const hash = await bcrypt.hash("1234", 10);
  const now = new Date();
  // تاریخ ثبت متنوع (PR-3j): به‌جای now() یکسان برای همه ردیف‌ها، هر ردیف
  // تاریخ ثبت خودش را در گذشته می‌گیرد تا داده نمایشی واقعی‌تر باشد.
  const daysAgo = (days: number, hours = 0) =>
    new Date(now.getTime() - days * 86_400_000 - hours * 3_600_000);

  // ۰. سازمان‌ها — اول ساخته می‌شوند تا بک‌فیل و سید به آن‌ها وصل شوند.
  // onConflictDoNothing روی نام یکتا: اجرای دوباره سید، سازمان تکراری نمی‌سازد.
  // پیشوند فاکتور هر سازمان از اول متفاوت است تا سریال‌هایشان با هم برخورد نکنند (PR-2).
  await db.insert(organizationsTable).values({ name: DEFAULT_ORG_NAME, invoicePrefix: "ORD-" }).onConflictDoNothing();
  // سازمان دوم دمو با نرخ ۱۰٪ سید می‌شود تا مالیات در دمو دیده شود؛ سازمان اصلی ۰٪ می‌ماند.
  // فقط INSERT است: سید هرگز نرخ موجود یک سازمان را بازنویسی نمی‌کند.
  await db.insert(organizationsTable).values({ name: SECOND_DEMO_ORG_NAME, invoicePrefix: "ORD2-", vatRate: 10 }).onConflictDoNothing();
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
  // شماره‌ها واقعی‌به‌نظر و غیرمتوالی‌اند (PR-3j)؛ تاریخ ثبت هر کاربر متفاوت است.
  const pilotReps = [
    { username: "امیررضا", password: hash, name: "امیررضا احمدی‌نژاد", role: "مدیر فروش / نماینده", phone: "09151148207", assignedZone: "مشهد - وکیل‌آباد", organizationId: defaultOrgId, createdAt: daysAgo(55, 3) },
    { username: "امیرمحمد", password: hash, name: "امیرمحمد یعقوبی", role: "نماینده فروش", phone: "09151093764", assignedZone: "مشهد - احمدآباد", organizationId: defaultOrgId, createdAt: daysAgo(47, 8) },
    { username: "حسام", password: hash, name: "حسام حاتمی", role: "نماینده فروش", phone: "09151205831", assignedZone: "مشهد - قاسم‌آباد", organizationId: defaultOrgId, createdAt: daysAgo(38, 2) },
    { username: "سارا", password: hash, name: "سارا مرادی", role: "نماینده فروش", phone: "09121976435", assignedZone: "تهران - ولیعصر", organizationId: defaultOrgId, createdAt: daysAgo(29, 6) },
    { username: "کیانوش", password: hash, name: "کیانوش رضایی", role: "نماینده فروش", phone: "09121038592", assignedZone: "تهران - بازار بزرگ", organizationId: defaultOrgId, createdAt: daysAgo(21, 4) },
    { username: "مهدی", password: hash, name: "مهدی کریمی", role: "نماینده فروش", phone: "09122471906", assignedZone: "تهران - تهرانپارس", organizationId: defaultOrgId, createdAt: daysAgo(12, 9) },
  ];

  await db.insert(usersTable).values(pilotReps).onConflictDoNothing();

  const seededUsers = await db
    .select({ id: usersTable.id, username: usersTable.username, name: usersTable.name, role: usersTable.role })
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

  // ۱ب. مدیر عامل سازمان پیش‌فرض (سطح ۱) — فقط از مسیر سید.
  // چرا سید: API ساخت اولین مدیر عامل را قفل کرده است — قانون سلسله‌مراتب
  // در POST /users ساخت سطح ۱ را فقط برای مدیر عامل ممکن می‌داند و روی
  // سیستم زنده هیچ مدیر عاملی نیست؛ POST /organizations/:id/members هم
  // فقط عضویت کاربر موجود را اضافه می‌کند و کاربر نمی‌سازد. سید تنها مسیر
  // insert-only است (onConflictDoNothing روی username یکتا).
  // عمداً بعد از عضویت ۶ نماینده اضافه می‌شود تا seededUsers دقیقاً همان
  // ۶ نماینده بماند و منطق ویزیت/هدف که روی آن‌ها حساب می‌کند عوض نشود.
  // رمز اولیه همان هش دموی سید است (1234) — مدیر عامل بعد از اولین ورود
  // رمزش را از طریق API عوض می‌کند؛ هیچ رمز واقعی‌ای در کد نیست.
  await db
    .insert(usersTable)
    .values({
      username: "ceo",
      password: hash,
      name: "مدیر عامل",
      role: "مدیر عامل",
      organizationId: defaultOrgId,
      createdAt: daysAgo(60, 1),
    })
    .onConflictDoNothing();

  const [ceoUser] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.username, "ceo"));

  if (ceoUser) {
    // نقش عضویت از defaultMembershipRole("مدیر عامل") می‌آید:
    // سطح ۱ ≤ ۳ پس "manager" (organizations.ts:288-290).
    const ceoApproverId = seededUsers.find((u) => u.username === "امیررضا")?.id ?? ceoUser.id;
    await db
      .insert(userOrganizationsTable)
      .values({
        userId: ceoUser.id,
        organizationId: defaultOrgId,
        role: "manager",
        approvedBy: ceoApproverId,
        approvedAt: new Date(),
      })
      .onConflictDoNothing();
  }

  // ۲. مشتریان با مختصات GPS فعال در مشهد و تهران + سقف اعتبار و مانده حساب
  // شماره‌ها واقعی‌به‌نظر و غیرمتوالی‌اند؛ تاریخ ثبت هر مشتری متفاوت است (PR-3j).
  const pilotCustomers = [
    { code: "C-101", name: "سوپرمارکت شباهنگ", phone: "09121847392", address: "تهران، خیابان ولیعصر، نبش توانیر", zone: "تهران - ولیعصر", latitude: "35.7448", longitude: "51.4096", creditLimit: 150000000, balance: 42000000, organizationId: defaultOrgId, createdAt: daysAgo(3, 5) },
    { code: "C-102", name: "هایپر مارکت پدیده", phone: "09122368514", address: "تهران، تهرانپارس، فلکه سوم", zone: "تهران - تهرانپارس", latitude: "35.7412", longitude: "51.5318", creditLimit: 250000000, balance: 95000000, organizationId: defaultOrgId, createdAt: daysAgo(8, 1) },
    { code: "C-103", name: "فروشگاه رحیمی و پسران", phone: "09123957128", address: "تهران، بازار بزرگ، سرای امید", zone: "تهران - بازار بزرگ", latitude: "35.6762", longitude: "51.4214", creditLimit: 300000000, balance: 180000000, organizationId: defaultOrgId, createdAt: daysAgo(13, 9) },
    { code: "C-104", name: "سوپرمارکت توس", phone: "09151192847", address: "مشهد، بلوار وکیل‌آباد، بین هفت‌تیر و هنرستان", zone: "مشهد - وکیل‌آباد", latitude: "36.3264", longitude: "59.5122", creditLimit: 120000000, balance: 35000000, organizationId: defaultOrgId, createdAt: daysAgo(18, 4) },
    { code: "C-105", name: "پخش مواد غذایی خراسان", phone: "09151376082", address: "مشهد، بلوار احمدآباد، نبش بعثت", zone: "مشهد - احمدآباد", latitude: "36.2889", longitude: "59.5741", creditLimit: 200000000, balance: 110000000, organizationId: defaultOrgId, createdAt: daysAgo(23, 7) },
    { code: "C-106", name: "هایپر استار قاسم‌آباد", phone: "09151048296", address: "مشهد، قاسم‌آباد، بلوار شاهد", zone: "مشهد - قاسم‌آباد", latitude: "36.3512", longitude: "59.4831", creditLimit: 180000000, balance: 64000000, organizationId: defaultOrgId, createdAt: daysAgo(28, 2) },
    { code: "C-107", name: "فروشگاه زنجیره‌ای سپهر", phone: "09151264713", address: "مشهد، بلوار سجاد، نبش بهارستان", zone: "مشهد - وکیل‌آباد", latitude: "36.3185", longitude: "59.5419", creditLimit: 220000000, balance: 0, organizationId: defaultOrgId, createdAt: daysAgo(33, 11) },
    { code: "C-108", name: "سوپرمارکت بهار", phone: "09124583906", address: "تهران، یوسف‌آباد، خیابان اسدآبادی", zone: "تهران - ولیعصر", latitude: "35.7341", longitude: "51.4045", creditLimit: 90000000, balance: 28000000, organizationId: defaultOrgId, createdAt: daysAgo(38, 6) },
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

  // نام‌های واقعی FMCG ایرانی به‌جای «مدل N» (PR-3j): هر دسته ۲۴ نام یکتا
  // دارد و محصول تولیدیِ هر دسته، نام متفاوتی از استخر همان دسته می‌گیرد.
  const fmcgNamePools: Record<string, string[]> = {
    "نوشیدنی": [
      "نوشابه زمزم لیمو ۳۰۰ میلی‌لیتر", "نوشابه کوکاکولا کلاسیک ۳۰۰ میلی‌لیتر", "نوشابه پپسی ۳۰۰ میلی‌لیتر",
      "دوغ آبعلی گازدار ۱٫۵ لیتری", "دوغ کاله نعنایی ۱ لیتری", "آبمیوه سن‌ایچ پرتقال ۱ لیتری",
      "آبمیوه تکدانه انبه ۲۰۰ میلی‌لیتر", "شربت سکنجبین بهارنارنج ۷۵۰ میلی‌لیتر", "عرق نعنا گلاب ۱ لیتری",
      "نوشیدنی انرژی‌زا بلک برن ۲۵۰ میلی‌لیتر", "آب معدنی دماوند ۱٫۵ لیتری", "آب معدنی آکوافینا ۵۰۰ میلی‌لیتر",
      "ماءالشعیر ایستک لیمویی ۳۳۰ میلی‌لیتر", "ماءالشعیر دلستر کلاسیک ۳۳۰ میلی‌لیتر", "شربت آلبالو سنتی ۷۵۰ میلی‌لیتر",
      "آبمیوه آناناس سن‌ایچ ۱ لیتری", "دوغ سنتی گاومیش ۱ لیتری", "نوشابه فانتا پرتقالی ۳۰۰ میلی‌لیتر",
      "اسموتی موز و شیر ۲۵۰ میلی‌لیتر", "چای سرد لیپتون لیمویی ۵۰۰ میلی‌لیتر", "قهوه سرد نسکافه ۲۵۰ میلی‌لیتر",
      "آب طعم‌دار لیمو نعناع ۵۰۰ میلی‌لیتر", "شربت خاکشیر ۷۵۰ میلی‌لیتر", "عرق بیدمشک ۱ لیتری",
    ],
    "تنقلات": [
      "چیپس مزمز سرکه نمکی ۱۰۰ گرمی", "چیپس مزمز کچاپ ۱۰۰ گرمی", "چیپس لئوناردو پنیر چدار ۹۰ گرمی",
      "پفک نمکی چی‌توز ۸۰ گرمی", "پفک توپی چیتوز ۶۰ گرمی", "اسنک پنیری چیتوز ۷۰ گرمی",
      "تخمه آفتابگردان گل‌محمدی ۲۰۰ گرمی", "تخمه کدو بوداده ۱۵۰ گرمی", "بادام زمینی بوداده نمکی ۱۵۰ گرمی",
      "پسته اکبری شور ۲۰۰ گرمی", "نخودچی بوداده ۱۵۰ گرمی", "لواشک آلوچه ۱۰۰ گرمی",
      "لواشک زردآلو ۱۰۰ گرمی", "ترشک آلو جنگلی ۱۲۰ گرمی", "ذرت بوداده کاراملی ۹۰ گرمی",
      "ذرت بوداده پنیری ۹۰ گرمی", "چیپس خلالی ساده ۱۰۰ گرمی", "اسنک ذرت تنوری ۸۰ گرمی",
      "بادام هندی بوداده ۱۵۰ گرمی", "فندق بوداده ۱۵۰ گرمی", "کشمش پلویی ۲۰۰ گرمی",
      "انجیر خشک ۲۰۰ گرمی", "برگه زردآلو ۲۰۰ گرمی", "آلو بخارا ۲۰۰ گرمی",
    ],
    "لبنیات": [
      "شیر پاستوریزه کاله ۱ لیتری", "شیر کاکائو کاله ۲۰۰ میلی‌لیتر", "شیر موز پاک ۲۰۰ میلی‌لیتر",
      "ماست سون کم‌چرب ۹۰۰ گرمی", "ماست چکیده موسیر ۴۰۰ گرمی", "ماست یونانی کاله ۴۰۰ گرمی",
      "پنیر لیقوان پگاه ۴۰۰ گرمی", "پنیر خامه‌ای ویلی ۲۰۰ گرمی", "کره حیوانی پگاه ۱۰۰ گرمی",
      "خامه صبحانه کاله ۲۰۰ میلی‌لیتر", "دوغ محلی گاومیش ۱ لیتری", "شیر بادام کاله ۱ لیتری",
      "شیر سویا سون ۱ لیتری", "پنیر پیتزا موزارلا ۴۰۰ گرمی", "کشک ساییده ۴۰۰ گرمی",
      "ماست همزده نعنایی ۹۰۰ گرمی", "شیر پرچرب دامداران ۱ لیتری", "دوغ آبعلی بدون گاز ۱٫۵ لیتری",
      "ماست میوه‌ای توت‌فرنگی ۴۰۰ گرمی", "پنیر فتا پگاه ۴۰۰ گرمی", "کره گیاهی مهگل ۲۵۰ گرمی",
      "خامه شکلاتی ۲۰۰ میلی‌لیتر", "شیر عسلی ۳۹۰ گرمی", "ماست پروبیوتیک ۹۰۰ گرمی",
    ],
    "قهوه و دمنوش": [
      "نسکافه کلاسیک ۳ در ۱ (۲۰ ساشه)", "نسکافه گلد ۱۰۰ گرمی", "کاپوچینو تورابیکا (۱۰ ساشه)",
      "قهوه ترک محمد افندی ۲۵۰ گرمی", "قهوه اسپرسو ایلی ۲۵۰ گرمی", "قهوه فوری علی کافه (۲۴ ساشه)",
      "هات‌چاکلت نسکوییک ۲۰۰ گرمی", "چای احمد ارل‌گری ۱۰۰ گرمی", "چای لاهیجان بهاره ۵۰۰ گرمی",
      "چای سبز گلستان ۱۰۰ گرمی", "دمنوش بابونه نیوشا (۲۰ عددی)", "دمنوش گل‌گاوزبان (۲۰ عددی)",
      "دمنوش نعنا فلفلی (۲۰ عددی)", "دمنوش به‌لیمو (۲۰ عددی)", "قهوه دمی کلمبیا ۲۵۰ گرمی",
      "قهوه فرانسه لاوازا ۲۵۰ گرمی", "شیرقهوه آماده ۲۵۰ میلی‌لیتر", "موکا فوری (۱۰ ساشه)",
      "چای کیسه‌ای لیپتون (۲۵ عددی)", "دمنوش زیرفون (۲۰ عددی)", "دمنوش آویشن (۲۰ عددی)",
      "چای ترش هیبیسکوس ۱۰۰ گرمی", "قهوه سرد لاته ۲۵۰ میلی‌لیتر", "پودر کاکائو تلخ ۱۰۰ گرمی",
    ],
    "شوینده": [
      "مایع ظرفشویی پریل لیمویی ۷۵۰ میلی‌لیتر", "مایع ظرفشویی ریکا ۱ لیتری", "مایع دستشویی سیف ۵۰۰ میلی‌لیتر",
      "شامپو بدن صحت ۴۰۰ میلی‌لیتر", "شامپو گلرنگ ۴۰۰ میلی‌لیتر", "مایع لباسشویی پرسیل ۱٫۵ لیتری",
      "پودر لباسشویی تست ۵۰۰ گرمی", "نرم‌کننده لباس لنور ۱ لیتری", "شیشه‌شوی سیف ۵۰۰ میلی‌لیتر",
      "سفیدکننده دامستوس ۷۵۰ میلی‌لیتر", "مایع ضدعفونی‌کننده سطوح ۱ لیتری", "صابون مایع داو ۲۵۰ میلی‌لیتر",
      "خمیردندان کرست ۱۰۰ میلی‌لیتر", "خمیردندان سنسوداین ۱۰۰ میلی‌لیتر", "دهان‌شویه لیسترین ۲۵۰ میلی‌لیتر",
      "دستمال مرطوب نیوآ (۶۰ عددی)", "اسپری چندمنظوره مستر ماسل ۵۰۰ میلی‌لیتر", "قرص ماشین ظرفشویی فینیش (۲۰ عددی)",
      "پودر ماشین ظرفشویی ۱ کیلویی", "مایع ظرفشویی تاژ ۷۵۰ میلی‌لیتر", "شامپو بچه فیروز ۲۰۰ میلی‌لیتر",
      "ژل اصلاح ژیلت ۲۰۰ میلی‌لیتر", "اسپری خوشبوکننده هوا ۳۰۰ میلی‌لیتر", "برس و اسکاچ آشپزخانه",
    ],
    "کنسرو و سس": [
      "سس کچاپ هاینز ۵۷۰ گرمی", "سس مایونز مهرام ۴۸۰ گرمی", "سس خردل فرانسوی ۳۰۰ گرمی",
      "سس فلفل تند تاباسکو ۶۰ میلی‌لیتر", "سس سویا کیکومان ۲۵۰ میلی‌لیتر", "رب گوجه‌فرنگی چین‌چین ۸۰۰ گرمی",
      "کنسرو تن ماهی شیلتون ۱۸۰ گرمی", "کنسرو لوبیا چیتی یک‌ویک ۴۰۰ گرمی", "کنسرو نخودفرنگی ۴۰۰ گرمی",
      "کنسرو ذرت شیرین ۴۰۰ گرمی", "ترشی مخلوط مهرام ۶۵۰ گرمی", "خیارشور یک‌ویک ۶۵۰ گرمی",
      "زیتون شور بی‌هسته ۴۰۰ گرمی", "سس باربیکیو ۳۰۰ گرمی", "سس هزارجزیره ۴۵۰ گرمی",
      "سس سیر و کره ۳۰۰ گرمی", "مربای آلبالو ۴۰۰ گرمی", "مربای بهارنارنج ۴۰۰ گرمی",
      "عسل طبیعی کوهی ۵۰۰ گرمی", "سس پستو ۱۸۰ گرمی", "کنسرو قارچ ۴۰۰ گرمی",
      "کنسرو گوجه‌فرنگی ۴۰۰ گرمی", "سس سالسا ۳۰۰ گرمی", "ترشی سیر ۶۵۰ گرمی",
    ],
    "بیسکویت و کیک": [
      "بیسکویت ساقه طلایی (۴ عددی)", "بیسکویت مادر ۳۵۰ گرمی", "بیسکویت لیدی فینگر ۲۰۰ گرمی",
      "ویفر کاکائویی های‌بی ۱۲۰ گرمی", "ویفر وانیلی ۱۲۰ گرمی", "کیک یزدی شیرین‌عسل (۶ عددی)",
      "کیک شکلاتی تی‌تاپ ۶۰ گرمی", "کلوچه فومن شکری ۴۰۰ گرمی", "کلوچه خرمایی ۴۰۰ گرمی",
      "نان خامه‌ای (۴ عددی)", "بیسکویت دایجستیو ۲۵۰ گرمی", "بیسکویت اورئو ۱۳۷ گرمی",
      "کراکر نمکی ۲۰۰ گرمی", "بیسکویت سبوس‌دار ۲۵۰ گرمی", "کیک اسفنجی وانیلی ۳۰۰ گرمی",
      "رولت خامه‌ای ۲۰۰ گرمی", "بیسکویت کرم‌دار توت‌فرنگی ۱۲۰ گرمی", "ویفر فندقی ۱۲۰ گرمی",
      "کیک موزی ۳۰۰ گرمی", "بیسکویت زنجبیلی ۲۰۰ گرمی", "شیرینی دانمارکی (۴ عددی)",
      "نان تست سبوس‌دار ۵۰۰ گرمی", "کیک لیمویی ۳۰۰ گرمی", "بیسکویت شکلاتی چیپسی ۱۵۰ گرمی",
    ],
    "آدامس و آبنبات": [
      "آدامس تریدنت نعنایی (۱۴ عددی)", "آدامس اکشن اکالیپتوس (۱۰ عددی)", "آدامس ریلکس (۱۰ عددی)",
      "آبنبات نعنایی هالز (۱۰ عددی)", "آبنبات لیمویی ۱۰۰ گرمی", "آبنبات ترش آلوچه ۱۰۰ گرمی",
      "نبات زعفرانی ۲۰۰ گرمی", "پولکی زعفرانی ۱۵۰ گرمی", "سوهان عسلی قم ۲۵۰ گرمی",
      "گز آردی اصفهان ۲۵۰ گرمی", "سوهان عسلی ۲۰۰ گرمی", "آبنبات چوبی میوه‌ای (۱۰ عددی)",
      "تافی کره‌ای ۱۵۰ گرمی", "تافی شکلاتی ۱۵۰ گرمی", "آدامس بادکنکی (۵ عددی)",
      "آبنبات عسل و لیمو ۱۰۰ گرمی", "قرص نعناع قوی (۱۲ عددی)", "آبنبات زعفرانی ۱۰۰ گرمی",
      "نبات شاخه‌ای ۲۰۰ گرمی", "آبنبات اکالیپتوس ۱۰۰ گرمی", "آدامس بدون قند دارچینی (۱۴ عددی)",
      "تافی کاراملی ۱۵۰ گرمی", "آبنبات انار ۱۰۰ گرمی", "پولکی هل‌دار ۱۵۰ گرمی",
    ],
  };

  const fmcgCategories = [
    { category: "نوشیدنی", unitsPerPack: 24, basePrice: 28000, image: "🧃" },
    { category: "تنقلات", unitsPerPack: 20, basePrice: 32000, image: "🥨" },
    { category: "لبنیات", unitsPerPack: 12, basePrice: 42000, image: "🥛" },
    { category: "قهوه و دمنوش", unitsPerPack: 30, basePrice: 48000, image: "☕" },
    { category: "شوینده", unitsPerPack: 12, basePrice: 65000, image: "🧴" },
    { category: "کنسرو و سس", unitsPerPack: 24, basePrice: 52000, image: "🥫" },
    { category: "بیسکویت و کیک", unitsPerPack: 24, basePrice: 26000, image: "🍪" },
    { category: "آدامس و آبنبات", unitsPerPack: 30, basePrice: 34000, image: "🍬" },
  ];

  const generatedProducts = Array.from({ length: 200 - baseProducts.length }, (_, idx) => {
    const seq = idx + 1;
    const cat = fmcgCategories[idx % fmcgCategories.length]!;
    const withinCat = Math.floor(idx / fmcgCategories.length);
    const price = cat.basePrice + (seq % 10) * 2500;
    return {
      code: `FMCG-${String(seq).padStart(3, "0")}`,
      name: fmcgNamePools[cat.category]![withinCat] ?? `${cat.category} ${withinCat + 1}`,
      category: cat.category,
      pack: `بسته ${cat.unitsPerPack} عددی`,
      unitsPerPack: cat.unitsPerPack,
      price,
      costPrice: Math.round(price * 0.74),
      stock: 40 + (seq % 15) * 15,
      minStock: 15,
      image: cat.image,
      organizationId: defaultOrgId,
      createdAt: daysAgo((seq % 28) + 1, (seq * 7) % 12),
    };
  });

  const allProducts = [
    ...baseProducts.map((p, i) => ({ ...p, createdAt: daysAgo(25 - i, (i * 3) % 9) })),
    ...generatedProducts,
  ];

  await db
    .insert(productsTable)
    .values(allProducts)
    .onConflictDoNothing();

  // ۴. ویزیت‌های GPS فعال و سوابق دفتر کل اعتبار مشتریان (وصولی‌ها و چک‌های سررسیدشده)
  if (seededUsers.length > 0 && seededCustomers.length > 0) {
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
    const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const visitValues = seededCustomers.slice(0, 6).map((cust, idx) => {
      const rep = seededUsers[idx % seededUsers.length]!;
      // ورود در روزهای گذشته با ساعت‌های متفاوت (PR-3j) — نه یک now یکسان.
      const checkIn = new Date(now.getTime() - (idx * 31 + 5) * 3_600_000 - idx * 17 * 60_000);
      const checkOut = idx % 2 === 0 ? new Date(checkIn.getTime() + (40 + idx * 7) * 60_000) : null;
      return {
        code: `VIS-PILOT-${String(idx + 1).padStart(3, "0")}`,
        organizationId: defaultOrgId,
        customerId: cust.id,
        customerName: cust.name,
        userId: rep.id,
        repName: rep.name,
        checkIn,
        checkOut,
        latitude: cust.latitude,
        longitude: cust.longitude,
        status: idx % 2 === 0 ? "COMPLETED" : "IN_PROGRESS",
        result: idx % 2 === 0 ? "ORDERED" : null,
        notes: "ویزیت دوره‌ای پایلوت مسیر فعال",
        createdAt: checkIn,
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
        status: isFinanceOrSupervisorRole(seededUsers[2 % seededUsers.length]!.role) ? "CLEARED" : "PENDING",
        notes: "وصول نقدی فاکتور قبلی",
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
      phone: "09150382914",
      assignedZone: "مشهد - نمونه",
      organizationId: secondOrgId,
      createdAt: daysAgo(9, 4),
    })
    .onConflictDoNothing();

  const [secondUser] = await db
    .select({ id: usersTable.id, name: usersTable.name, role: usersTable.role })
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
        { code: "C-201", name: "سوپرمارکت نمونه یک", phone: "09150471628", address: "مشهد، بلوار نمونه", zone: "مشهد - نمونه", latitude: "36.3000", longitude: "59.6000", creditLimit: 50000000, balance: 0, organizationId: secondOrgId, createdAt: daysAgo(6, 3) },
        { code: "C-202", name: "فروشگاه نمونه دو", phone: "09150719345", address: "مشهد، بلوار نمونه ۲", zone: "مشهد - نمونه", latitude: "36.3100", longitude: "59.6100", creditLimit: 80000000, balance: 10000000, organizationId: secondOrgId, createdAt: daysAgo(4, 8) },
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
          status: isFinanceOrSupervisorRole(secondUser.role) ? "CLEARED" : "PENDING",
          notes: "وصول نقدی نمایشی سازمان دوم",
        })
        .onConflictDoNothing();
    }
  }

  // ۶. اهداف نمایشی ماه جاری برای سازمان پیش‌فرض (PR-3d) — بدون آن‌ها
  // صفحه اهداف خالی است. دوره نسبت به روز اجرا ساخته می‌شود تا همیشه
  // در جریان باشد. تکراری‌بودن با (title, userId) کنترل می‌شود و کد
  // دترمینستیک TAR-XXXX مثل مسیر API ساخته می‌شود.
  if (seededUsers.length > 0) {
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    const byUsername = new Map(seededUsers.map((u) => [u.username, u]));
    const demoTargets = [
      { title: "هدف فروش ماه جاری", username: "حسام", targetType: "AMOUNT", targetAmount: 150_000_000, targetQuantity: 0 },
      { title: "هدف فروش ماه جاری", username: "امیرمحمد", targetType: "AMOUNT", targetAmount: 200_000_000, targetQuantity: 0 },
      { title: "هدف فروش تعدادی ماه جاری", username: "سارا", targetType: "QUANTITY", targetAmount: 0, targetQuantity: 120 },
    ];
    for (const t of demoTargets) {
      const rep = byUsername.get(t.username);
      if (!rep) continue;
      const existing = await db
        .select({ id: targetsTable.id, code: targetsTable.code })
        .from(targetsTable)
        .where(
          and(
            eq(targetsTable.title, t.title),
            eq(targetsTable.userId, rep.id),
            eq(targetsTable.organizationId, defaultOrgId),
          ),
        );
      if (existing.length > 0) {
        // ترمیم کد موقت به‌جامانده از اجرای ناتمام قبلی.
        const stale = existing.find((row) => row.code.startsWith("TAR-SEED-"));
        if (stale) {
          await db
            .update(targetsTable)
            .set({ code: `TAR-${String(stale.id).padStart(4, "0")}` })
            .where(eq(targetsTable.id, stale.id));
        }
        continue;
      }
      const [created] = await db
        .insert(targetsTable)
        .values({
          code: `TAR-SEED-${rep.id}-${Date.now()}`,
          organizationId: defaultOrgId,
          userId: rep.id,
          repName: rep.name,
          title: t.title,
          targetType: t.targetType,
          targetAmount: t.targetAmount,
          targetQuantity: t.targetQuantity,
          achievedAmount: 0,
          achievedQuantity: 0,
          startDate: monthStart,
          endDate: monthEnd,
          status: "IN_PROGRESS",
          createdAt: daysAgo(2, 5),
        })
        .returning();
      await db
        .update(targetsTable)
        .set({ code: `TAR-${String(created!.id).padStart(4, "0")}` })
        .where(eq(targetsTable.id, created!.id));
    }
  }

  console.log("Pilot seed completed successfully (6 reps + CEO, 8 GPS customers, 200 FMCG products, visits & ledger histories; second demo org seeded)!");
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
