/**
 * Body Tape backend. Bind this script to a private Google Sheet
 * (Extensions > Apps Script), run setup() once, then Deploy > New deployment >
 * Web app, "Execute as: Me", "Who has access: Anyone". Paste the /exec URL and
 * the token (from the execution log) into the app's Settings.
 *
 * Rows: one per measurement session, keyed by a client-generated id so retries
 * never duplicate. New keys sent by the app become new columns automatically.
 */
const SHEET_NAME = 'Sessions';
const BASE_HEADERS = ['id', 'logged_at', 'date'];

function setup() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('TOKEN');
  if (!token) {
    token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('TOKEN', token);
  }
  getSheet_();
  Logger.log('TOKEN: ' + token);
}

function resetToken() {
  PropertiesService.getScriptProperties().deleteProperty('TOKEN');
  setup();
}

function doGet() {
  return out_({ ok: true, app: 'bodytape' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ ok: false, error: 'bad_request' });
  }
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || !req || req.token !== token) return out_({ ok: false, error: 'unauthorized' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    switch (req.action) {
      case 'ping': return out_({ ok: true });
      case 'upsert': return out_(upsert_(req.entry));
      case 'delete': return out_(remove_(req.id));
      case 'list': return out_(list_());
      default: return out_({ ok: false, error: 'unknown_action' });
    }
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, BASE_HEADERS.length).setValues([BASE_HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function headers_(sheet) {
  const n = Math.max(sheet.getLastColumn(), 1);
  return sheet.getRange(1, 1, 1, n).getValues()[0].map(String);
}

function findRow_(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2) return -1;
  const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

function upsert_(entry) {
  if (!entry || !entry.id) return { ok: false, error: 'missing_id' };
  const sheet = getSheet_();
  let headers = headers_(sheet);
  const missing = Object.keys(entry).filter(function (k) { return headers.indexOf(k) === -1; });
  if (missing.length) {
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    headers = headers.concat(missing);
  }
  const row = headers.map(function (h) { return entry[h] === undefined || entry[h] === null ? '' : entry[h]; });
  const r = findRow_(sheet, entry.id);
  if (r > 0) sheet.getRange(r, 1, 1, row.length).setValues([row]);
  else sheet.appendRow(row);
  return { ok: true, updated: r > 0 };
}

function remove_(id) {
  const sheet = getSheet_();
  const r = findRow_(sheet, id);
  if (r > 0) sheet.deleteRow(r);
  return { ok: true, deleted: r > 0 };
}

function list_() {
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  const headers = headers_(sheet);
  if (last < 2) return { ok: true, rows: [] };
  const vals = sheet.getRange(2, 1, last - 1, headers.length).getValues();
  const rows = vals.map(function (v) {
    const o = {};
    headers.forEach(function (h, i) {
      let x = v[i];
      if (x instanceof Date) x = Utilities.formatDate(x, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      if (x !== '') o[h] = x;
    });
    return o;
  }).filter(function (o) { return o.id; });
  return { ok: true, rows: rows };
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
