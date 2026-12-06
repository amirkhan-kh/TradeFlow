import { expect, test } from "./fixtures";

/**
 * Every dashboard screen that has a stable heading.
 * Uzbek is the source key. Other languages must show the dictionary text, not that key.
 */
const SCREENS: { path: string; uz: string; en: string; ru: string; ky: string }[] = [
  { path: "/dashboard", uz: "Dashboard", en: "Dashboard", ru: "Дашборд", ky: "Дашборд" },
  { path: "/dashboard/assistant", uz: "TradeFlow agent suhbat", en: "TradeFlow agent chat", ru: "Чат с агентом TradeFlow", ky: "TradeFlow агент баарлашуу" },
  { path: "/dashboard/insights", uz: "Aqlli agentlar", en: "Smart agents", ru: "Умные агенты", ky: "Акылдуу агенттер" },
  { path: "/dashboard/orders", uz: "Buyurtmalar", en: "Orders", ru: "Заказы", ky: "Буйрутмалар" },
  { path: "/dashboard/visits", uz: "Tashriflar", en: "Visits", ru: "Визиты", ky: "Баруулар" },
  { path: "/dashboard/clients", uz: "Mijozlar", en: "Clients", ru: "Клиенты", ky: "Кардарлар" },
  { path: "/dashboard/agents", uz: "Savdo jamoasi", en: "Sales team", ru: "Торговая команда", ky: "Соода командасы" },
  { path: "/dashboard/leads", uz: "Lidlar", en: "Leads", ru: "Лиды", ky: "Лиддер" },
  { path: "/dashboard/warehouses", uz: "Omborlar", en: "Warehouses", ru: "Склады", ky: "Кампалар" },
  { path: "/dashboard/products", uz: "Tovarlar", en: "Products", ru: "Товары", ky: "Товарлар" },
  { path: "/dashboard/stock", uz: "Qoldiq va harakat", en: "Stock & movements", ru: "Остатки и движение", ky: "Калдык жана кыймыл" },
  { path: "/dashboard/warehouse-docs", uz: "Ombor hujjatlari", en: "Warehouse documents", ru: "Складские документы", ky: "Кампа документтери" },
  { path: "/dashboard/reports", uz: "Ombor hisobotlari", en: "Warehouse reports", ru: "Складские отчёты", ky: "Кампа отчеттору" },
  { path: "/dashboard/reports/debts", uz: "Qarz hisoboti", en: "Debt report", ru: "Отчёт по долгам", ky: "Карыз отчёту" },
  { path: "/dashboard/reports/sales", uz: "Sotuv hisoboti", en: "Sales report", ru: "Отчёт по продажам", ky: "Сатуу отчёту" },
  { path: "/dashboard/reports/rfm", uz: "RFM hisoboti", en: "RFM report", ru: "RFM-отчёт", ky: "RFM отчёту" },
  { path: "/dashboard/reports/builder", uz: "Hisobot konstruktori", en: "Report builder", ru: "Конструктор отчётов", ky: "Отчёт конструктору" },
  { path: "/dashboard/audits", uz: "Audit", en: "Audit", ru: "Аудит", ky: "Аудит" },
  { path: "/dashboard/deliveries", uz: "Yetkazib berish", en: "Deliveries", ru: "Доставка", ky: "Жеткирүү" },
  { path: "/dashboard/trips", uz: "Reyslar", en: "Trips", ru: "Рейсы", ky: "Рейстер" },
  { path: "/dashboard/gps", uz: "GPS monitoring", en: "GPS monitoring", ru: "GPS-мониторинг", ky: "GPS мониторинг" },
  { path: "/dashboard/suppliers", uz: "Yetkazuvchilar", en: "Suppliers", ru: "Поставщики", ky: "Жеткирүүчүлөр" },
  { path: "/dashboard/finance", uz: "Moliya", en: "Finance", ru: "Финансы", ky: "Финансы" },
  { path: "/dashboard/staff", uz: "Xodimlar va rollar", en: "Staff & roles", ru: "Сотрудники и роли", ky: "Кызматкерлер жана ролдор" },
  { path: "/dashboard/staff/kpi", uz: "KPI va jamoa", en: "KPI and team", ru: "KPI и команда", ky: "KPI жана команда" },
  { path: "/dashboard/staff/tasks", uz: "Jamoa vazifalari", en: "Team tasks", ru: "Задачи команды", ky: "Команданын тапшырмалары" },
  { path: "/dashboard/staff/balance", uz: "Xodim balansi", en: "Employee balance", ru: "Баланс сотрудника", ky: "Кызматкердин балансы" },
  { path: "/dashboard/staff/allocation", uz: "Agent taqsimoti", en: "Agent allocation", ru: "Распределение агенту", ky: "Агентке бөлүштүрүү" },
  { path: "/dashboard/settings", uz: "Kompaniya profili", en: "Company profile", ru: "Профиль компании", ky: "Компания профили" },
  { path: "/dashboard/settings/territories", uz: "Hududlar", en: "Territories", ru: "Территории", ky: "Аймактар" },
  { path: "/dashboard/settings/catalogs", uz: "Kataloglar", en: "Catalogs", ru: "Каталоги", ky: "Каталогдор" },
  { path: "/dashboard/settings/prices", uz: "Narx turlari", en: "Price lists", ru: "Виды цен", ky: "Баа түрлөрү" },
  { path: "/dashboard/settings/bonuses", uz: "Bonuslar", en: "Bonuses", ru: "Бонусы", ky: "Бонустар" },
  { path: "/dashboard/settings/partners", uz: "Hamkorlar", en: "Partners", ru: "Партнёры", ky: "Өнөктөштөр" },
  { path: "/dashboard/activity", uz: "Faoliyat jurnali", en: "Activity log", ru: "Журнал действий", ky: "Аракеттер журналы" },
  { path: "/dashboard/integrations", uz: "Integratsiyalar markazi", en: "Integration hub", ru: "Центр интеграций", ky: "Интеграциялар борбору" },
];

const setLang = (lang: string) => ({ name: "tf_lang", value: lang, domain: "localhost", path: "/" });

test.describe("I18N · dashboard screens", () => {
  test("[I18N-05][S1] every dashboard screen heading is English", async ({ page }) => {
    test.setTimeout(180_000);
    await page.context().addCookies([setLang("en")]);
    for (const screen of SCREENS) {
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.en, exact: true }), screen.path).toBeVisible();
      if (screen.en !== screen.uz) {
        await expect(page.getByRole("heading", { level: 1 }), screen.path).not.toHaveText(screen.uz);
      }
    }
  });

  test("[I18N-05][S2] Russian, Kyrgyz, Uzbek and Cyrillic headings match the dictionary", async ({ page }) => {
    test.setTimeout(300_000);
    for (const lang of ["ru", "ky", "uz"] as const) {
      await page.context().addCookies([setLang(lang)]);
      for (const screen of SCREENS) {
        await page.goto(screen.path);
        const name = screen[lang];
        await expect(page.getByRole("heading", { level: 1, name, exact: true }), `${lang} ${screen.path}`).toBeVisible();
      }
    }
    await page.context().addCookies([setLang("uz-Cyrl")]);
    for (const screen of SCREENS) {
      await page.goto(screen.path);
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading, screen.path).toBeVisible();
      await expect(heading, screen.path).toHaveText(/[а-яёўқғҳ]/i);
      await expect(heading, screen.path).not.toHaveText(screen.uz);
    }
  });
});

test.describe("I18N · dashboard error", () => {
  test.use({ allowServerErrors: true });

  test("[I18N-05][S3] a failed visit list stays in English", async ({ page }) => {
    await page.context().addCookies([setLang("en")]);
    await page.route("**/api/v1/visits*", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
    await page.goto("/dashboard/visits");
    await expect(page.getByRole("heading", { level: 1, name: "Visits", exact: true })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Something went wrong" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Tashriflar");
  });
});
