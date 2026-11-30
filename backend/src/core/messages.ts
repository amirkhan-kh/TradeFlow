/**
 * API messages. Key = the Uzbek (Latin) text the code throws; `{name}` slots match the filled-in values.
 * `cy` overrides the automatic Uzbek Cyrillic transliteration.
 */
export interface Entry {
  ru: string;
  en: string;
  ky: string;
  cy?: string;
}

export const MESSAGES: Record<string, Entry> = {
  // core
  Topilmadi: { ru: "Не найдено", en: "Not found", ky: "Табылган жок" },
  "Ma'lumotlar noto'g'ri": { ru: "Неверные данные", en: "Invalid data", ky: "Маалыматтар туура эмес" },
  "Bunday yozuv allaqachon mavjud": { ru: "Такая запись уже существует", en: "This record already exists", ky: "Мындай жазуу мурунтан эле бар" },
  "Bog'langan yozuv topilmadi": { ru: "Связанная запись не найдена", en: "Linked record not found", ky: "Байланышкан жазуу табылган жок" },
  "Server xatosi": { ru: "Ошибка сервера", en: "Server error", ky: "Сервер катасы" },
  "Avtorizatsiya talab qilinadi": { ru: "Требуется авторизация", en: "Authorization required", ky: "Авторизация талап кылынат" },
  "Sessiya muddati tugagan": { ru: "Срок сессии истёк", en: "Session expired", ky: "Сессиянын мөөнөтү бүттү" },
  "Sessiya bekor qilingan — qaytadan kiring": { ru: "Сессия отозвана — войдите снова", en: "Session revoked — sign in again", ky: "Сессия жокко чыгарылды — кайра кириңиз" },
  "Ruxsat yo'q": { ru: "Нет доступа", en: "Access denied", ky: "Уруксат жок" },
  "Savol bo'sh": { ru: "Вопрос пуст", en: "Question is empty", ky: "Суроо бош" },
  "LLM sozlanmagan — OPENROUTER_API_KEY kerak": {
    ru: "LLM не настроен — нужен OPENROUTER_API_KEY",
    en: "LLM not configured — OPENROUTER_API_KEY required",
    ky: "LLM жөндөлгөн эмес — OPENROUTER_API_KEY керек",
  },
  "LLM sozlanmagan — GEMINI_API_KEY kerak (tekin: aistudio.google.com/apikey)": {
    ru: "LLM не настроен — нужен GEMINI_API_KEY (бесплатно: aistudio.google.com/apikey)",
    en: "LLM not configured — GEMINI_API_KEY required (free: aistudio.google.com/apikey)",
    ky: "LLM жөндөлгөн эмес — GEMINI_API_KEY керек (акысыз: aistudio.google.com/apikey)",
  },
  "Ollama ishlamayapti — ollama serve va model yuklang (masalan: ollama pull qwen2.5)": {
    ru: "Ollama не запущена — выполните ollama serve и загрузите модель (например: ollama pull qwen2.5)",
    en: "Ollama is down — run ollama serve and pull a model (e.g. ollama pull qwen2.5)",
    ky: "Ollama иштебейт — ollama serve жана модель жүктөңүз (мис.: ollama pull qwen2.5)",
  },
  "Gemini javob bermadi — GEMINI_API_KEY va internetni tekshiring": {
    ru: "Gemini не ответил — проверьте GEMINI_API_KEY и интернет",
    en: "Gemini did not respond — check GEMINI_API_KEY and network",
    ky: "Gemini жооп берген жок — GEMINI_API_KEY жана интернетти текшериңиз",
  },
  "Gemini ga ulanib bo'lmadi — internetni tekshiring": {
    ru: "Не удалось подключиться к Gemini — проверьте интернет",
    en: "Could not reach Gemini — check your network",
    ky: "Gemini ге байланышуу болбоду — интернетти текшериңиз",
  },
  "LLM ga ulanib bo'lmadi — internetni tekshiring": {
    ru: "Не удалось подключиться к LLM — проверьте интернет",
    en: "Could not reach LLM — check your network",
    ky: "LLM ге байланышуу болбоду — интернетти текшериңиз",
  },
  "Gemini kaliti noto'g'ri yoki ruxsat yo'q — GEMINI_API_KEY ni tekshiring (aistudio.google.com/apikey)": {
    ru: "Неверный ключ Gemini или нет доступа — проверьте GEMINI_API_KEY (aistudio.google.com/apikey)",
    en: "Invalid Gemini key or no access — check GEMINI_API_KEY (aistudio.google.com/apikey)",
    ky: "Gemini ачкычы туура эмес же уруксат жок — GEMINI_API_KEY текшериңиз (aistudio.google.com/apikey)",
  },
  "LLM kaliti noto'g'ri yoki ruxsat yo'q": {
    ru: "Неверный ключ LLM или нет доступа",
    en: "Invalid LLM key or no access",
    ky: "LLM ачкычы туура эмес же уруксат жок",
  },
  "LLM limiti to'ldi — bir daqiqadan keyin qayta urinib ko'ring": {
    ru: "Лимит LLM исчерпан — повторите через минуту",
    en: "LLM rate limit hit — try again in a minute",
    ky: "LLM лимити түгөндү — бир мүнөттөн кийин кайра аракет кылыңыз",
  },
  "Gemini hozir band (yuqori yuk) — bir daqiqadan keyin qayta urinib ko'ring": {
    ru: "Gemini сейчас перегружен — повторите через минуту",
    en: "Gemini is busy (high demand) — try again in a minute",
    ky: "Gemini азыр бош эмес (жогорку жүк) — бир мүнөттөн кийин кайра аракет кылыңыз",
  },
  "LLM modeli topilmadi — LLM_MODEL ni tekshiring": {
    ru: "Модель LLM не найдена — проверьте LLM_MODEL",
    en: "LLM model not found — check LLM_MODEL",
    ky: "LLM модели табылган жок — LLM_MODEL текшериңиз",
  },
  "LLM javob bermadi": { ru: "LLM не ответил", en: "LLM did not respond", ky: "LLM жооп берген жок" },
  "LLM juda ko'p tool chaqirdi": {
    ru: "LLM слишком много раз вызвал инструменты",
    en: "LLM called too many tools",
    ky: "LLM өтө көп курал чакырды",
  },
  "Juda ko'p so'rov — bir daqiqadan keyin qayta urinib ko'ring": {
    ru: "Слишком много запросов — повторите через минуту",
    en: "Too many requests — try again in a minute",
    ky: "Өтө көп сурам — бир мүнөттөн кийин кайра аракет кылыңыз",
  },

  // auth
  "Ko'p noto'g'ri urinish. {n} daqiqadan keyin qayta urinib ko'ring": {
    ru: "Слишком много неверных попыток. Повторите через {n} мин.",
    en: "Too many failed attempts. Try again in {n} min.",
    ky: "Өтө көп туура эмес аракет. {n} мүнөттөн кийин кайра аракет кылыңыз",
  },
  "Login yoki parol noto'g'ri": { ru: "Неверный логин или пароль", en: "Wrong username or password", ky: "Логин же сырсөз туура эмес" },
  "Hisobingiz bloklangan — administratorga murojaat qiling": { ru: "Ваш аккаунт заблокирован — обратитесь к администратору", en: "Your account is blocked — contact the administrator", ky: "Аккаунтуңуз бөгөттөлгөн — администраторго кайрылыңыз" },
  "Foydalanuvchi topilmadi": { ru: "Пользователь не найден", en: "User not found", ky: "Колдонуучу табылган жок" },
  "Joriy parol noto'g'ri": { ru: "Текущий пароль неверен", en: "Current password is wrong", ky: "Учурдагы сырсөз туура эмес" },
  "Yangi parol joriy paroldan farq qilishi kerak": { ru: "Новый пароль должен отличаться от текущего", en: "The new password must differ from the current one", ky: "Жаңы сырсөз учурдагыдан айырмаланышы керек" },

  // users
  "Kamida bitta faol administrator qolishi kerak": { ru: "Должен остаться хотя бы один активный администратор", en: "At least one active administrator must remain", ky: "Жок дегенде бир активдүү администратор калышы керек" },
  "Xodim topilmadi": { ru: "Сотрудник не найден", en: "Staff member not found", ky: "Кызматкер табылган жок" },
  "Xodim topilmadi yoki bu vazifaga mos emas": { ru: "Сотрудник не найден или не подходит для этой задачи", en: "Staff member not found or not eligible for this assignment", ky: "Кызматкер табылган жок же бул тапшырмага ылайык эмес" },
  "O'z rolingizni o'zgartira olmaysiz": { ru: "Нельзя изменить собственную роль", en: "You cannot change your own role", ky: "Өз ролуңузду өзгөртө албайсыз" },
  "O'zingizni bloklay olmaysiz": { ru: "Нельзя заблокировать самого себя", en: "You cannot block yourself", ky: "Өзүңүздү бөгөттөй албайсыз" },

  // orders, stock, clients, payments
  "Mijoz topilmadi": { ru: "Клиент не найден", en: "Client not found", ky: "Кардар табылган жок" },
  "Tovar #{id} topilmadi yoki faol emas": { ru: "Товар #{id} не найден или неактивен", en: "Product #{id} not found or inactive", ky: "Товар #{id} табылган жок же активдүү эмес" },
  "Mijozning kredit limiti oshib ketadi. Avval qarzni undiring.": { ru: "Будет превышен кредитный лимит клиента. Сначала взыщите долг.", en: "The client's credit limit would be exceeded. Collect the debt first.", ky: "Кардардын кредиттик лимити ашып кетет. Адегенде карызды өндүрүңүз." },
  "Buyurtma topilmadi": { ru: "Заказ не найден", en: "Order not found", ky: "Буйрутма табылган жок" },
  "\"{from}\" holatidan \"{to}\" holatiga o'tib bo'lmaydi": { ru: "Нельзя перейти из статуса «{from}» в «{to}»", en: "Cannot move from \"{from}\" to \"{to}\"", ky: "\"{from}\" абалынан \"{to}\" абалына өтүүгө болбойт" },
  "Ko'chirish uchun boshqa omborni tanlang": { ru: "Для перемещения выберите другой склад", en: "Pick a different warehouse for the transfer", ky: "Которуу үчүн башка кампаны тандаңыз" },
  "Omborda yetarli bo'sh qoldiq yo'q": { ru: "На складе недостаточно свободного остатка", en: "Not enough free stock in the warehouse", ky: "Кампада бош калдык жетишсиз" },
  "Buyurtma uchun qoldiq yetarli emas": { ru: "Недостаточно остатка для заказа", en: "Not enough stock for the order", ky: "Буйрутма үчүн калдык жетишсиз" },
  "Yetkazish topilmadi": { ru: "Доставка не найдена", en: "Delivery not found", ky: "Жеткирүү табылган жок" },
  "INN 9 yoki 14 ta raqam": { ru: "ИНН — 9 или 14 цифр", en: "TIN must be 9 or 14 digits", ky: "ИНН — 9 же 14 сан" },
  "Didox integratsiyasi ulanmagan": { ru: "Интеграция Didox не подключена", en: "Didox integration is not connected", ky: "Didox интеграциясы туташтырылган эмес" },
  "Soliq bazasidan olinmadi: {reason}": { ru: "Не удалось получить из налоговой базы: {reason}", en: "Could not fetch from the tax registry: {reason}", ky: "Салык базасынан алынган жок: {reason}" },

  // territories
  "Hudud topilmadi": { ru: "Территория не найдена", en: "Territory not found", ky: "Аймак табылган жок" },
  "Hudud topilmadi yoki faol emas": {
    ru: "Территория не найдена или неактивна",
    en: "Territory not found or inactive",
    ky: "Аймак табылган жок же активдүү эмес",
  },
  "Hudud o'zini ota qila olmaydi": {
    ru: "Территория не может быть родителем самой себе",
    en: "A territory cannot be its own parent",
    ky: "Аймак өзүнө ата боло албайт",
  },
  "Ota hudud topilmadi": { ru: "Родительская территория не найдена", en: "Parent territory not found", ky: "Ата аймак табылган жок" },
  "Ota hudud faol emas": { ru: "Родительская территория неактивна", en: "Parent territory is inactive", ky: "Ата аймак активдүү эмес" },
  "Bunday hudud kodi allaqachon mavjud": {
    ru: "Такой код территории уже существует",
    en: "This territory code already exists",
    ky: "Мындай аймак коду мурунтан бар",
  },
  "Hudud yoki region majburiy": {
    ru: "Территория или регион обязательны",
    en: "Territory or region is required",
    ky: "Аймак же регион милдеттүү",
  },
  "territory_id noto'g'ri": { ru: "Некорректный territory_id", en: "Invalid territory_id", ky: "territory_id туура эмес" },
  "Kenglik va uzunlik juft bo'lishi kerak": {
    ru: "Широта и долгота должны быть парой",
    en: "Latitude and longitude must both be set or both empty",
    ky: "Кеңдик жана узундук жуп болушу керек",
  },
  "Kenglik noto'g'ri": { ru: "Некорректная широта", en: "Invalid latitude", ky: "Кеңдик туура эмес" },
  "Uzunlik noto'g'ri": { ru: "Некорректная долгота", en: "Invalid longitude", ky: "Узундук туура эмес" },
  "Kenglik -90…90": { ru: "Широта −90…90", en: "Latitude −90…90", ky: "Кеңдик −90…90" },
  "Uzunlik -180…180": { ru: "Долгота −180…180", en: "Longitude −180…180", ky: "Узундук −180…180" },
  "Katalog turi topilmadi": { ru: "Тип каталога не найден", en: "Catalog type not found", ky: "Каталог түрү табылган жок" },
  "Katalog yozuvi topilmadi": { ru: "Запись каталога не найдена", en: "Catalog entry not found", ky: "Каталог жазуусу табылган жок" },
  "Bunday katalog yozuvi allaqachon mavjud": {
    ru: "Такая запись каталога уже существует",
    en: "This catalog entry already exists",
    ky: "Мындай каталог жазуусу мурунтан бар",
  },
  "kind noto'g'ri": { ru: "Некорректный kind", en: "Invalid kind", ky: "kind туура эмес" },
  "Kategoriya topilmadi yoki faol emas": {
    ru: "Категория не найдена или неактивна",
    en: "Category not found or inactive",
    ky: "Категория табылган жок же активдүү эмес",
  },
  "Kategoriya majburiy": { ru: "Категория обязательна", en: "Category is required", ky: "Категория милдеттүү" },
  "Kanal topilmadi yoki faol emas": {
    ru: "Канал не найден или неактивен",
    en: "Channel not found or inactive",
    ky: "Канал табылган жок же активдүү эмес",
  },
  "Kompaniya profili topilmadi": {
    ru: "Профиль компании не найден",
    en: "Company profile not found",
    ky: "Компания профили табылган жок",
  },
  "Tashrif topilmadi": { ru: "Визит не найден", en: "Visit not found", ky: "Баруу табылган жок" },
  "Tashrif allaqachon yakunlangan": {
    ru: "Визит уже завершён",
    en: "Visit is already closed",
    ky: "Баруу мурунтан эле аяктаган",
  },
  "Kamida bitta mijoz tanlang": {
    ru: "Выберите хотя бы одного клиента",
    en: "Select at least one client",
    ky: "Жок дегенде бир кардарды тандаңыз",
  },
  "Sana noto'g'ri": { ru: "Некорректная дата", en: "Invalid date", ky: "Дата туура эмес" },
  "agent_id noto'g'ri": { ru: "Некорректный agent_id", en: "Invalid agent_id", ky: "agent_id туура эмес" },
  "Rad sababi topilmadi": { ru: "Причина отказа не найдена", en: "Refusal reason not found", ky: "Баш тартуу себеби табылган жок" },
  "status noto'g'ri": { ru: "Некорректный status", en: "Invalid status", ky: "status туура эмес" },
  "Faqat JPEG, PNG yoki WebP ruxsat etiladi": {
    ru: "Разрешены только JPEG, PNG или WebP",
    en: "Only JPEG, PNG or WebP are allowed",
    ky: "Жалгыз JPEG, PNG же WebP уруксат",
  },
  "Rasm base64 noto'g'ri": { ru: "Некорректный base64 изображения", en: "Invalid image base64", ky: "Сүрөт base64 туура эмес" },
  "Rasm bo'sh": { ru: "Пустое изображение", en: "Empty image", ky: "Сүрөт бош" },
  "Rasm 2.5 MB dan katta": { ru: "Изображение больше 2.5 МБ", en: "Image larger than 2.5 MB", ky: "Сүрөт 2.5 МБ дан чоң" },
  "Rasm majburiy": { ru: "Изображение обязательно", en: "Image is required", ky: "Сүрөт милдеттүү" },
  "Rasm topilmadi": { ru: "Изображение не найдено", en: "Image not found", ky: "Сүрөт табылган жок" },
  "Foto hisobot topilmadi": { ru: "Фотоотчёт не найден", en: "Photo report not found", ky: "Фото отчёт табылган жок" },
  "Foto kategoriya topilmadi yoki faol emas": {
    ru: "Категория фото не найдена или неактивна",
    en: "Photo category not found or inactive",
    ky: "Фото категория табылган жок же активдүү эмес",
  },
  "client_id noto'g'ri": { ru: "Некорректный client_id", en: "Invalid client_id", ky: "client_id туура эмес" },
  "category_id noto'g'ri": { ru: "Некорректный category_id", en: "Invalid category_id", ky: "category_id туура эмес" },
  "visit_id noto'g'ri": { ru: "Некорректный visit_id", en: "Invalid visit_id", ky: "visit_id туура эмес" },





  // warehouses, products, audits, leads
  "Ombor topilmadi": { ru: "Склад не найден", en: "Warehouse not found", ky: "Кампа табылган жок" },
  "Ombor topilmadi yoki faol emas": { ru: "Склад не найден или неактивен", en: "Warehouse not found or inactive", ky: "Кампа табылган жок же активдүү эмес" },
  "Tovar topilmadi": { ru: "Товар не найден", en: "Product not found", ky: "Товар табылган жок" },
  "Audit topilmadi": { ru: "Аудит не найден", en: "Audit not found", ky: "Аудит табылган жок" },
  "Bu omborda allaqachon ochiq audit bor": {
    ru: "На этом складе уже есть открытый аудит",
    en: "This warehouse already has an open audit",
    ky: "Бул кампада мурунтан эле ачык аудит бар",
  },
  "Yakunlangan auditni o'zgartirib bo'lmaydi": { ru: "Завершённый аудит нельзя изменить", en: "A completed audit cannot be changed", ky: "Аяктаган аудитти өзгөртүүгө болбойт" },
  "Audit allaqachon yakunlangan": { ru: "Аудит уже завершён", en: "The audit is already completed", ky: "Аудит мурунтан эле аяктаган" },
  "{n} ta pozitsiya hali sanalmagan": { ru: "Не пересчитано позиций: {n}", en: "{n} items are not counted yet", ky: "{n} позиция али эсептеле элек" },
  "Faqat yakunlangan audit tasdiqlanadi": { ru: "Утвердить можно только завершённый аудит", en: "Only a completed audit can be approved", ky: "Аяктаган аудит гана ырасталат" },
  "Lid topilmadi": { ru: "Лид не найден", en: "Lead not found", ky: "Лид табылган жок" },

  // integrations
  "Integratsiya topilmadi yoki o'chirilgan": { ru: "Интеграция не найдена или отключена", en: "Integration not found or disabled", ky: "Интеграция табылган жок же өчүрүлгөн" },
  "Bunday ma'lumotlar to'plami yo'q": { ru: "Такого набора данных нет", en: "No such dataset", ky: "Мындай маалымат топтому жок" },
  "Bunday fayl yo'q": { ru: "Такого файла нет", en: "No such file", ky: "Мындай файл жок" },
  "Noma'lum integratsiya turi: {key}": { ru: "Неизвестный тип интеграции: {key}", en: "Unknown integration type: {key}", ky: "Белгисиз интеграция түрү: {key}" },
  "“{field}” majburiy": { ru: "«{field}» — обязательное поле", en: "“{field}” is required", ky: "“{field}” милдеттүү" },
  "“{field}” https:// bilan boshlanishi kerak": { ru: "«{field}» должно начинаться с https://", en: "“{field}” must start with https://", ky: "“{field}” https:// менен башталышы керек" },
  "{name} bu hodisalarni qabul qilmaydi: {list}": { ru: "{name} не принимает эти события: {list}", en: "{name} does not accept these events: {list}", ky: "{name} бул окуяларды кабыл албайт: {list}" },
  "Integratsiya topilmadi": { ru: "Интеграция не найдена", en: "Integration not found", ky: "Интеграция табылган жок" },
  "{name} uchun qo'lda sinxronlash yo'q": { ru: "Для {name} нет ручной синхронизации", en: "{name} has no manual sync", ky: "{name} үчүн кол менен шайкештирүү жок" },
  "Integratsiya o'chirilgan": { ru: "Интеграция отключена", en: "Integration is disabled", ky: "Интеграция өчүрүлгөн" },
  "Faqat muvaffaqiyatsiz vazifani qayta yuborish mumkin": { ru: "Повторно отправить можно только неудачную задачу", en: "Only a failed job can be resent", ky: "Ийгиликсиз тапшырманы гана кайра жөнөтүүгө болот" },
  "Ombor kodi topilmadi: {code}": { ru: "Код склада не найден: {code}", en: "Warehouse code not found: {code}", ky: "Кампанын коду табылган жок: {code}" },

  // integration test / sync results and job errors
  "{host}: javob kelmadi (timeout)": { ru: "{host}: нет ответа (таймаут)", en: "{host}: no response (timeout)", ky: "{host}: жооп келген жок (таймаут)" },
  "{name} hodisa qabul qilmaydi": { ru: "{name} не принимает события", en: "{name} does not accept events", ky: "{name} окуя кабыл албайт" },
  "Do'konlar: {list}": { ru: "Магазины: {list}", en: "Shops: {list}", ky: "Дүкөндөр: {list}" },
  "Do'konlar topilmadi": { ru: "Магазины не найдены", en: "No shops found", ky: "Дүкөндөр табылган жок" },
  "Uzum: {changed} ta SKU yangilandi, {same} ta o'zgarmadi, {unmatched} ta mos kelmadi": {
    ru: "Uzum: обновлено SKU — {changed}, без изменений — {same}, не сопоставлено — {unmatched}",
    en: "Uzum: {changed} SKUs updated, {same} unchanged, {unmatched} unmatched",
    ky: "Uzum: {changed} SKU жаңыланды, {same} өзгөргөн жок, {unmatched} дал келген жок",
  },
  "Fayllar tayyor: sku.csv — {n} qator": { ru: "Файлы готовы: sku.csv — строк: {n}", en: "Files ready: sku.csv — {n} rows", ky: "Файлдар даяр: sku.csv — {n} сап" },
  "Yuklash URL kiritilmagan — fayllarni URL'lar orqali yuklab oling": {
    ru: "URL загрузки не указан — скачайте файлы по ссылкам",
    en: "No upload URL set — download the files from the URLs",
    ky: "Жүктөө URL киргизилген эмес — файлдарды URL'дер аркылуу жүктөп алыңыз",
  },
  "{n} ta fayl yuklandi": { ru: "Загружено файлов: {n}", en: "{n} files uploaded", ky: "{n} файл жүктөлдү" },
  "Eskiz token olindi": { ru: "Токен Eskiz получен", en: "Eskiz token received", ky: "Eskiz токени алынды" },
  "@{name} xabar yubordi": { ru: "@{name} отправил сообщение", en: "@{name} sent a message", ky: "@{name} билдирүү жөнөттү" },
  "{db} bazasiga kirildi": { ru: "Вход в базу {db} выполнен", en: "Signed in to {db}", ky: "{db} базасына кирилди" },
  "Karta/o'tkazma uchun 'transfer_account' sozlanmagan": {
    ru: "Для карт/переводов не настроен 'transfer_account'",
    en: "'transfer_account' is not set for card/transfer payments",
    ky: "Карта/которуу үчүн 'transfer_account' жөндөлгөн эмес",
  },
  "Webhook ping qabul qilindi": { ru: "Webhook ping принят", en: "Webhook ping received", ky: "Webhook ping кабыл алынды" },
  "Feed URL'lar tayyor. Power BI'da Get Data → Web orqali ulang.": {
    ru: "Feed URL готовы. Подключите в Power BI через Get Data → Web.",
    en: "Feed URLs are ready. Connect them in Power BI via Get Data → Web.",
    ky: "Feed URL'дер даяр. Power BI'да Get Data → Web аркылуу туташтырыңыз.",
  },
  "Streaming dataset javob berdi": { ru: "Streaming dataset ответил", en: "Streaming dataset responded", ky: "Streaming dataset жооп берди" },
  "CSV URL'lar tayyor. Google Sheets'da =IMPORTDATA(\"URL\") bilan ulang.": {
    ru: "CSV URL готовы. Подключите в Google Sheets через =IMPORTDATA(\"URL\").",
    en: "CSV URLs are ready. Connect them in Google Sheets with =IMPORTDATA(\"URL\").",
    ky: "CSV URL'дер даяр. Google Sheets'те =IMPORTDATA(\"URL\") менен туташтырыңыз.",
  },
  "Servis {id}: Prepare va Complete URL'larni Click kabinetiga kiriting": {
    ru: "Сервис {id}: укажите Prepare и Complete URL в кабинете Click",
    en: "Service {id}: enter the Prepare and Complete URLs in the Click dashboard",
    ky: "Кызмат {id}: Prepare жана Complete URL'дерди Click кабинетине киргизиңиз",
  },
  "Ulandi: {name}": { ru: "Подключено: {name}", en: "Connected: {name}", ky: "Туташты: {name}" },
  "Tovarlar: {created} yangi, {updated} yangilandi": { ru: "Товары: новых — {created}, обновлено — {updated}", en: "Products: {created} new, {updated} updated", ky: "Товарлар: {created} жаңы, {updated} жаңыланды" },
  "Tovarlar: {created} yangi, {updated} yangilandi; qoldiq: {changed} ta o'zgardi": {
    ru: "Товары: новых — {created}, обновлено — {updated}; остатки: изменено — {changed}",
    en: "Products: {created} new, {updated} updated; stock: {changed} changed",
    ky: "Товарлар: {created} жаңы, {updated} жаңыланды; калдык: {changed} өзгөрдү",
  },
  "iiko: tashkilot topilmadi — Organization ID ni tekshiring": {
    ru: "iiko: организация не найдена — проверьте Organization ID",
    en: "iiko: organization not found — check the Organization ID",
    ky: "iiko: уюм табылган жок — Organization ID текшериңиз",
  },
  "Tashkilot: {name}": { ru: "Организация: {name}", en: "Organization: {name}", ky: "Уюм: {name}" },
  "{name}: {created} ta yangi, {updated} ta yangilandi": { ru: "{name}: новых — {created}, обновлено — {updated}", en: "{name}: {created} new, {updated} updated", ky: "{name}: {created} жаңы, {updated} жаңыланды" },
  "Kiruvchi almashinuv URL'lari tayyor (1C ulardan foydalanadi)": {
    ru: "URL входящего обмена готовы (их использует 1С)",
    en: "Inbound exchange URLs are ready (1C uses them)",
    ky: "Кирүүчү алмашуу URL'дери даяр (1С аларды колдонот)",
  },
  "1C HTTP-servis javob berdi": { ru: "HTTP-сервис 1С ответил", en: "1C HTTP service responded", ky: "1С HTTP-кызматы жооп берди" },
  "Webhook URL tayyor — ATS sozlamalariga qo'shing": { ru: "Webhook URL готов — добавьте его в настройки АТС", en: "Webhook URL is ready — add it to the PBX settings", ky: "Webhook URL даяр — АТС жөндөөлөрүнө кошуңуз" },
  "Kassa {id}: endpoint URL'ni Payme kabinetiga kiriting va Sandbox'da tekshiring": {
    ru: "Касса {id}: укажите endpoint URL в кабинете Payme и проверьте в Sandbox",
    en: "Cashbox {id}: enter the endpoint URL in the Payme dashboard and test it in Sandbox",
    ky: "Касса {id}: endpoint URL'ди Payme кабинетине киргизиңиз жана Sandbox'то текшериңиз",
  },
  "Didox'ga kirildi: {name}": { ru: "Вход в Didox выполнен: {name}", en: "Signed in to Didox: {name}", ky: "Didox'ко кирилди: {name}" },
  "{name}: mijoz INN kiritilmagan — mijoz kartochkasini to'ldiring": {
    ru: "{name}: не указан ИНН клиента — заполните карточку клиента",
    en: "{name}: client TIN is missing — complete the client card",
    ky: "{name}: кардардын ИНН киргизилген эмес — кардар карточкасын толтуруңуз",
  },
  "IKPU yoki o'ram kodi yo'q: {list} — tovar kartochkasini to'ldiring": {
    ru: "Нет ИКПУ или кода упаковки: {list} — заполните карточку товара",
    en: "Missing IKPU or package code: {list} — complete the product card",
    ky: "ИКПУ же таңгак коду жок: {list} — товар карточкасын толтуруңуз",
  },
  "Bitrix24 CRM'ga ulanish bor": { ru: "Подключение к Bitrix24 CRM есть", en: "Connected to Bitrix24 CRM", ky: "Bitrix24 CRM'ге туташуу бар" },
  "Akkaunt: {name}": { ru: "Аккаунт: {name}", en: "Account: {name}", ky: "Аккаунт: {name}" },
};
