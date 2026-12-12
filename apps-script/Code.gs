/**
 * Audit Kehidupan - Google Apps Script Backend & Web Dashboard
 *
 * Cara konfigurasi rahasia (WAJIB):
 * 1. Buka Project Settings (ikon roda gigi) di editor Apps Script.
 * 2. Pada bagian Script Properties, tambahkan properti:
 *    - SYNC_KEY : isi dengan kata sandi acak yang panjang dan rahasia milikmu sendiri.
 * 3. Jalankan fungsi setupAuditKehidupan() sekali untuk menyiapkan semua tab Sheet.
 * 4. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 * 5. Salin URL Web App dan SYNC_KEY tersebut ke menu Pengaturan di aplikasi Android.
 */

const SHEET_SCHEMAS = {
  Transactions: [
    'id', 'type', 'amount', 'date', 'categoryId', 'goalId',
    'billId', 'billPeriodId', 'note', 'createdAt', 'updatedAt', 'deletedAt',
  ],
  Categories: [
    'id', 'kind', 'name', 'icon', 'color', 'budgetType', 'budgetValue',
    'percentageBase', 'isSalaryTrigger', 'sortOrder', 'createdAt', 'updatedAt', 'deletedAt',
  ],
  SavingsGoals: [
    'id', 'name', 'targetAmount', 'initialSaved', 'targetDate',
    'color', 'icon', 'createdAt', 'updatedAt', 'deletedAt',
  ],
  RecurringBills: [
    'id', 'name', 'amount', 'dueDay', 'categoryId',
    'color', 'icon', 'active', 'createdAt', 'updatedAt', 'deletedAt',
  ],
  Holidays: ['date', 'name', 'isCustom', 'deletedAt'],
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
      'PERINGATAN: Script Property SYNC_KEY belum diisi. Buka Project Settings -> Script Properties -> tambahkan SYNC_KEY sebelum deploy.'
    );
  } else {
    Logger.log('Semua tab Audit Kehidupan siap digunakan dan SYNC_KEY sudah terpasang.');
  }
}

/**
 * Menyajikan Web Dashboard (data baru dikirim setelah SYNC_KEY diverifikasi di sisi server).
 */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Dashboard')
    .setTitle('Audit Kehidupan | Dashboard Keuangan')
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
        message: 'Kunci Sinkronisasi tidak cocok atau SYNC_KEY belum diatur di Script Properties.',
      });
    }

    if (body.action === 'push') {
      return jsonResponse_(handlePush_(body.payload));
    }

    if (body.action === 'pull') {
      return jsonResponse_(handlePull_());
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
 * Dipanggil oleh Dashboard.html via google.script.run setelah pengguna memasukkan SYNC_KEY.
 */
function getDashboardData(syncKey) {
  if (!verifySyncKey_(syncKey)) {
    return {
      ok: false,
      message: 'Kunci Sinkronisasi salah. Periksa nilai SYNC_KEY pada Script Properties.',
    };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pulled = readFullPayloadFromSheets_(ss);
  const meta = readKeyValueSheet_(ensureSheetWithHeader_(ss, 'SyncMeta', SHEET_SCHEMAS.SyncMeta));

  return {
    ok: true,
    syncedAt: meta.lastSyncedAt || null,
    payload: pulled,
  };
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
        deviceLabel: payload.deviceLabel || 'Audit Kehidupan',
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
      isSalaryTrigger: toBool_(r.isSalaryTrigger),
      sortOrder: Number(r.sortOrder || 0),
      createdAt: String(r.createdAt || ''),
      updatedAt: String(r.updatedAt || ''),
      deletedAt: r.deletedAt ? String(r.deletedAt) : null,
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
      return val === null || val === undefined ? '' : val;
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

function verifySyncKey_(incoming) {
  const expected = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
  if (!expected || typeof incoming !== 'string') return false;
  if (expected.length !== incoming.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ incoming.charCodeAt(i);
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

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
