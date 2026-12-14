/**
 * Google Apps Script Web App for Qalam Note Anonymous Telemetry & Feedback
 *
 * Setup:
 * 1. Create a Google Sheet and rename the first tab to "Users".
 * 2. Open Extensions -> Apps Script and paste this file.
 * 3. Add Script Property `GAS_SHARED_SECRET` in Project Settings.
 * 4. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 */

function ensureHeaders_(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
    return;
  }
  var firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  var hasHeader =
    String(firstRow[0]).trim() === headers[0] &&
    String(firstRow[1]).trim() === headers[1];
  if (!hasHeader) {
    sheet.insertRowBefore(1);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}

function safeText_(val) {
  var s = String(val == null ? '' : val);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function formatDateCell_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(val || '').trim().slice(0, 10);
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    var expectedSecret = String(PropertiesService.getScriptProperties().getProperty('GAS_SHARED_SECRET') || '').trim();
    if (expectedSecret && String(data.secret || '').trim() !== expectedSecret) {
      return jsonOut_({ status: 'error', message: 'unauthorized' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var nowIso = new Date().toISOString();
    var todayWib = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    var action = String(data.action || 'ping').toLowerCase();
    var deviceId = String(data.device_id || '').trim();
    var deviceType = String(data.device_type || 'Perangkat Tidak Dikenal').trim();
    var appVersion = String(data.app_version || '').trim();

    if (action === 'feedback') {
      var fbSheet = ss.getSheetByName('Feedback') || ss.insertSheet('Feedback');
      var fbHeaders = [
        'timestamp',
        'device_id',
        'device_type',
        'kategori',
        'pesan',
        'kontak',
        'app_version',
        'status'
      ];
      ensureHeaders_(fbSheet, fbHeaders);

      var category = String(data.category || 'Pesan').trim();
      var message = String(data.message || '').trim();
      var contact = String(data.contact || '').trim();
      if (!message) {
        return jsonOut_({ status: 'error', message: 'empty_message' });
      }

      fbSheet.appendRow([
        nowIso,
        safeText_(deviceId),
        safeText_(deviceType),
        safeText_(category),
        safeText_(message),
        safeText_(contact),
        safeText_(appVersion),
        'Baru'
      ]);
      return jsonOut_({ status: 'success', action: 'feedback' });
    }

    var userSheet = ss.getSheetByName('Users') || ss.getSheetByName('users') || ss.insertSheet('Users');
    var userHeaders = [
      'first_seen',
      'last_ping',
      'last_ping_date',
      'device_id',
      'device_type',
      'active_days',
      'total_pings',
      'app_version'
    ];
    ensureHeaders_(userSheet, userHeaders);

    var pingDate = /^\d{4}-\d{2}-\d{2}$/.test(String(data.local_date || ''))
      ? String(data.local_date)
      : todayWib;

    var values = userSheet.getDataRange().getValues();
    var rowIndex = -1;
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][3] || '').trim() === deviceId && deviceId !== '') {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex > 0) {
      var prevDate = formatDateCell_(values[rowIndex - 1][2]);
      var prevDays = Number(values[rowIndex - 1][5] || 0) || 0;
      var prevPings = Number(values[rowIndex - 1][6] || 0) || 0;
      var nextDays = prevDate !== pingDate ? prevDays + 1 : Math.max(1, prevDays);
      var nextPings = prevPings + 1;

      userSheet.getRange(rowIndex, 2).setValue(nowIso);
      userSheet.getRange(rowIndex, 3).setNumberFormat('@').setValue(pingDate);
      if (deviceType && deviceType !== 'Perangkat Tidak Dikenal') {
        userSheet.getRange(rowIndex, 5).setValue(safeText_(deviceType));
      }
      userSheet.getRange(rowIndex, 6).setValue(nextDays);
      userSheet.getRange(rowIndex, 7).setValue(nextPings);
      if (appVersion) {
        userSheet.getRange(rowIndex, 8).setValue(safeText_(appVersion));
      }

      return jsonOut_({ status: 'success', action: 'ping', active_days: nextDays, total_pings: nextPings });
    }

    userSheet.appendRow([
      nowIso,
      nowIso,
      pingDate,
      safeText_(deviceId),
      safeText_(deviceType),
      1,
      1,
      safeText_(appVersion)
    ]);
    userSheet.getRange(userSheet.getLastRow(), 3).setNumberFormat('@');

    return jsonOut_({ status: 'success', action: 'ping', active_days: 1, total_pings: 1 });
  } catch (err) {
    return jsonOut_({ status: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}
