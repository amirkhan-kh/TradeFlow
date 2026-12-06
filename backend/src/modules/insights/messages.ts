import type { Entry } from "../../core/messages.js";

/** Insight texts. Key = Uzbek (Latin) template; `{slot}` values (names, numbers) are filled in after translation. */
export const INSIGHTS = {
  // agents
  "Ombor agenti": { ru: "Агент склада", en: "Warehouse agent", ky: "Кампа агенти" },
  "Zaxira, tugash prognozi va yaroqlilik muddati": { ru: "Запасы, прогноз окончания и сроки годности", en: "Stock, run-out forecast and expiry dates", ky: "Запас, түгөнүү божомолу жана жарамдуулук мөөнөтү" },
  "Moliya agenti": { ru: "Финансовый агент", en: "Finance agent", ky: "Финансы агенти" },
  "Debitorlik, kredit limiti va undirish": { ru: "Дебиторка, кредитный лимит и взыскание", en: "Receivables, credit limits and collection", ky: "Дебитордук карыз, кредиттик лимит жана өндүрүү" },
  "Audit agenti": { ru: "Агент аудита", en: "Audit agent", ky: "Аудит агенти" },
  "Inventarizatsiya jadvali va kamomadlar": { ru: "График инвентаризаций и недостачи", en: "Stock-take schedule and shortages", ky: "Инвентаризация графиги жана жетишпестиктер" },
  "Sotuv agenti": { ru: "Агент продаж", en: "Sales agent", ky: "Сатуу агенти" },
  "Reja bajarilishi, faol bo'lmagan mijozlar, prognoz": { ru: "Выполнение плана, неактивные клиенты, прогноз", en: "Plan progress, inactive clients, forecast", ky: "Пландын аткарылышы, активдүү эмес кардарлар, божомол" },
  "Logistika agenti": { ru: "Агент логистики", en: "Logistics agent", ky: "Логистика агенти" },
  "Yetkazish muddatlari va kuryerlar": { ru: "Сроки доставки и курьеры", en: "Delivery times and couriers", ky: "Жеткирүү мөөнөттөрү жана курьерлер" },

  // stock
  "{name} — zaxira 1 kunga ham yetmaydi": { ru: "{name} — запаса не хватит даже на 1 день", en: "{name} — stock will not last even 1 day", ky: "{name} — запас 1 күнгө да жетпейт" },
  "{name} — {n} kunlik zaxira": { ru: "{name} — запас на {n} дн.", en: "{name} — {n} days of stock", ky: "{name} — {n} күндүк запас" },
  "{warehouse}: {qty} dona qoldi, kuniga ~{daily} sotiladi. Tavsiya: {order} dona buyurtma bering.": {
    ru: "{warehouse}: осталось {qty} шт., продаётся ~{daily} в день. Рекомендация: закажите {order} шт.",
    en: "{warehouse}: {qty} units left, ~{daily} sold per day. Suggestion: order {order} units.",
    ky: "{warehouse}: {qty} даана калды, күнүнө ~{daily} сатылат. Сунуш: {order} даана буйрутма бериңиз.",
  },
  "{name}: muddati o'tgan": { ru: "{name}: срок годности истёк", en: "{name}: expired", ky: "{name}: мөөнөтү өтүп кеткен" },
  "{name}: muddati {n} kunda tugaydi": { ru: "{name}: срок годности истекает через {n} дн.", en: "{name}: expires in {n} days", ky: "{name}: мөөнөтү {n} күндө бүтөт" },
  "{n} dona omborda. Aksiya yoki qaytarishni rejalashtiring.": {
    ru: "На складе {n} шт. Запланируйте акцию или возврат.",
    en: "{n} units in stock. Plan a promotion or a return.",
    ky: "Кампада {n} даана. Акция же кайтарууну пландаштырыңыз.",
  },
  "{warehouse}: {n} dona. Aksiya yoki qaytarishni rejalashtiring.": {
    ru: "{warehouse}: {n} шт. Запланируйте акцию или возврат.",
    en: "{warehouse}: {n} units. Plan a promotion or a return.",
    ky: "{warehouse}: {n} даана. Акция же кайтарууну пландаштырыңыз.",
  },
  "{name} ({warehouse}): o'lik zaxira": {
    ru: "{name} ({warehouse}): неликвид",
    en: "{name} ({warehouse}): dead stock",
    ky: "{name} ({warehouse}): өлүк запас",
  },
  "{name} ({warehouse}): sekin aylanadi ({n} kunlik zaxira)": {
    ru: "{name} ({warehouse}): медленно оборачивается (запас на {n} дн.)",
    en: "{name} ({warehouse}): slow moving ({n} days of stock)",
    ky: "{name} ({warehouse}): жай айланат ({n} күндүк запас)",
  },
  "Qoldiq {qty} dona, 30 kunda chiqim yo'q. Aksiya yoki ko'chirishni ko'rib chiqing.": {
    ru: "Остаток {qty} шт., за 30 дней расхода нет. Рассмотрите акцию или перемещение.",
    en: "{qty} units on hand, no outbound in 30 days. Consider a promotion or transfer.",
    ky: "Калдык {qty} даана, 30 күндө чыгым жок. Акция же көчүрүүнү караңыз.",
  },
  "Qoldiq {qty} dona, kuniga ~{daily}. Oxirgi chiqim: {last}.": {
    ru: "Остаток {qty} шт., ~{daily} в день. Последний расход: {last}.",
    en: "{qty} units on hand, ~{daily}/day. Last outbound: {last}.",
    ky: "Калдык {qty} даана, күнүнө ~{daily}. Акыркы чыгым: {last}.",
  },
  "{name} ({warehouse}): min stock dan past": {
    ru: "{name} ({warehouse}): ниже мин. запаса",
    en: "{name} ({warehouse}): below min stock",
    ky: "{name} ({warehouse}): мин. запастан төмөн",
  },
  "Qoldiq {qty} dona, min stock {min}. To'ldirish kerak.": {
    ru: "Остаток {qty} шт., мин. запас {min}. Нужно пополнить.",
    en: "{qty} units on hand, min stock {min}. Replenish needed.",
    ky: "Калдык {qty} даана, мин. запас {min}. Толуктоо керек.",
  },

  // finance
  "{name} kredit limitidan oshdi": { ru: "{name}: превышен кредитный лимит", en: "{name} is over the credit limit", ky: "{name} кредиттик лимиттен ашты" },
  "Qarz {debt} so'm, limit {limit} so'm (oshgan {over}). Yangi yuklashni to'xtating va undiruvchi yuboring.": {
    ru: "Долг {debt} сум, лимит {limit} сум (превышение {over}). Остановите новые отгрузки и направьте взыскателя.",
    en: "Debt UZS {debt}, limit UZS {limit} (over by {over}). Stop new shipments and send a collector.",
    ky: "Карыз {debt} сум, лимит {limit} сум (ашкан {over}). Жаңы жүктөөнү токтотуп, өндүрүүчү жибериңиз.",
  },
  "{name}: 30+ kun to'lov yo'q": { ru: "{name}: нет оплаты 30+ дн.", en: "{name}: no payment for 30+ days", ky: "{name}: 30+ күн төлөм жок" },
  "Qarz {debt} so'm. Oxirgi to'lov {n} kun oldin ({region}).": {
    ru: "Долг {debt} сум. Последняя оплата {n} дн. назад ({region}).",
    en: "Debt UZS {debt}. Last payment {n} days ago ({region}).",
    ky: "Карыз {debt} сум. Акыркы төлөм {n} күн мурун ({region}).",
  },
  "Qarz {debt} so'm. Hech qachon to'lov qilinmagan ({region}).": {
    ru: "Долг {debt} сум. Оплат никогда не было ({region}).",
    en: "Debt UZS {debt}. Never paid ({region}).",
    ky: "Карыз {debt} сум. Эч качан төлөнбөгөн ({region}).",
  },
  "{name}: yirik debitorlik": { ru: "{name}: крупная дебиторка", en: "{name}: large receivable", ky: "{name}: ири дебитордук карыз" },
  "Qarz {debt} so'm, limit {limit} so'm ({region}).": {
    ru: "Долг {debt} сум, лимит {limit} сум ({region}).",
    en: "Debt UZS {debt}, limit UZS {limit} ({region}).",
    ky: "Карыз {debt} сум, лимит {limit} сум ({region}).",
  },
  "30 kunlik undirish darajasi: {rate}%": { ru: "Уровень взыскания за 30 дней: {rate}%", en: "30-day collection rate: {rate}%", ky: "30 күндүк өндүрүү деңгээли: {rate}%" },
  "Sotildi {sold} so'm, undirildi {collected} so'm. Debitorlik {recv} so'm, limitdan oshganlar: {n}.": {
    ru: "Продано на {sold} сум, собрано {collected} сум. Дебиторка {recv} сум, сверх лимита: {n}.",
    en: "Sold UZS {sold}, collected UZS {collected}. Receivables UZS {recv}, over limit: {n}.",
    ky: "{sold} сумга сатылды, {collected} сум өндүрүлдү. Дебитордук {recv} сум, лимиттен ашкандар: {n}.",
  },

  // audit
  "{name}: audit kerak": { ru: "{name}: нужен аудит", en: "{name}: audit needed", ky: "{name}: аудит керек" },
  "Oxirgi audit {n} kun oldin o'tkazilgan.": { ru: "Последний аудит был {n} дн. назад.", en: "The last audit was {n} days ago.", ky: "Акыркы аудит {n} күн мурун өткөрүлгөн." },
  "Bu omborda hali audit o'tkazilmagan.": { ru: "На этом складе ещё не было аудита.", en: "This warehouse has never been audited.", ky: "Бул кампада али аудит өткөрүлө элек." },
  "Auditni boshlash": { ru: "Начать аудит", en: "Start audit", ky: "Аудитти баштоо" },
  "Tashrif rejalashtirish": { ru: "Запланировать визит", en: "Plan a visit", ky: "Ташрифти пландоо" },
  "To'lov yozish": { ru: "Записать оплату", en: "Record a payment", ky: "Төлөм жазуу" },
  "{warehouse} dan ko'chirish": { ru: "Переместить из {warehouse}", en: "Transfer from {warehouse}", ky: "{warehouse} дан которуу" },
  "Omborga qaytarish": { ru: "Вернуть на склад", en: "Return to warehouse", ky: "Кампага кайтаруу" },
  "{number} ({warehouse}): audit {n} kundan beri ochiq": {
    ru: "{number} ({warehouse}): аудит открыт уже {n} дн.",
    en: "{number} ({warehouse}): audit open for {n} days",
    ky: "{number} ({warehouse}): аудит {n} күндөн бери ачык",
  },
  "Hisoblashni yakunlang yoki auditorni almashtiring.": {
    ru: "Завершите пересчёт или смените аудитора.",
    en: "Finish counting or reassign the auditor.",
    ky: "Эсептөөнү аяктаңыз же аудиторду алмаштырыңыз.",
  },
  "{number} ({warehouse}): tasdiq kutmoqda": {
    ru: "{number} ({warehouse}): ждёт утверждения",
    en: "{number} ({warehouse}): awaiting approval",
    ky: "{number} ({warehouse}): ырастоону күтүүдө",
  },
  "Yakunlangan auditni ko'rib chiqing va tasdiqlang.": {
    ru: "Просмотрите завершённый аудит и утвердите его.",
    en: "Review the completed audit and approve it.",
    ky: "Аяктаган аудитти карап чыгып, ырастаңыз.",
  },
  "{number} ({warehouse}) farq: {sum} so'm": { ru: "{number} ({warehouse}) расхождение: {sum} сум", en: "{number} ({warehouse}) difference: UZS {sum}", ky: "{number} ({warehouse}) айырма: {sum} сум" },
  "Kamomad aniqlangan — mas'ul shaxs bilan tushuntirish xati oling.": {
    ru: "Выявлена недостача — возьмите объяснительную у ответственного лица.",
    en: "Shortage found — get a written explanation from the person in charge.",
    ky: "Жетишпестик аныкталды — жооптуу адамдан түшүндүрмө кат алыңыз.",
  },
  "Ortiqcha tovar — kirim hujjatlarini tekshiring.": { ru: "Излишек товара — проверьте приходные документы.", en: "Surplus stock — check the inbound documents.", ky: "Ашыкча товар — кирим документтерин текшериңиз." },

  // sales
  "{name} rejadan ortda": { ru: "{name} отстаёт от плана", en: "{name} is behind plan", ky: "{name} пландан артта" },
  "{name} rejadan oldinda": { ru: "{name} опережает план", en: "{name} is ahead of plan", ky: "{name} пландан алдыда" },
  "Reja {plan} so'm, bajarildi {done}% (kutilgan {expected}%).": {
    ru: "План {plan} сум, выполнено {done}% (ожидалось {expected}%).",
    en: "Plan UZS {plan}, done {done}% (expected {expected}%).",
    ky: "План {plan} сум, аткарылды {done}% (күтүлгөн {expected}%).",
  },
  "Reja {plan} so'm, bajarildi {done}% (kutilgan {expected}%). Yetishmayotgan {gap} so'm.": {
    ru: "План {plan} сум, выполнено {done}% (ожидалось {expected}%). Не хватает {gap} сум.",
    en: "Plan UZS {plan}, done {done}% (expected {expected}%). Shortfall UZS {gap}.",
    ky: "План {plan} сум, аткарылды {done}% (күтүлгөн {expected}%). Жетишпеген {gap} сум.",
  },
  "{name} {n} kundan beri buyurtma bermadi": { ru: "{name} не заказывает уже {n} дн.", en: "{name} has not ordered for {n} days", ky: "{name} {n} күндөн бери буйрутма берген жок" },
  "{agent} · {region} — tashrif rejalashtiring yoki aksiya taklif qiling.": {
    ru: "{agent} · {region} — запланируйте визит или предложите акцию.",
    en: "{agent} · {region} — plan a visit or offer a promotion.",
    ky: "{agent} · {region} — барууну пландаштырыңыз же акция сунуштаңыз.",
  },
  "Agent biriktirilmagan · {region} — tashrif rejalashtiring yoki aksiya taklif qiling.": {
    ru: "Агент не назначен · {region} — запланируйте визит или предложите акцию.",
    en: "No agent assigned · {region} — plan a visit or offer a promotion.",
    ky: "Агент бекитилген эмес · {region} — барууну пландаштырыңыз же акция сунуштаңыз.",
  },
  "Keyingi oy prognozi: {sum} so'm": { ru: "Прогноз на следующий месяц: {sum} сум", en: "Next month forecast: UZS {sum}", ky: "Кийинки айдын божомолу: {sum} сум" },
  "So'nggi 6 oylik sotuv trendi asosida hisoblandi.": { ru: "Рассчитано по тренду продаж за последние 6 месяцев.", en: "Based on the sales trend of the last 6 months.", ky: "Акыркы 6 айдагы сатуу тренди боюнча эсептелди." },

  // logistics
  "{n} ta yetkazish kechikmoqda": { ru: "Опаздывают доставки: {n}", en: "{n} deliveries are late", ky: "{n} жеткирүү кечигүүдө" },
  "Rejalashtirilgan sanadan o'tib ketgan. Kuryerlarni qayta taqsimlang.": {
    ru: "Плановая дата прошла. Перераспределите курьеров.",
    en: "The planned date has passed. Reassign couriers.",
    ky: "Пландалган күн өтүп кетти. Курьерлерди кайра бөлүштүрүңүз.",
  },
  "{n} ta yetkazish muvaffaqiyatsiz": { ru: "Неудачные доставки: {n}", en: "{n} deliveries failed", ky: "{n} жеткирүү ийгиликсиз" },
  "Sabablarni aniqlang va qayta yetkazishni rejalashtiring.": { ru: "Выясните причины и запланируйте повторную доставку.", en: "Find the causes and plan a redelivery.", ky: "Себептерин аныктап, кайра жеткирүүнү пландаштырыңыз." },
  "{client}: buyurtma {order} kechikmoqda ({n} kun)": {
    ru: "{client}: заказ {order} опаздывает ({n} дн.)",
    en: "{client}: order {order} is late ({n} days)",
    ky: "{client}: {order} буйрутмасы кечигүүдө ({n} күн)",
  },
  "Kuryer: {courier} · holat: {status} · reja: {date}.": {
    ru: "Курьер: {courier} · статус: {status} · план: {date}.",
    en: "Courier: {courier} · status: {status} · scheduled: {date}.",
    ky: "Курьер: {courier} · абал: {status} · план: {date}.",
  },
  "{client}: buyurtma {order} muvaffaqiyatsiz": {
    ru: "{client}: заказ {order} не доставлен",
    en: "{client}: order {order} failed",
    ky: "{client}: {order} буйрутмасы ийгиликсиз",
  },
  "Kuryer: {courier} · sabab: {note}.": {
    ru: "Курьер: {courier} · причина: {note}.",
    en: "Courier: {courier} · reason: {note}.",
    ky: "Курьер: {courier} · себеп: {note}.",
  },
  "Kuryer: {courier} · sabab ko'rsatilmagan.": {
    ru: "Курьер: {courier} · причина не указана.",
    en: "Courier: {courier} · no reason given.",
    ky: "Курьер: {courier} · себеп көрсөтүлгөн эмес.",
  },
  "Kuryer biriktirish": { ru: "Назначить курьера", en: "Assign courier", ky: "Курьерди бекитүү" },
  "Qoralama reys": { ru: "Черновик рейса", en: "Draft trip", ky: "Рейс черновиги" },
  "{n} ta kechikkan yetkazishdan qoralama reys": {
    ru: "Черновик рейса из {n} опаздывающих доставок",
    en: "Draft trip from {n} late deliveries",
    ky: "{n} кечиккен жеткирүүдөн рейс черновиги",
  },
  "{client}: buyurtma {order}": { ru: "{client}: заказ {order}", en: "{client}: order {order}", ky: "{client}: {order} буйрутмасы" },
} satisfies Record<string, Entry>;

export type InsightKey = keyof typeof INSIGHTS;
