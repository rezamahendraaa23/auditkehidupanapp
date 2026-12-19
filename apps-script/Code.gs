/**
 * RÉKA (dulu Audit Kehidupan) - Google Apps Script Backend & Web Dashboard
 * Function names keep the old name on purpose: installed dashboards call them.
 *
 * Panduan lengkap: apps-script/PANDUAN-SETUP.md. Ringkasnya:
 * 1. Buat salinan template Google Sheet -> menu Ekstensi -> Apps Script.
 * 2. Pastikan ada file Code.gs dan file HTML bernama "Dashboard" (isi dengan Dashboard.html).
 * 3. Jalankan fungsi setupAuditKehidupan sekali dan izinkan aksesnya.
 * 4. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 * 5. Buka URL web app (/exec) -> isi kunci sendiri (6-32 huruf/angka) atau buat otomatis.
 * 6. Tempel URL web app dan SYNC_KEY di aplikasi RÉKA: Pengaturan -> Cadangan.
 */

/**
 * Versi kode ini. Selalu sama dengan versi aplikasi RÉKA yang membawanya (dicek oleh tes).
 * Pembaruan otomatis: aplikasi meminta script mengunduh versi yang lebih baru dari rilis
 * GitHub di bawah, isinya dicocokkan dengan sidik (SHA-256) yang dibawa aplikasi, lalu
 * disimpan di Script Properties dan dipakai sebagai ganti kode di file ini. Lihat bagian
 * "Pembaruan otomatis" di akhir file.
 */
const REKA_CODE_VERSION = '2.4.1';
const REKA_CODE_SOURCE = 'https://raw.githubusercontent.com/rezamahendraaa23/auditkehidupanapp/';

const API_INDONESIA_HOLIDAY_URL = 'https://use.apiindonesia.id/api/v1/libur';

/**
 * Transaction columns every sheet already has. Kel_Transactions put memberId right after
 * these, so columns added later go after memberId there (never in between: rows already
 * written would land under the wrong header).
 */
const TRANSACTION_BASE_COLUMNS = [
  'id', 'type', 'amount', 'date', 'categoryId', 'goalId',
  'billId', 'billPeriodId', 'note', 'createdAt', 'updatedAt', 'deletedAt',
  'periodCloseOf',
];

/** v2.4.0: a saving into a gold or stock goal (ticker or EMAS, grams or lots, price paid) */
const TRANSACTION_ASSET_COLUMNS = ['assetSymbol', 'assetQty', 'assetPrice'];

const SHEET_SCHEMAS = {
  Transactions: TRANSACTION_BASE_COLUMNS.concat(TRANSACTION_ASSET_COLUMNS),
  Categories: [
    'id', 'kind', 'name', 'icon', 'color', 'budgetType', 'budgetValue',
    'percentageBase', 'showDailyAllowance', 'isSalaryTrigger', 'sortOrder', 'createdAt', 'updatedAt', 'deletedAt', 'keywords',
    'customIconDataUrl', 'excludeFromIncomeBase',
  ],
  SavingsGoals: [
    'id', 'name', 'targetAmount', 'initialSaved', 'targetDate',
    'color', 'icon', 'createdAt', 'updatedAt', 'deletedAt',
    // v2.4.0: cash, gold or stock (blank = cash)
    'assetKind',
  ],
  RecurringBills: [
    'id', 'name', 'amount', 'dueDay', 'categoryId',
    'color', 'icon', 'active', 'createdAt', 'updatedAt', 'deletedAt',
    'brandKey', 'customLogoDataUrl',
  ],
  Holidays: ['date', 'name', 'isCustom', 'deletedAt'],
  SplitContacts: ['id', 'name', 'phoneWa', 'createdAt', 'updatedAt', 'deletedAt'],
  Periods: [
    'periodId', 'label', 'startDate', 'endDate', 'isActive',
    'totalIncome', 'salaryIncome', 'totalExpense', 'totalSavings',
    'remainingBalance', 'savingsRatePercent',
  ],
  Settings: ['key', 'value'],
  SyncMeta: ['key', 'value'],
};

/**
 * Family mode tabs. Kept out of SHEET_SCHEMAS so setupAuditKehidupan does not add them to
 * every sheet: they are created on the first family action. One family per Apps Script.
 */
const FAMILY_SHEET_SCHEMAS = {
  // v2.4.0: toMemberId (a transfer between members) and the asset columns, after memberId
  Kel_Transactions: TRANSACTION_BASE_COLUMNS.concat(['memberId', 'toMemberId'], TRANSACTION_ASSET_COLUMNS),
  Kel_Categories: SHEET_SCHEMAS.Categories,
  Kel_SavingsGoals: SHEET_SCHEMAS.SavingsGoals,
  Kel_RecurringBills: SHEET_SCHEMAS.RecurringBills,
  Kel_Members: [
    'id', 'name', 'role', 'payday', 'paydayHolidayPolicy', 'color',
    'joinedAt', 'updatedAt', 'deletedAt',
    // Added later: kept last so older sheets only gain a column (blank = true)
    'earns',
  ],
  Kel_Settings: ['key', 'value'],
  Kel_Meta: ['key', 'value'],
};

/** Actions authenticated by FAMILY_KEY (or SYNC_KEY inside the handler), routed before the SYNC_KEY gate. */
const FAMILY_ACTIONS = {
  familyCreate: true,
  familyJoin: true,
  familyPush: true,
  familyPull: true,
  familyRotateKey: true,
  familyInfo: true,
  familyRecover: true,
};

/**
 * Fixed category ids the app creates when a pay period is closed (src/engine/periodClose.ts).
 * Any member may add them to the family book, but only when they are not there yet.
 */
const FAMILY_SYSTEM_CATEGORY_IDS = {
  cat_tidak_tercatat: true,
  inc_selisih_lebih: true,
  inc_sisa_periode: true,
};

/**
 * Jalankan fungsi ini sekali dari editor Apps Script untuk membuat seluruh tab dan header Sheet.
 */
function setupAuditKehidupan() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_SCHEMAS).forEach(function (name) {
    ensureSheetWithHeader_(ss, name, SHEET_SCHEMAS[name]);
  });

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SYNC_KEY')) {
    Logger.log(
      'Tab sheet RÉKA sudah siap. SYNC_KEY belum ada: lanjutkan Deploy, lalu buka URL web app (/exec) untuk membuat kunci (6 sampai 32 huruf atau angka, atau dibuat otomatis).'
    );
  } else {
    Logger.log('Semua tab RÉKA siap digunakan dan SYNC_KEY sudah terpasang.');
  }
}

/**
 * Menyajikan Web Dashboard (data baru dikirim setelah SYNC_KEY diverifikasi di sisi server).
 */
function doGet() {
  // A downloaded newer version brings its own dashboard
  const stored = storedCodeFor_(REKA_CODE_VERSION);
  const page = stored && stored.dashboard
    ? HtmlService.createHtmlOutput(stored.dashboard)
    : HtmlService.createHtmlOutputFromFile('Dashboard');
  return page
    .setTitle('RÉKA | Dashboard Keuangan')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Endpoint API sinkronisasi dari aplikasi Android (POST text/plain JSON).
 * Mendukung action: "push" (cadangan idempoten) dan "pull" (pemulihan).
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, message: 'Body permintaan kosong.' });
    }

    const body = JSON.parse(e.postData.contents);

    // Family members only hold FAMILY_KEY, so these actions skip the SYNC_KEY gate below.
    // Each handler checks its own key.
    if (body && typeof body.action === 'string' && FAMILY_ACTIONS[body.action] === true) {
      return jsonResponse_(handleFamilyAction_(body));
    }

    if (!verifySyncKey_(body.syncKey)) {
      return jsonResponse_({
        ok: false,
        message: 'SYNC_KEY tidak cocok, atau kunci belum dibuat. Samakan kunci di aplikasi dengan kunci di dashboard web.',
      });
    }

    if (body.action === 'push') {
      return jsonResponse_(handlePush_(body.payload));
    }

    if (body.action === 'pull') {
      return jsonResponse_(handlePull_());
    }

    if (body.action === 'codeInfo') {
      return jsonResponse_(codeInfo_());
    }

    if (body.action === 'updateCode') {
      return jsonResponse_(updateCode_(body));
    }

    if (body.action === 'syncHolidays') {
      const yr = Number(body.year) || new Date().getFullYear();
      const includeJoint = body.includeJointLeave !== false;
      const overrideKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
      return jsonResponse_(syncHolidaysFromApiIndonesia(yr, includeJoint, overrideKey));
    }

    return jsonResponse_({ ok: false, message: 'Aksi tidak dikenal.' });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      message: 'Terjadi kesalahan server: ' + (err && err.message ? err.message : String(err)),
    });
  }
}

/**
 * Cek status inisialisasi awal tanpa pernah membocorkan nilai kunci rahasia.
 */
function getSetupStatus() {
  const props = PropertiesService.getScriptProperties();
  const hasSyncKey = Boolean(props.getProperty('SYNC_KEY'));
  const hasHolidayKey = Boolean(props.getProperty('API_INDONESIA_KEY'));
  let webAppUrl = '';
  try {
    webAppUrl = ScriptApp.getService().getUrl() || '';
  } catch (_e) {
    webAppUrl = '';
  }
  return {
    initialized: hasSyncKey,
    hasHolidayKey: hasHolidayKey,
    hasFamily: Boolean(props.getProperty('FAMILY_ID')),
    webAppUrl: webAppUrl,
  };
}

/**
 * Inisialisasi 1-klik dari Dashboard Web saat pertama kali dibuka:
 * membangun seluruh 8 tab Sheet dan membuat SYNC_KEY otomatis ke Script Properties.
 * Demi keamanan, fungsi ini otomatis terkunci begitu SYNC_KEY sudah pernah dibuat.
 */
function initializeAuditKehidupan(customSyncKey, optionalHolidayKey) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('SYNC_KEY')) {
      return {
        ok: false,
        message: 'SYNC_KEY sudah aktif. Masuk ke Dashboard terlebih dahulu jika ingin mengganti kunci.',
      };
    }

    const cleanedCustom = normalizeSyncKey_(typeof customSyncKey === 'string' ? customSyncKey : '');
    const customProblem = cleanedCustom ? syncKeyProblem_(cleanedCustom) : '';
    if (customProblem) {
      return {
        ok: false,
        message: customProblem + ' Atau kosongkan agar kunci dibuat otomatis.',
      };
    }

    const generatedKey = cleanedCustom || generateSyncKey_();

    setupAuditKehidupan();
    props.setProperty('SYNC_KEY', generatedKey);

    const cleanHoliday = typeof optionalHolidayKey === 'string' ? optionalHolidayKey.trim() : '';
    if (cleanHoliday) {
      props.setProperty('API_INDONESIA_KEY', cleanHoliday);
    }

    let webAppUrl = '';
    try {
      webAppUrl = ScriptApp.getService().getUrl() || '';
    } catch (_e) {
      webAppUrl = '';
    }

    return {
      ok: true,
      syncKey: generatedKey,
      syncKeyDisplay: formatSyncKey_(generatedKey),
      webAppUrl: webAppUrl,
      sheetCount: Object.keys(SHEET_SCHEMAS).length,
      message: 'Tab Google Sheet dan SYNC_KEY sudah siap.',
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Memperbarui SYNC_KEY (rotasi) atau menyimpan API_INDONESIA_KEY dari dalam Dashboard yang sudah terverifikasi.
 */
function updateServerKeys(currentSyncKey, options) {
  if (!verifySyncKey_(currentSyncKey)) {
    return {
      ok: false,
      message: 'Kunci saat ini tidak valid.',
    };
  }

  const opts = options && typeof options === 'object' ? options : {};
  const props = PropertiesService.getScriptProperties();
  let activeKey = currentSyncKey;

  if (opts.rotateSyncKey) {
    const customNext = normalizeSyncKey_(typeof opts.newSyncKey === 'string' ? opts.newSyncKey : '');
    const nextProblem = customNext ? syncKeyProblem_(customNext) : '';
    if (nextProblem) {
      return { ok: false, message: nextProblem };
    }
    activeKey = customNext || generateSyncKey_();
    props.setProperty('SYNC_KEY', activeKey);
  }

  if (typeof opts.holidayApiKey === 'string' && opts.holidayApiKey.trim()) {
    props.setProperty('API_INDONESIA_KEY', opts.holidayApiKey.trim());
  }

  return {
    ok: true,
    syncKey: activeKey,
    syncKeyDisplay: formatSyncKey_(normalizeSyncKey_(activeKey)),
    hasHolidayKey: Boolean(props.getProperty('API_INDONESIA_KEY')),
    message: opts.rotateSyncKey
      ? 'SYNC_KEY baru aktif. Ganti juga kunci di aplikasi RÉKA: Pengaturan, Cadangan.'
      : 'Pengaturan kunci server berhasil diperbarui.',
  };
}

/**
 * Trigger sinkronisasi hari libur SKB 3 Menteri dari dalam Dashboard yang sudah terbuka.
 */
function runDashboardHolidaySync(currentSyncKey, year, includeJointLeave) {
  if (!verifySyncKey_(currentSyncKey)) {
    return { ok: false, message: 'Sesi kunci tidak valid.' };
  }
  return syncHolidaysFromApiIndonesia(year, includeJointLeave !== false, '');
}

/**
 * Dipanggil oleh Dashboard.html via google.script.run setelah pengguna memasukkan SYNC_KEY.
 */
function getDashboardData(syncKey) {
  if (!verifySyncKey_(syncKey)) {
    return {
      ok: false,
      message: 'SYNC_KEY salah. Cek lagi kuncinya; huruf besar/kecil, spasi, dan tanda hubung tidak berpengaruh.',
    };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pulled = readFullPayloadFromSheets_(ss);
  const meta = readKeyValueSheet_(ensureSheetWithHeader_(ss, 'SyncMeta', SHEET_SCHEMAS.SyncMeta));

  // google.script.run cannot return Date objects (the browser then receives null), and
  // Sheets turns date-like text such as "2026-12-01" into dates. A JSON round trip turns
  // every Date into an ISO string and drops undefined fields.
  return JSON.parse(JSON.stringify({
    ok: true,
    syncedAt: meta.lastSyncedAt || null,
    payload: pulled,
  }));
}

/**
 * Dashboard.html, Keluarga view: the family book for the pengelola (proven by SYNC_KEY).
 * Returns { ok, hasFamily, syncedAt, family, holidays } or { ok: true, hasFamily: false }.
 * holidays come from the pengelola's own Holidays tab, for moving the family pay date.
 */
function getFamilyDashboardData(syncKey) {
  if (!verifySyncKey_(syncKey)) {
    return {
      ok: false,
      message: 'SYNC_KEY salah. Cek lagi kuncinya; huruf besar/kecil, spasi, dan tanda hubung tidak berpengaruh.',
    };
  }
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('FAMILY_ID') || !props.getProperty('FAMILY_KEY')) {
    return { ok: true, hasFamily: false };
  }

  // Under the lock so the dashboard never reads tabs that a push is halfway through rewriting
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const meta = readFamilyMeta_(ss);
    const family = readFamilyPayload_(ss, readFamilyMembers_(ss));
    // Same JSON round trip as getDashboardData: no Date objects, no undefined fields
    return JSON.parse(JSON.stringify({
      ok: true,
      hasFamily: true,
      syncedAt: meta.lastSyncedAt || null,
      family: family,
      holidays: readHolidayRows_(ss),
    }));
  } finally {
    lock.releaseLock();
  }
}

function handlePush_(payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, message: 'Payload cadangan tidak valid.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const nowIso = new Date().toISOString();

    const txCount = upsertByKey_(
      ensureSheetWithHeader_(ss, 'Transactions', SHEET_SCHEMAS.Transactions),
      SHEET_SCHEMAS.Transactions,
      Array.isArray(payload.transactions) ? payload.transactions : [],
      'id',
      'updatedAt'
    );

    const catCount = upsertByKey_(
      ensureSheetWithHeader_(ss, 'Categories', SHEET_SCHEMAS.Categories),
      SHEET_SCHEMAS.Categories,
      Array.isArray(payload.categories) ? payload.categories : [],
      'id',
      'updatedAt'
    );

    const goalCount = upsertByKey_(
      ensureSheetWithHeader_(ss, 'SavingsGoals', SHEET_SCHEMAS.SavingsGoals),
      SHEET_SCHEMAS.SavingsGoals,
      Array.isArray(payload.savingsGoals) ? payload.savingsGoals : [],
      'id',
      'updatedAt'
    );

    const billCount = upsertByKey_(
      ensureSheetWithHeader_(ss, 'RecurringBills', SHEET_SCHEMAS.RecurringBills),
      SHEET_SCHEMAS.RecurringBills,
      Array.isArray(payload.recurringBills) ? payload.recurringBills : [],
      'id',
      'updatedAt'
    );

    upsertByKey_(
      ensureSheetWithHeader_(ss, 'Holidays', SHEET_SCHEMAS.Holidays),
      SHEET_SCHEMAS.Holidays,
      Array.isArray(payload.holidays) ? payload.holidays : [],
      'date',
      null
    );

    if (Array.isArray(payload.splitContacts)) {
      upsertByKey_(
        ensureSheetWithHeader_(ss, 'SplitContacts', SHEET_SCHEMAS.SplitContacts),
        SHEET_SCHEMAS.SplitContacts,
        payload.splitContacts,
        'id',
        'updatedAt'
      );
    }

    if (Array.isArray(payload.materializedPeriods)) {
      replaceSheetRows_(
        ensureSheetWithHeader_(ss, 'Periods', SHEET_SCHEMAS.Periods),
        SHEET_SCHEMAS.Periods,
        payload.materializedPeriods
      );
    }

    if (payload.settings && typeof payload.settings === 'object') {
      writeKeyValueSheet_(
        ensureSheetWithHeader_(ss, 'Settings', SHEET_SCHEMAS.Settings),
        payload.settings
      );
    }

    writeKeyValueSheet_(
      ensureSheetWithHeader_(ss, 'SyncMeta', SHEET_SCHEMAS.SyncMeta),
      {
        lastSyncedAt: nowIso,
        schemaVersion: payload.schemaVersion || 1,
        deviceLabel: payload.deviceLabel || 'RÉKA',
        transactionCount: txCount,
        categoryCount: catCount,
      }
    );

    return {
      ok: true,
      message: 'Cadangan tersimpan rapi ke Google Sheet (' + txCount + ' transaksi).',
      syncedAt: nowIso,
      counts: {
        transactions: txCount,
        categories: catCount,
        savingsGoals: goalCount,
        recurringBills: billCount,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

function handlePull_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const payload = readFullPayloadFromSheets_(ss);
  const meta = readKeyValueSheet_(ensureSheetWithHeader_(ss, 'SyncMeta', SHEET_SCHEMAS.SyncMeta));
  return {
    ok: true,
    message: 'Data cadangan berhasil dibaca dari Google Sheet.',
    syncedAt: meta.lastSyncedAt || new Date().toISOString(),
    payload: payload,
  };
}

function transactionFromSheetRow_(r) {
  const tx = {
    id: String(r.id || ''),
    type: String(r.type || 'expense'),
    amount: Number(r.amount || 0),
    date: formatDateValue_(r.date),
    categoryId: String(r.categoryId || ''),
    goalId: r.goalId ? String(r.goalId) : null,
    billId: r.billId ? String(r.billId) : null,
    billPeriodId: r.billPeriodId ? String(r.billPeriodId) : null,
    note: String(r.note || ''),
    createdAt: String(r.createdAt || ''),
    updatedAt: String(r.updatedAt || ''),
    deletedAt: r.deletedAt ? String(r.deletedAt) : null,
    // Salary whose "Tutup periode" made this record
    periodCloseOf: r.periodCloseOf ? String(r.periodCloseOf) : null,
  };
  // Gold or stock bought with a saving. Blank cells are left out rather than sent as null:
  // the column may only just have been added, and the phone keeps what it already knows.
  if (r.assetSymbol) tx.assetSymbol = String(r.assetSymbol);
  if (optionalNumber_(r.assetQty) !== null) tx.assetQty = optionalNumber_(r.assetQty);
  if (optionalNumber_(r.assetPrice) !== null) tx.assetPrice = optionalNumber_(r.assetPrice);
  return tx;
}

/** A blank cell (or text that is no number) is null, not 0 */
function optionalNumber_(v) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return null;
  const n = Number(v);
  return isFinite(n) ? n : null;
}

function categoryFromSheetRow_(r) {
  return {
    id: String(r.id || ''),
    kind: String(r.kind || 'expense'),
    name: String(r.name || ''),
    icon: String(r.icon || 'other'),
    color: String(r.color || '#2B2E38'),
    budgetType: String(r.budgetType || 'unlimited'),
    budgetValue: Number(r.budgetValue || 0),
    percentageBase: String(r.percentageBase || 'all_income'),
    showDailyAllowance: toBool_(r.showDailyAllowance),
    isSalaryTrigger: toBool_(r.isSalaryTrigger),
    sortOrder: Number(r.sortOrder || 0),
    createdAt: String(r.createdAt || ''),
    updatedAt: String(r.updatedAt || ''),
    deletedAt: r.deletedAt ? String(r.deletedAt) : null,
    keywords: parseKeywordsField_(r.keywords),
    customIconDataUrl: r.customIconDataUrl ? String(r.customIconDataUrl) : undefined,
    // Sisa periode lalu / Selisih lebih: spendable, but not income
    excludeFromIncomeBase: toBool_(r.excludeFromIncomeBase) || undefined,
  };
}

function savingsGoalFromSheetRow_(r) {
  const goal = {
    id: String(r.id || ''),
    name: String(r.name || ''),
    targetAmount: Number(r.targetAmount || 0),
    initialSaved: Number(r.initialSaved || 0),
    targetDate: r.targetDate ? formatDateValue_(r.targetDate) : null,
    color: String(r.color || '#157A4C'),
    icon: String(r.icon || 'target'),
    createdAt: String(r.createdAt || ''),
    updatedAt: String(r.updatedAt || ''),
    deletedAt: r.deletedAt ? String(r.deletedAt) : null,
  };
  // Blank (a plain money goal, or a column added after the row was written): left out
  if (r.assetKind === 'gold' || r.assetKind === 'stock' || r.assetKind === 'cash') {
    goal.assetKind = String(r.assetKind);
  }
  return goal;
}

function recurringBillFromSheetRow_(r) {
  return {
    id: String(r.id || ''),
    name: String(r.name || ''),
    amount: Number(r.amount || 0),
    dueDay: Number(r.dueDay || 1),
    categoryId: String(r.categoryId || 'cat_tagihan'),
    color: String(r.color || '#1958B8'),
    icon: String(r.icon || 'bill'),
    active: toBool_(r.active),
    createdAt: String(r.createdAt || ''),
    updatedAt: String(r.updatedAt || ''),
    deletedAt: r.deletedAt ? String(r.deletedAt) : null,
    brandKey: r.brandKey ? String(r.brandKey) : undefined,
    customLogoDataUrl: r.customLogoDataUrl ? String(r.customLogoDataUrl) : undefined,
  };
}

function readHolidayRows_(ss) {
  return readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'Holidays', SHEET_SCHEMAS.Holidays),
    SHEET_SCHEMAS.Holidays
  ).map(function (r) {
    return {
      date: formatDateValue_(r.date),
      name: String(r.name || ''),
      isCustom: toBool_(r.isCustom),
      deletedAt: r.deletedAt ? String(r.deletedAt) : null,
    };
  });
}

function readFullPayloadFromSheets_(ss) {
  const txRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'Transactions', SHEET_SCHEMAS.Transactions),
    SHEET_SCHEMAS.Transactions
  ).map(transactionFromSheetRow_);

  const catRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'Categories', SHEET_SCHEMAS.Categories),
    SHEET_SCHEMAS.Categories
  ).map(categoryFromSheetRow_);

  const goalRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'SavingsGoals', SHEET_SCHEMAS.SavingsGoals),
    SHEET_SCHEMAS.SavingsGoals
  ).map(savingsGoalFromSheetRow_);

  const billRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'RecurringBills', SHEET_SCHEMAS.RecurringBills),
    SHEET_SCHEMAS.RecurringBills
  ).map(recurringBillFromSheetRow_);

  const holidayRows = readHolidayRows_(ss);

  const splitContactRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'SplitContacts', SHEET_SCHEMAS.SplitContacts),
    SHEET_SCHEMAS.SplitContacts
  ).map(function (r) {
    return {
      id: String(r.id || ''),
      name: String(r.name || ''),
      phoneWa: String(r.phoneWa || ''),
      createdAt: String(r.createdAt || ''),
      updatedAt: String(r.updatedAt || ''),
      deletedAt: r.deletedAt ? String(r.deletedAt) : null,
    };
  });

  const periodRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'Periods', SHEET_SCHEMAS.Periods),
    SHEET_SCHEMAS.Periods
  ).map(function (r) {
    return {
      periodId: String(r.periodId || ''),
      label: String(r.label || ''),
      startDate: formatDateValue_(r.startDate),
      endDate: formatDateValue_(r.endDate),
      isActive: toBool_(r.isActive),
      totalIncome: Number(r.totalIncome || 0),
      salaryIncome: Number(r.salaryIncome || 0),
      totalExpense: Number(r.totalExpense || 0),
      totalSavings: Number(r.totalSavings || 0),
      remainingBalance: Number(r.remainingBalance || 0),
      savingsRatePercent: Number(r.savingsRatePercent || 0),
    };
  });

  const settingsRaw = readKeyValueSheet_(
    ensureSheetWithHeader_(ss, 'Settings', SHEET_SCHEMAS.Settings)
  );
  const settings = {};
  Object.keys(settingsRaw).forEach(function (k) {
    try {
      settings[k] = JSON.parse(settingsRaw[k]);
    } catch (_e) {
      settings[k] = settingsRaw[k];
    }
  });

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    deviceLabel: 'Google Sheet',
    transactions: txRows,
    categories: catRows,
    savingsGoals: goalRows,
    recurringBills: billRows,
    holidays: holidayRows,
    splitContacts: splitContactRows,
    materializedPeriods: periodRows,
    settings: settings,
  };
}

function ensureSheetWithHeader_(ss, sheetName, columns) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, columns.length).setValues([columns]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, columns.length).setFontWeight('bold');
  } else if (sheet.getLastColumn() < columns.length) {
    sheet.getRange(1, 1, 1, columns.length).setValues([columns]);
    sheet.getRange(1, 1, 1, columns.length).setFontWeight('bold');
  }
  return sheet;
}

/**
 * Idempotent upsert: merges incoming records against existing rows by unique key.
 * When updatedAtField is set, newer updatedAt wins so repeated backups never duplicate data.
 */
function upsertByKey_(sheet, columns, incomingItems, keyField, updatedAtField) {
  const existing = readObjectsFromSheet_(sheet, columns);
  const map = {};
  const order = [];

  existing.forEach(function (row) {
    const k = String(row[keyField] || '');
    if (!k) return;
    if (!map[k]) order.push(k);
    map[k] = row;
  });

  incomingItems.forEach(function (item) {
    if (!item || !item[keyField]) return;
    const k = String(item[keyField]);
    const prev = map[k];
    const itemAt = updatedAtField ? String(item[updatedAtField] || '') : '';
    const prevAt = updatedAtField && prev ? String(prev[updatedAtField] || '') : '';
    if (!prev) {
      order.push(k);
      map[k] = item;
    } else if (!updatedAtField || itemAt > prevAt) {
      map[k] = item;
    } else if (itemAt === prevAt) {
      // The same version sent again, maybe by an older app that does not know a newer
      // column (a transfer's receiver, grams or lots): keep the cells it leaves out
      const merged = Object.assign({}, prev);
      Object.keys(item).forEach(function (key) {
        if (item[key] !== undefined) merged[key] = item[key];
      });
      map[k] = merged;
    }
  });

  const mergedRows = order.map(function (k) {
    const obj = map[k];
    return columns.map(function (col) {
      const val = obj[col];
      if (val === null || val === undefined) return '';
      if (Array.isArray(val)) return JSON.stringify(val);
      return val;
    });
  });

  replaceRawValues_(sheet, columns, mergedRows);
  return mergedRows.length;
}

function replaceSheetRows_(sheet, columns, items) {
  const values = items.map(function (obj) {
    return columns.map(function (col) {
      const val = obj[col];
      return val === null || val === undefined ? '' : val;
    });
  });
  replaceRawValues_(sheet, columns, values);
}

function replaceRawValues_(sheet, columns, rowsMatrix) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, columns.length).clearContent();
  }
  if (rowsMatrix.length > 0) {
    sheet.getRange(2, 1, rowsMatrix.length, columns.length).setValues(rowsMatrix);
  }
}

function readObjectsFromSheet_(sheet, columns) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const data = sheet.getRange(2, 1, lastRow - 1, columns.length).getValues();
  const list = [];
  for (let i = 0; i < data.length; i += 1) {
    const row = data[i];
    if (row[0] === '' || row[0] === null) continue;
    const obj = {};
    for (let c = 0; c < columns.length; c += 1) {
      obj[columns[c]] = row[c];
    }
    list.push(obj);
  }
  return list;
}

function writeKeyValueSheet_(sheet, obj) {
  const rows = Object.keys(obj).map(function (k) {
    const val = obj[k];
    return [k, typeof val === 'string' ? val : JSON.stringify(val)];
  });
  replaceRawValues_(sheet, ['key', 'value'], rows);
}

function readKeyValueSheet_(sheet) {
  const lastRow = sheet.getLastRow();
  const out = {};
  if (lastRow < 2) return out;
  const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (let i = 0; i < values.length; i += 1) {
    if (values[i][0]) {
      out[String(values[i][0])] = values[i][1];
    }
  }
  return out;
}

// SYNC_KEY rules
// - A key chosen by the user: 6 to 32 letters (A-Z) and/or digits (0-9).
// - Keys are case-insensitive and spaces/dashes do not count: "abcd-1234" equals "ABCD1234".
//   New keys are stored in that normalised form (uppercase, no spaces or dashes).
// - An auto-generated key is 12 characters from an alphabet without look-alikes
//   (no 0/O, 1/I/L), shown as XXXX-XXXX-XXXX; the dashes are not part of the key.
//   12 characters from 31 is about 59 bits. Randomness comes from Utilities.getUuid,
//   skipping the UUID's fixed version and variant bytes.
// - Keys stored by older versions ("ak_" + 32 hex + 4 digits, "XXXX-XXXX-XXXX", or a
//   custom key with symbols) keep working: both sides are normalised the same way, so an
//   exact match always still matches.
const SYNC_KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const SYNC_KEY_MIN = 6;
const SYNC_KEY_MAX = 32;

function normalizeSyncKey_(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\s-]/g, '').toUpperCase();
}

/** Returns a message in Indonesian when a new key breaks the rules, or '' when it is fine. */
function syncKeyProblem_(normalized) {
  if (!normalized) return 'Kunci masih kosong.';
  if (/[^A-Z0-9]/.test(normalized)) return 'Kunci hanya boleh berisi huruf A-Z dan angka 0-9.';
  if (normalized.length < SYNC_KEY_MIN) return 'Minimal 6 huruf atau angka.';
  if (normalized.length > SYNC_KEY_MAX) return 'Maksimal 32 huruf atau angka.';
  return '';
}

/** Groups a 12-character key as XXXX-XXXX-XXXX for reading; other keys are returned as is. */
function formatSyncKey_(key) {
  const k = String(key || '');
  return /^[A-Z0-9]{12}$/.test(k) ? k.slice(0, 4) + '-' + k.slice(4, 8) + '-' + k.slice(8, 12) : k;
}

function generateSyncKey_() {
  let out = '';
  while (out.length < 12) {
    const hex = Utilities.getUuid().replace(/-/g, '');
    for (let i = 0; i + 1 < hex.length && out.length < 12; i += 2) {
      if (i === 12 || i === 16) continue;
      const b = parseInt(hex.substr(i, 2), 16);
      // 248 = 8 x 31: skipping the top values keeps every character equally likely
      if (b < 248) out += SYNC_KEY_ALPHABET.charAt(b % 31);
    }
  }
  return out;
}

function verifySyncKey_(incoming) {
  return keysMatch_(PropertiesService.getScriptProperties().getProperty('SYNC_KEY'), incoming);
}

/** FAMILY_KEY follows the SYNC_KEY rules: case, spaces and dashes do not count. */
function verifyFamilyKey_(incoming) {
  return keysMatch_(PropertiesService.getScriptProperties().getProperty('FAMILY_KEY'), incoming);
}

/** Constant-time comparison of a stored key with a key from a request, both normalised. */
function keysMatch_(stored, incoming) {
  if (!stored || typeof incoming !== 'string') return false;
  const expected = normalizeSyncKey_(stored);
  const given = normalizeSyncKey_(incoming);
  if (!expected || expected.length !== given.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  }
  return diff === 0;
}

function formatDateValue_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(v).slice(0, 10);
}

function toBool_(v) {
  return v === true || v === 'TRUE' || v === 'true' || v === 1;
}

function parseKeywordsField_(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(String);
  try {
    const parsed = JSON.parse(String(val));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch (_e) {
    return String(val)
      .split(',')
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }
}

// ---------------------------------------------------------------------------
// Family mode (Mode Keluarga)
// The pengelola owns this Apps Script and its SYNC_KEY. Members only get FAMILY_KEY through
// an invite. Admin rights always come from SYNC_KEY, never from the role column.
// FAMILY_KEY is shared by every member, so memberId in a request is self-declared: the
// checks below stop accidental cross-writes and removed members, not a malicious member.
// ---------------------------------------------------------------------------

const FAMILY_MSG_NO_FAMILY = 'Belum ada keluarga di Google Sheet ini. Minta pengelola membuatnya dulu ya.';
const FAMILY_MSG_BAD_KEY =
  'Kunci keluarga tidak cocok. Mungkin pengelola sudah menggantinya, minta undangan baru ya.';
const FAMILY_MSG_OTHER_FAMILY = 'Keluarga ini sudah dibuat ulang oleh pengelola. Minta undangan baru ya.';
const FAMILY_MSG_REMOVED = 'Kamu sudah dikeluarkan dari keluarga ini.';
const FAMILY_MSG_NOT_ADMIN = 'Hanya pengelola yang bisa melakukan ini. Cek lagi Kunci Sinkronisasi di aplikasi ya.';
const PAYDAY_POLICIES = ['previous_workday', 'next_workday', 'exact'];

function handleFamilyAction_(body) {
  switch (body.action) {
    case 'familyCreate':
      return familyCreate_(body);
    case 'familyJoin':
      return familyJoin_(body);
    case 'familyPush':
      return familyPush_(body);
    case 'familyPull':
      return familyPull_(body);
    case 'familyRotateKey':
      return familyRotateKey_(body);
    case 'familyInfo':
      return familyInfo_(body);
    case 'familyRecover':
      return familyRecover_(body);
    default:
      return { ok: false, message: 'Aksi tidak dikenal.' };
  }
}

function familySheet_(ss, name) {
  return ensureSheetWithHeader_(ss, name, FAMILY_SHEET_SCHEMAS[name]);
}

/** Returns an error result when the key or family id does not fit, or null when access is fine. */
function familyAccessProblem_(familyKey, familyId) {
  return familyKeyCheck_(familyKey, familyId, false).problem;
}

/**
 * Checks key and family id. With allowPrevKey, the key from before the last rotation
 * (FAMILY_KEY_PREV) also passes and usedPrevKey is true: the caller must then make sure the
 * sender is an existing, non-removed member, and hand the current key back.
 * Returns { problem: errorResult | null, usedPrevKey: boolean }.
 */
function familyKeyCheck_(familyKey, familyId, allowPrevKey) {
  const props = PropertiesService.getScriptProperties();
  const storedId = props.getProperty('FAMILY_ID');
  if (!storedId || !props.getProperty('FAMILY_KEY')) {
    return { problem: { ok: false, message: FAMILY_MSG_NO_FAMILY }, usedPrevKey: false };
  }
  let usedPrevKey = false;
  if (!verifyFamilyKey_(familyKey)) {
    if (!allowPrevKey || !keysMatch_(props.getProperty('FAMILY_KEY_PREV'), familyKey)) {
      return { problem: { ok: false, message: FAMILY_MSG_BAD_KEY }, usedPrevKey: false };
    }
    usedPrevKey = true;
  }
  if (familyId !== undefined && familyId !== null && familyId !== '' && String(familyId) !== storedId) {
    return { problem: { ok: false, message: FAMILY_MSG_OTHER_FAMILY }, usedPrevKey: false };
  }
  return { problem: null, usedPrevKey: usedPrevKey };
}

/** Current FAMILY_KEY in the display format, handed to devices that still use the previous key. */
function currentFamilyKeyFormatted_() {
  return formatSyncKey_(PropertiesService.getScriptProperties().getProperty('FAMILY_KEY'));
}

/**
 * Who may use the previous key: an existing member that has not been removed.
 * Returns an error result, or null when the member is fine.
 */
function familyPrevKeyMemberProblem_(member) {
  if (!member) return { ok: false, message: FAMILY_MSG_BAD_KEY };
  if (member.deletedAt) return { ok: false, message: FAMILY_MSG_REMOVED };
  return null;
}

/** Sheets may turn ISO text into Date objects; give the ISO text back either way. */
function isoValue_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return v.toISOString();
  return String(v);
}

function optionalIso_(v) {
  const s = isoValue_(v);
  return s ? s : null;
}

function nonEmptyString_(v) {
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : '';
}

/** Validates a member from a request. Returns null when id or name is missing. */
function cleanFamilyMember_(raw, nowIso) {
  if (!raw || typeof raw !== 'object') return null;
  const id = nonEmptyString_(raw.id);
  const name = nonEmptyString_(raw.name);
  if (!id || !name) return null;
  return {
    id: id,
    name: name.slice(0, 60),
    role: raw.role === 'pengelola' ? 'pengelola' : 'anggota',
    payday: clampPayday_(raw.payday),
    paydayHolidayPolicy:
      PAYDAY_POLICIES.indexOf(raw.paydayHolidayPolicy) >= 0 ? raw.paydayHolidayPolicy : 'previous_workday',
    color: nonEmptyString_(raw.color) || '#1958B8',
    joinedAt: nonEmptyString_(raw.joinedAt) || nowIso,
    updatedAt: nonEmptyString_(raw.updatedAt) || nowIso,
    deletedAt: nonEmptyString_(raw.deletedAt) || null,
    earns: toBoolDefaultTrue_(raw.earns),
  };
}

/** Pay dates run 1 to 28 so every month has one. Not a number gives 28. */
function clampPayday_(v) {
  const n = Math.round(Number(v));
  if (v === '' || v === null || v === undefined || !isFinite(n)) return 28;
  return Math.min(28, Math.max(1, n));
}

/** Like toBool_, but a missing or blank value means true (rows from before the column existed). */
function toBoolDefaultTrue_(v) {
  if (v === null || v === undefined || v === '') return true;
  return !(v === false || v === 0 || v === '0' || String(v).toLowerCase() === 'false');
}

function readFamilyMembers_(ss) {
  return readObjectsFromSheet_(familySheet_(ss, 'Kel_Members'), FAMILY_SHEET_SCHEMAS.Kel_Members).map(
    function (r) {
      return {
        id: String(r.id || ''),
        name: String(r.name || ''),
        role: r.role === 'pengelola' ? 'pengelola' : 'anggota',
        payday: clampPayday_(r.payday),
        paydayHolidayPolicy: String(r.paydayHolidayPolicy || 'previous_workday'),
        color: String(r.color || '#1958B8'),
        joinedAt: isoValue_(r.joinedAt),
        updatedAt: isoValue_(r.updatedAt),
        deletedAt: optionalIso_(r.deletedAt),
        earns: toBoolDefaultTrue_(r.earns),
      };
    }
  );
}

function findFamilyMember_(members, id) {
  for (let i = 0; i < members.length; i += 1) {
    if (members[i].id === id) return members[i];
  }
  return null;
}

function readFamilyMeta_(ss) {
  const raw = readKeyValueSheet_(familySheet_(ss, 'Kel_Meta'));
  const out = {};
  Object.keys(raw).forEach(function (k) {
    out[k] = isoValue_(raw[k]);
  });
  return out;
}

function writeFamilyMeta_(ss, patch) {
  writeKeyValueSheet_(familySheet_(ss, 'Kel_Meta'), Object.assign(readFamilyMeta_(ss), patch));
}

/** Key/value rows were written with JSON.stringify for non-strings; read them back the same way. */
function parseKeyValueJson_(raw) {
  const out = {};
  Object.keys(raw).forEach(function (k) {
    try {
      out[k] = JSON.parse(raw[k]);
    } catch (_e) {
      out[k] = raw[k];
    }
  });
  return out;
}

function clearFamilySheets_(ss) {
  Object.keys(FAMILY_SHEET_SCHEMAS).forEach(function (name) {
    replaceRawValues_(familySheet_(ss, name), FAMILY_SHEET_SCHEMAS[name], []);
  });
}

function readFamilyPayload_(ss, members) {
  const meta = readFamilyMeta_(ss);
  const familyName = String(meta.familyName || '');

  const transactions = readObjectsFromSheet_(
    familySheet_(ss, 'Kel_Transactions'),
    FAMILY_SHEET_SCHEMAS.Kel_Transactions
  ).map(function (r) {
    const tx = transactionFromSheetRow_(r);
    tx.memberId = String(r.memberId || '');
    if (r.toMemberId) tx.toMemberId = String(r.toMemberId);
    return tx;
  });

  const categories = readObjectsFromSheet_(
    familySheet_(ss, 'Kel_Categories'),
    FAMILY_SHEET_SCHEMAS.Kel_Categories
  ).map(categoryFromSheetRow_);

  const savingsGoals = readObjectsFromSheet_(
    familySheet_(ss, 'Kel_SavingsGoals'),
    FAMILY_SHEET_SCHEMAS.Kel_SavingsGoals
  ).map(savingsGoalFromSheetRow_);

  const recurringBills = readObjectsFromSheet_(
    familySheet_(ss, 'Kel_RecurringBills'),
    FAMILY_SHEET_SCHEMAS.Kel_RecurringBills
  ).map(recurringBillFromSheetRow_);

  const rawSettings = parseKeyValueJson_(readKeyValueSheet_(familySheet_(ss, 'Kel_Settings')));
  let settings;
  if (Object.keys(rawSettings).length > 0) {
    settings = {
      familyName: familyName || String(rawSettings.familyName || ''),
      savingsTargetPercent: Number(rawSettings.savingsTargetPercent || 0),
      savingsTargetBase: rawSettings.savingsTargetBase === 'salary_only' ? 'salary_only' : 'all_income',
      updatedAt: isoValue_(rawSettings.updatedAt),
    };
    // Optional fields stay out when unset, so the app falls back to its own defaults
    if (rawSettings.payMode === 'each' || rawSettings.payMode === 'single') {
      settings.payMode = rawSettings.payMode;
    }
    if (rawSettings.familyPayday !== undefined && rawSettings.familyPayday !== null && rawSettings.familyPayday !== '' &&
        typeof rawSettings.familyPayday !== 'boolean' && isFinite(Number(rawSettings.familyPayday))) {
      settings.familyPayday = clampPayday_(rawSettings.familyPayday);
    }
    if (PAYDAY_POLICIES.indexOf(rawSettings.familyPaydayPolicy) >= 0) {
      settings.familyPaydayPolicy = rawSettings.familyPaydayPolicy;
    }
  }

  return {
    // 2: members carry earns, settings carry payMode and familyPayday (v2.3.0)
    // 3: transfers between members (toMemberId), gold and stock savings (v2.4.0)
    schemaVersion: 3,
    familyId: String(meta.familyId || PropertiesService.getScriptProperties().getProperty('FAMILY_ID') || ''),
    familyName: familyName,
    exportedAt: new Date().toISOString(),
    memberId: '',
    transactions: transactions,
    members: members || readFamilyMembers_(ss),
    categories: categories,
    savingsGoals: savingsGoals,
    recurringBills: recurringBills,
    settings: settings,
  };
}

/** familyCreate {syncKey, familyName, member, categories, settings, replace?} */
function familyCreate_(body) {
  if (!verifySyncKey_(body.syncKey)) {
    return { ok: false, message: FAMILY_MSG_NOT_ADMIN };
  }
  const familyName = nonEmptyString_(body.familyName).slice(0, 60);
  if (!familyName) {
    return { ok: false, message: 'Nama keluarga belum diisi.' };
  }
  const nowIso = new Date().toISOString();
  const member = cleanFamilyMember_(body.member, nowIso);
  if (!member) {
    return { ok: false, message: 'Data pengelola belum lengkap, nama wajib diisi.' };
  }
  member.role = 'pengelola';
  member.deletedAt = null;

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('FAMILY_ID') && body.replace !== true) {
      return {
        ok: false,
        exists: true,
        message:
          'Google Sheet ini sudah punya keluarga. Kalau mau mulai dari awal, pilih buat ulang. Data keluarga lama akan dihapus dan undangan lama tidak berlaku lagi.',
      };
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    clearFamilySheets_(ss);

    const familyId = 'fam_' + Utilities.getUuid();
    const familyKey = generateSyncKey_();

    upsertByKey_(
      familySheet_(ss, 'Kel_Members'),
      FAMILY_SHEET_SCHEMAS.Kel_Members,
      [member],
      'id',
      'updatedAt'
    );
    upsertByKey_(
      familySheet_(ss, 'Kel_Categories'),
      FAMILY_SHEET_SCHEMAS.Kel_Categories,
      Array.isArray(body.categories) ? body.categories : [],
      'id',
      'updatedAt'
    );

    const settings = Object.assign(
      {},
      body.settings && typeof body.settings === 'object' ? body.settings : {},
      { familyName: familyName }
    );
    if (!settings.updatedAt) settings.updatedAt = nowIso;
    writeKeyValueSheet_(familySheet_(ss, 'Kel_Settings'), settings);
    writeKeyValueSheet_(familySheet_(ss, 'Kel_Meta'), {
      familyId: familyId,
      familyName: familyName,
      createdAt: nowIso,
      lastSyncedAt: nowIso,
    });

    // Keys are set last so a failed write never leaves a family pointing at half-written tabs
    props.setProperty('FAMILY_ID', familyId);
    props.setProperty('FAMILY_KEY', familyKey);
    // The old family's previous key must not open the new family
    props.deleteProperty('FAMILY_KEY_PREV');

    return {
      ok: true,
      message: 'Keluarga "' + familyName + '" sudah jadi. Sekarang kirim undangan ke anggota keluarga ya.',
      familyId: familyId,
      familyKey: formatSyncKey_(familyKey),
    };
  } finally {
    lock.releaseLock();
  }
}

/** familyJoin {familyKey, familyId, member} */
function familyJoin_(body) {
  if (!nonEmptyString_(body.familyId)) {
    return { ok: false, message: 'Kode undangan tidak lengkap. Minta pengelola kirim ulang ya.' };
  }
  const problem = familyAccessProblem_(body.familyKey, body.familyId);
  if (problem) return problem;

  const nowIso = new Date().toISOString();
  const member = cleanFamilyMember_(body.member, nowIso);
  if (!member) {
    return { ok: false, message: 'Nama kamu belum diisi.' };
  }
  member.role = 'anggota';
  member.deletedAt = null;

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let members = readFamilyMembers_(ss);
    const existing = findFamilyMember_(members, member.id);
    if (existing && existing.deletedAt) {
      return { ok: false, message: FAMILY_MSG_REMOVED };
    }
    // A repeated join (retry, or a new key after rotation) keeps the stored row as it is,
    // so it cannot rename or demote someone who is already in.
    if (!existing) {
      upsertByKey_(
        familySheet_(ss, 'Kel_Members'),
        FAMILY_SHEET_SCHEMAS.Kel_Members,
        [member],
        'id',
        'updatedAt'
      );
      members = readFamilyMembers_(ss);
    }
    const payload = readFamilyPayload_(ss, members);
    return {
      ok: true,
      message: 'Selamat datang di keluarga "' + payload.familyName + '"!',
      payload: payload,
    };
  } finally {
    lock.releaseLock();
  }
}

/** familyPush {familyKey, payload, syncKey?} */
function familyPush_(body) {
  const payload = body.payload;
  if (!payload || typeof payload !== 'object') {
    return { ok: false, message: 'Data keluarga yang dikirim tidak valid.' };
  }
  const access = familyKeyCheck_(body.familyKey, payload.familyId, true);
  if (access.problem) return access.problem;

  const sentAdminKey = nonEmptyString_(body.syncKey) !== '';
  const isAdmin = sentAdminKey && verifySyncKey_(body.syncKey);
  const senderId = nonEmptyString_(payload.memberId);

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const nowIso = new Date().toISOString();
    let sender = senderId ? findFamilyMember_(readFamilyMembers_(ss), senderId) : null;
    if (access.usedPrevKey) {
      const prevProblem = familyPrevKeyMemberProblem_(sender);
      if (prevProblem) return prevProblem;
    }
    // The pengelola (proven by SYNC_KEY) recovering a family that lost its row: their own
    // member row arrives in this push, so let it in instead of refusing
    if (!sender && isAdmin && senderId) {
      sender = { id: senderId, role: 'pengelola', deletedAt: null };
    }
    if (!sender || sender.deletedAt) {
      return { ok: false, message: FAMILY_MSG_REMOVED };
    }

    // Transactions: a member only writes their own records, and never takes over another
    // member's record by reusing its id.
    const txCols = FAMILY_SHEET_SCHEMAS.Kel_Transactions;
    const txSheet = familySheet_(ss, 'Kel_Transactions');
    const incomingTx = Array.isArray(payload.transactions) ? payload.transactions : [];
    let skipped = 0;
    let acceptedTx = incomingTx;
    if (!isAdmin) {
      const ownerById = {};
      readObjectsFromSheet_(txSheet, txCols).forEach(function (r) {
        ownerById[String(r.id)] = String(r.memberId || '');
      });
      acceptedTx = incomingTx.filter(function (tx) {
        const own =
          tx &&
          typeof tx === 'object' &&
          tx.memberId === senderId &&
          (!Object.prototype.hasOwnProperty.call(ownerById, String(tx.id)) ||
            ownerById[String(tx.id)] === senderId);
        if (!own) skipped += 1;
        return own;
      });
    }
    const txCount = upsertByKey_(txSheet, txCols, acceptedTx, 'id', 'updatedAt');

    // Members: an anggota only updates their own row and keeps its role and deletedAt.
    // The pengelola may update any row; setting deletedAt is how a member is removed.
    const memberRows = [];
    (Array.isArray(payload.members) ? payload.members : []).forEach(function (raw) {
      const m = cleanFamilyMember_(raw, nowIso);
      if (!m) return;
      if (!isAdmin) {
        if (m.id !== senderId) return;
        m.role = sender.role;
        m.deletedAt = sender.deletedAt;
      }
      memberRows.push(m);
    });
    if (memberRows.length > 0) {
      upsertByKey_(
        familySheet_(ss, 'Kel_Members'),
        FAMILY_SHEET_SCHEMAS.Kel_Members,
        memberRows,
        'id',
        'updatedAt'
      );
    }

    const metaPatch = { lastSyncedAt: nowIso };
    if (isAdmin) {
      if (Array.isArray(payload.categories)) {
        upsertByKey_(
          familySheet_(ss, 'Kel_Categories'),
          FAMILY_SHEET_SCHEMAS.Kel_Categories,
          payload.categories,
          'id',
          'updatedAt'
        );
      }
      if (Array.isArray(payload.savingsGoals)) {
        upsertByKey_(
          familySheet_(ss, 'Kel_SavingsGoals'),
          FAMILY_SHEET_SCHEMAS.Kel_SavingsGoals,
          payload.savingsGoals,
          'id',
          'updatedAt'
        );
      }
      if (Array.isArray(payload.recurringBills)) {
        upsertByKey_(
          familySheet_(ss, 'Kel_RecurringBills'),
          FAMILY_SHEET_SCHEMAS.Kel_RecurringBills,
          payload.recurringBills,
          'id',
          'updatedAt'
        );
      }
      if (payload.settings && typeof payload.settings === 'object') {
        const settingsSheet = familySheet_(ss, 'Kel_Settings');
        const current = parseKeyValueJson_(readKeyValueSheet_(settingsSheet));
        const incomingAt = String(payload.settings.updatedAt || '');
        if (incomingAt >= isoValue_(current.updatedAt)) {
          writeKeyValueSheet_(settingsSheet, payload.settings);
          const newName = nonEmptyString_(payload.settings.familyName);
          if (newName) metaPatch.familyName = newName.slice(0, 60);
        }
      }
    } else if (Array.isArray(payload.categories)) {
      // A member may only add the fixed period-close categories, and never overwrite one.
      const catCols = FAMILY_SHEET_SCHEMAS.Kel_Categories;
      const catSheet = familySheet_(ss, 'Kel_Categories');
      const knownCat = {};
      readObjectsFromSheet_(catSheet, catCols).forEach(function (r) {
        knownCat[String(r.id)] = true;
      });
      const newSystemCats = [];
      payload.categories.forEach(function (c) {
        if (!c || typeof c !== 'object') return;
        const id = typeof c.id === 'string' ? c.id : '';
        if (!FAMILY_SYSTEM_CATEGORY_IDS[id] || knownCat[id]) return;
        knownCat[id] = true;
        newSystemCats.push(c);
      });
      if (newSystemCats.length > 0) {
        upsertByKey_(catSheet, catCols, newSystemCats, 'id', 'updatedAt');
      }
    }
    writeFamilyMeta_(ss, metaPatch);

    const result = {
      ok: true,
      message:
        'Buku keluarga sudah tersinkron (' + txCount + ' transaksi).' +
        (skipped > 0 ? ' ' + skipped + ' catatan milik anggota lain dilewati.' : ''),
      syncedAt: nowIso,
      skipped: skipped,
    };
    if (sentAdminKey && !isAdmin) result.adminKeyRejected = true;
    if (access.usedPrevKey) result.familyKey = currentFamilyKeyFormatted_();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** familyPull {familyKey, familyId?, memberId?} */
function familyPull_(body) {
  const access = familyKeyCheck_(body.familyKey, body.familyId, true);
  if (access.problem) return access.problem;

  // Under the lock so a pull never reads tabs that a push is halfway through rewriting
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const members = readFamilyMembers_(ss);
    const askerId = nonEmptyString_(body.memberId);
    const asker = askerId ? findFamilyMember_(members, askerId) : null;
    if (access.usedPrevKey) {
      const prevProblem = familyPrevKeyMemberProblem_(asker);
      if (prevProblem) return prevProblem;
    }
    if (askerId && (!asker || asker.deletedAt)) {
      return { ok: false, message: FAMILY_MSG_REMOVED };
    }
    const meta = readFamilyMeta_(ss);
    const payload = readFamilyPayload_(ss, members);
    const result = {
      ok: true,
      message: 'Buku keluarga sudah diperbarui.',
      syncedAt: meta.lastSyncedAt || payload.exportedAt,
      payload: payload,
    };
    if (access.usedPrevKey) result.familyKey = currentFamilyKeyFormatted_();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** familyRotateKey {syncKey} */
function familyRotateKey_(body) {
  if (!verifySyncKey_(body.syncKey)) {
    return { ok: false, message: FAMILY_MSG_NOT_ADMIN };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty('FAMILY_ID')) {
      return { ok: false, message: FAMILY_MSG_NO_FAMILY };
    }
    const familyKey = generateSyncKey_();
    // Members who already joined keep syncing with the old key once more and get the new one
    // back. Only the key right before this rotation is kept.
    const oldKey = props.getProperty('FAMILY_KEY');
    if (oldKey) {
      props.setProperty('FAMILY_KEY_PREV', oldKey);
    } else {
      props.deleteProperty('FAMILY_KEY_PREV');
    }
    props.setProperty('FAMILY_KEY', familyKey);
    return {
      ok: true,
      message:
        'Kunci keluarga sudah diganti. Undangan lama tidak berlaku lagi. Anggota yang sudah bergabung otomatis pindah ke kunci baru saat sinkron berikutnya.',
      familyKey: formatSyncKey_(familyKey),
    };
  } finally {
    lock.releaseLock();
  }
}

/** familyRecover {syncKey}: lets the pengelola reconnect after a reinstall or after leaving */
function familyRecover_(body) {
  if (!verifySyncKey_(body.syncKey)) {
    return { ok: false, message: FAMILY_MSG_NOT_ADMIN };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const props = PropertiesService.getScriptProperties();
    const familyId = props.getProperty('FAMILY_ID');
    const familyKey = props.getProperty('FAMILY_KEY');
    if (!familyId || !familyKey) {
      return { ok: false, message: FAMILY_MSG_NO_FAMILY };
    }
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const payload = readFamilyPayload_(ss, readFamilyMembers_(ss));
    return {
      ok: true,
      message: payload.familyName
        ? 'Keluarga "' + payload.familyName + '" tersambung lagi di HP ini.'
        : 'Keluarga tersambung lagi di HP ini.',
      familyId: familyId,
      familyKey: formatSyncKey_(familyKey),
      payload: payload,
    };
  } finally {
    lock.releaseLock();
  }
}

/** familyInfo {familyKey, familyId?}: cheap check used when an invite is pasted */
function familyInfo_(body) {
  const problem = familyAccessProblem_(body.familyKey, body.familyId);
  if (problem) return problem;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const meta = readFamilyMeta_(ss);
  const memberCount = readFamilyMembers_(ss).filter(function (m) {
    return !m.deletedAt;
  }).length;
  return {
    ok: true,
    message: 'Undangan masih berlaku.',
    familyId: String(meta.familyId || PropertiesService.getScriptProperties().getProperty('FAMILY_ID') || ''),
    familyName: String(meta.familyName || ''),
    memberCount: memberCount,
  };
}

/**
 * Mengambil jadwal hari libur nasional & cuti bersama resmi (SKB 3 Menteri)
 * dari https://docs.apiindonesia.id/#hari-libur dan menyimpannya ke tab Holidays.
 * Bisa dijalankan manual, terjadwal tahunan via Trigger, atau dipanggil dari aplikasi HP.
 */
function syncHolidaysFromApiIndonesia(year, includeJointLeave, overrideApiKey) {
  const targetYear = Number(year) || new Date().getFullYear();
  const includeJoint = includeJointLeave !== false;
  const key =
    (overrideApiKey && String(overrideApiKey).trim()) ||
    PropertiesService.getScriptProperties().getProperty('API_INDONESIA_KEY');

  if (!key) {
    return {
      ok: false,
      message: 'API_INDONESIA_KEY belum diatur di Script Properties Apps Script.',
      holidays: [],
    };
  }

  const url = API_INDONESIA_HOLIDAY_URL + '?tahun=' + encodeURIComponent(String(targetYear));
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'x-api-key': key,
      Accept: 'application/json',
    },
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    return {
      ok: false,
      message:
        code === 401 || code === 403
          ? 'API Key apiindonesia.id ditolak oleh server.'
          : 'Gagal mengambil data libur dari apiindonesia.id (HTTP ' + code + ').',
      holidays: [],
    };
  }

  const body = JSON.parse(res.getContentText());
  const rawList = Array.isArray(body && body.data) ? body.data : [];
  const holidays = [];
  const seen = {};

  rawList.forEach(function (item) {
    if (!item || !item.date || !item.name) return;
    const iso = String(item.date).slice(0, 10);
    if (seen[iso]) return;
    const isJoint = item.is_joint_leave === 1 || item.is_joint_leave === true;
    if (isJoint && !includeJoint) return;
    const cleanName = String(item.name).trim();
    const label =
      isJoint && cleanName.toLowerCase().indexOf('cuti bersama') === -1
        ? cleanName + ' (Cuti Bersama)'
        : cleanName;
    seen[iso] = true;
    holidays.push({
      date: iso,
      name: label,
      isCustom: false,
      deletedAt: null,
    });
  });

  if (holidays.length === 0) {
    return {
      ok: false,
      message: 'Belum ada data hari libur dari apiindonesia.id untuk tahun ' + targetYear + '.',
      holidays: [],
    };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  upsertByKey_(
    ensureSheetWithHeader_(ss, 'Holidays', SHEET_SCHEMAS.Holidays),
    SHEET_SCHEMAS.Holidays,
    holidays,
    'date',
    null
  );

  return {
    ok: true,
    message: holidays.length + ' tanggal libur tahun ' + targetYear + ' berhasil diperbarui via Apps Script.',
    holidays: holidays,
  };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// ---------------------------------------------------------------------------
// Pembaruan otomatis
//
// A newer Code.gs + Dashboard.html, downloaded on the app's request, is kept gzipped in
// Script Properties (values are capped near 9 KB, so it is split in parts). On every run
// the block at the very end of this file evaluates the stored code when it is newer than
// this file: its function declarations replace the ones above. A copy pasted by hand that
// is newer than the stored one wins, because it is then the newest.
// ---------------------------------------------------------------------------

const REKA_STORE_VERSION = 'REKA_CODE_VERSION';
/** Which of two slots holds the stored copy: a new one is written to the other slot first */
const REKA_STORE_SLOT = 'REKA_CODE_SLOT';
/** A stored version that failed to load here: never offered again */
const REKA_STORE_FAILED = 'REKA_CODE_FAILED';
/** The copy that was in use before the latest update, kept to fall back to */
const REKA_STORE_PREV_SLOT = 'REKA_CODE_PREV_SLOT';
const REKA_STORE_PREV_VERSION = 'REKA_CODE_PREV_VERSION';
const REKA_PART_SIZE = 8000;
/** Releases only. A test project may set the script property REKA_ALLOW_TEST_VERSIONS = 1. */
const REKA_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
const REKA_TEST_VERSION_PATTERN = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;

/** -1, 0 or 1. "2.4.1" > "2.4.1-uji.2" > "2.4.1-uji.1" > "2.4.0" */
function compareCodeVersions_(a, b) {
  const pa = String(a).split('-');
  const pb = String(b).split('-');
  const na = pa[0].split('.').map(Number);
  const nb = pb[0].split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((na[i] || 0) !== (nb[i] || 0)) return (na[i] || 0) < (nb[i] || 0) ? -1 : 1;
  }
  const ra = pa.slice(1).join('-');
  const rb = pb.slice(1).join('-');
  if (ra === rb) return 0;
  if (!ra) return 1;
  if (!rb) return -1;
  return ra.localeCompare(rb, undefined, { numeric: true }) < 0 ? -1 : 1;
}

function storePartsKey_(slot) {
  return 'REKA_CODE_' + slot + '_N';
}

function storePartKey_(slot, i) {
  return 'REKA_CODE_' + slot + '_' + i;
}

/** The stored newer version, as { version, code, dashboard }, or null */
function readStoredCode_() {
  const all = PropertiesService.getScriptProperties().getProperties();
  const version = all[REKA_STORE_VERSION];
  const slot = all[REKA_STORE_SLOT];
  if (!version || (slot !== 'A' && slot !== 'B')) return null;
  const count = Number(all[storePartsKey_(slot)] || 0);
  if (!count) return null;
  let b64 = '';
  for (let i = 0; i < count; i += 1) {
    const part = all[storePartKey_(slot, i)];
    if (typeof part !== 'string') return null;
    b64 += part;
  }
  const json = Utilities.ungzip(
    Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')
  ).getDataAsString('UTF-8');
  const data = JSON.parse(json);
  if (!data || data.version !== version || typeof data.code !== 'string') return null;
  return data;
}

/** The stored code when it is exactly this version (used by the code running from it) */
function storedCodeFor_(version) {
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(REKA_STORE_VERSION) !== version) return null;
    return readStoredCode_();
  } catch (_e) {
    return null;
  }
}

function sha256Hex_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) {
      const v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    })
    .join('');
}

function fetchReleaseFile_(version, path) {
  const res = UrlFetchApp.fetch(REKA_CODE_SOURCE + 'v' + version + '/apps-script/' + path, {
    muteHttpExceptions: true,
    followRedirects: true,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error(path + ' versi ' + version + ' tidak bisa diunduh (HTTP ' + res.getResponseCode() + ').');
  }
  // Line endings differ between Windows and GitHub; the fingerprint is taken without \r
  return res.getContentText('UTF-8').replace(/\r\n/g, '\n');
}

/** codeInfo: this code's version, and a stored newer one that failed to load here */
function codeInfo_() {
  const failed = PropertiesService.getScriptProperties().getProperty(REKA_STORE_FAILED);
  const out = { ok: true, version: REKA_CODE_VERSION, autoUpdate: true };
  if (failed && compareCodeVersions_(failed, REKA_CODE_VERSION) > 0) out.failedVersion = failed;
  return out;
}

/**
 * updateCode {syncKey, version, codeSha256, dashboardSha256}: downloads that version from
 * the RÉKA GitHub release, checks both files against the fingerprints the app brought,
 * and keeps it for the next runs. Only ever moves forward.
 */
function updateCode_(body) {
  const props = PropertiesService.getScriptProperties();
  const version = String(body.version || '');
  const pattern = props.getProperty('REKA_ALLOW_TEST_VERSIONS') === '1' ? REKA_TEST_VERSION_PATTERN : REKA_VERSION_PATTERN;
  if (!pattern.test(version)) {
    return { ok: false, message: 'Versi pembaruan tidak valid.' };
  }
  if (compareCodeVersions_(version, REKA_CODE_VERSION) <= 0) {
    return { ok: true, updated: false, version: REKA_CODE_VERSION, message: 'Apps Script sudah versi terbaru.' };
  }
  if (props.getProperty(REKA_STORE_FAILED) === version) {
    return {
      ok: false,
      failedVersion: version,
      message: 'Apps Script versi ' + version + ' sudah diunduh tapi tidak bisa jalan di Google Sheet ini. Perbarui manual dari Pengaturan, Cadangan.',
    };
  }
  const wantCode = String(body.codeSha256 || '').toLowerCase();
  const wantDash = String(body.dashboardSha256 || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(wantCode) || !/^[0-9a-f]{64}$/.test(wantDash)) {
    return { ok: false, message: 'Sidik kode pembaruan tidak lengkap.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const code = fetchReleaseFile_(version, 'Code.gs');
    const dashboard = fetchReleaseFile_(version, 'Dashboard.html');
    if (sha256Hex_(code) !== wantCode || sha256Hex_(dashboard) !== wantDash) {
      return { ok: false, message: 'Kode yang diunduh tidak sama dengan versi aplikasi. Pembaruan dibatalkan.' };
    }
    if (code.indexOf("const REKA_CODE_VERSION = '" + version + "';") === -1) {
      return { ok: false, message: 'Kode yang diunduh bukan versi ' + version + '. Pembaruan dibatalkan.' };
    }
    // Compile only: broken code is never stored
    new Function(code); // eslint-disable-line no-new-func

    const packed = Utilities.base64Encode(
      Utilities.gzip(Utilities.newBlob(JSON.stringify({ version: version, code: code, dashboard: dashboard }), 'application/json', 'kode.json')).getBytes()
    );
    // Written to the slot not in use; the switch to it is the last write, so a write that
    // breaks off halfway leaves the copy in use untouched
    const oldSlot = props.getProperty(REKA_STORE_SLOT);
    const slot = oldSlot === 'A' ? 'B' : 'A';
    const staleCount = Number(props.getProperty(storePartsKey_(slot)) || 0);
    const parts = {};
    let count = 0;
    for (let i = 0; i < packed.length; i += REKA_PART_SIZE) {
      parts[storePartKey_(slot, count)] = packed.slice(i, i + REKA_PART_SIZE);
      count += 1;
    }
    parts[storePartsKey_(slot)] = String(count);
    props.setProperties(parts);
    for (let j = count; j < staleCount; j += 1) props.deleteProperty(storePartKey_(slot, j));

    // The copy in use until now stays in the other slot as the fallback: should the new
    // one fail to load, the block at the end of this file switches back to it
    const switchTo = {};
    switchTo[REKA_STORE_SLOT] = slot;
    switchTo[REKA_STORE_VERSION] = version;
    const oldVersion = props.getProperty(REKA_STORE_VERSION);
    if ((oldSlot === 'A' || oldSlot === 'B') && oldVersion) {
      switchTo[REKA_STORE_PREV_SLOT] = oldSlot;
      switchTo[REKA_STORE_PREV_VERSION] = oldVersion;
    }
    props.setProperties(switchTo);
    props.deleteProperty(REKA_STORE_FAILED);

    return { ok: true, updated: true, version: version, message: 'Apps Script diperbarui ke versi ' + version + '.' };
  } catch (err) {
    return { ok: false, message: 'Pembaruan Apps Script gagal: ' + (err && err.message ? err.message : String(err)) };
  } finally {
    lock.releaseLock();
  }
}

/** The stored copy's code, kept unpacked in the script cache so a run need not unzip it */
function storedCodeSource_(version) {
  const cache = CacheService.getScriptCache();
  const key = 'reka_code_' + version;
  const hit = cache.get(key);
  if (hit) return hit;
  const stored = readStoredCode_();
  if (!stored || stored.version !== version) return null;
  // Over the cache's 100 KB value limit it is simply read again next time
  if (stored.code.length < 95000) cache.put(key, stored.code, 21600);
  return stored.code;
}

// Runs on every execution, after everything above is defined. The stored copy contains
// this same block; the flag keeps it from loading itself again.
(function rekaUseNewerCode_() {
  if (globalThis.__rekaLoadingStored) return;
  let version = null;
  let source = null;
  try {
    const props = PropertiesService.getScriptProperties();
    version = props.getProperty(REKA_STORE_VERSION);
    if (!version || compareCodeVersions_(version, REKA_CODE_VERSION) <= 0) return;
    if (props.getProperty(REKA_STORE_FAILED) === version) return;
    source = storedCodeSource_(version);
  } catch (_e) {
    return;
  }
  if (!source) return;
  globalThis.__rekaLoadingStored = true;
  try {
    (0, eval)(source);
  } catch (err) {
    console.error('Kode RÉKA tersimpan versi ' + version + ' gagal dimuat: ' + err);
    // Marked so it is not offered again (the app hears of it through codeInfo); the next
    // run goes back to the copy used before it, or to this file when there is none
    try {
      const props = PropertiesService.getScriptProperties();
      const back = {};
      back[REKA_STORE_FAILED] = version;
      const prevSlot = props.getProperty(REKA_STORE_PREV_SLOT);
      const prevVersion = props.getProperty(REKA_STORE_PREV_VERSION);
      if ((prevSlot === 'A' || prevSlot === 'B') && prevVersion && prevVersion !== version) {
        back[REKA_STORE_SLOT] = prevSlot;
        back[REKA_STORE_VERSION] = prevVersion;
        props.setProperties(back);
        props.deleteProperty(REKA_STORE_PREV_SLOT);
        props.deleteProperty(REKA_STORE_PREV_VERSION);
      } else {
        props.setProperties(back);
        props.deleteProperty(REKA_STORE_VERSION);
      }
    } catch (_e2) {
      // nothing more to do
    }
  } finally {
    globalThis.__rekaLoadingStored = false;
  }
})();
