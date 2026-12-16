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

const API_INDONESIA_HOLIDAY_URL = 'https://use.apiindonesia.id/api/v1/libur';

const SHEET_SCHEMAS = {
  Transactions: [
    'id', 'type', 'amount', 'date', 'categoryId', 'goalId',
    'billId', 'billPeriodId', 'note', 'createdAt', 'updatedAt', 'deletedAt',
    'periodCloseOf',
  ],
  Categories: [
    'id', 'kind', 'name', 'icon', 'color', 'budgetType', 'budgetValue',
    'percentageBase', 'showDailyAllowance', 'isSalaryTrigger', 'sortOrder', 'createdAt', 'updatedAt', 'deletedAt', 'keywords',
    'customIconDataUrl', 'excludeFromIncomeBase',
  ],
  SavingsGoals: [
    'id', 'name', 'targetAmount', 'initialSaved', 'targetDate',
    'color', 'icon', 'createdAt', 'updatedAt', 'deletedAt',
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
  return HtmlService.createHtmlOutputFromFile('Dashboard')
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

function readFullPayloadFromSheets_(ss) {
  const txRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'Transactions', SHEET_SCHEMAS.Transactions),
    SHEET_SCHEMAS.Transactions
  ).map(function (r) {
    return {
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
  });

  const catRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'Categories', SHEET_SCHEMAS.Categories),
    SHEET_SCHEMAS.Categories
  ).map(function (r) {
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
  });

  const goalRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'SavingsGoals', SHEET_SCHEMAS.SavingsGoals),
    SHEET_SCHEMAS.SavingsGoals
  ).map(function (r) {
    return {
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
  });

  const billRows = readObjectsFromSheet_(
    ensureSheetWithHeader_(ss, 'RecurringBills', SHEET_SCHEMAS.RecurringBills),
    SHEET_SCHEMAS.RecurringBills
  ).map(function (r) {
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
  });

  const holidayRows = readObjectsFromSheet_(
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
    if (!prev) {
      order.push(k);
      map[k] = item;
    } else if (!updatedAtField || String(item[updatedAtField] || '') >= String(prev[updatedAtField] || '')) {
      map[k] = item;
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
  const stored = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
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
