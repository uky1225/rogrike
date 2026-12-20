/**
 * Pixel Arena - 공용 TOP 10 Google Sheets API
 * 기본 열: A=이름 / B=생존 시간(mm:ss.mmm) / C=날짜. 제목이 있으면 1행 전체에서 열을 찾아 사용합니다.
 * 요청 ID는 기존 데이터가 없는 첫 번째 보조 열(D 또는 그 이후)에 숨겨 보관합니다.
 * 게임 버전 확인은 GitHub의 별도 version JS가 담당하므로 이 코드는 기록 저장/조회만 담당합니다.
 */

const SPREADSHEET_ID = ''; // 시트에 연결된 스크립트면 비워 둡니다. 독립형이면 대상 스프레드시트 ID를 입력하세요.
const RECORD_SHEET_NAME = ''; // 저장 탭 이름을 정확히 입력하는 것을 권장합니다. 비우면 후보 탭을 자동 탐색합니다.
const REQUEST_ID_HEADER = '요청 ID';
const RECORD_LOCK_TOTAL_WAIT_MS = 24000;

function getRecordSpreadsheet_() {
  const spreadsheet = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) {
    throw new Error('대상 스프레드시트를 찾지 못했습니다. 스프레드시트에서 확장 프로그램 > Apps Script로 열거나 SPREADSHEET_ID를 설정하세요.');
  }
  return spreadsheet;
}

function normalizeHeader_(value) {
  return String(value || '').replace(/[\s_\-]/g, '').toLowerCase();
}

function getRecordColumnMap_(sheet) {
  // 제목은 A~C에 한정하지 않고 1행 전체에서 찾습니다.
  // 예: A=순위, B=이름, C=생존 시간, D=날짜 구조도 지원합니다.
  const width = Math.max(3, sheet.getLastColumn());
  const rawHeaders = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  const headers = rawHeaders.map(normalizeHeader_);

  const nameHeaders = ['이름', '닉네임', '플레이어', '사용자', 'name', 'player', 'username'];
  const timeHeaders = ['시간', '생존시간', '생존기록', '기록시간', '기록초', '최고기록', '기록', 'time', 'survivaltime', 'duration'];
  const dateHeaders = ['날짜', '날자', '일자', '기록일', '기록날짜', '등록일', '등록일시', '날짜시간', 'date', 'datetime', 'timestamp'];

  const findUnique = (aliases, label) => {
    const matches = [];
    headers.forEach((value, index) => {
      if (aliases.includes(value)) matches.push(index);
    });
    if (matches.length > 1) {
      throw new Error('1행에 ' + label + ' 제목이 여러 개 있습니다. 제목을 하나만 남겨 주세요.');
    }
    return matches.length ? matches[0] : null;
  };

  const name = findUnique(nameHeaders, '이름');
  const time = findUnique(timeHeaders, '생존 시간');
  const date = findUnique(dateHeaders, '날짜');
  const found = [name, time, date];

  if (found.every(index => index !== null) && new Set(found).size === 3) {
    return { name, time, date, width: Math.max(name, time, date) + 1 };
  }

  // 완전히 빈 1행일 때만 기본 A=이름/B=시간/C=날짜를 사용합니다.
  // 일부 제목만 있거나 인식되지 않는 제목이 있으면 임의로 열을 덮어쓰지 않고 오류를 냅니다.
  const hasAnyHeaderText = rawHeaders.some(value => String(value || '').trim() !== '');
  if (!hasAnyHeaderText) {
    return { name: 0, time: 1, date: 2, width: 3 };
  }

  const missing = [];
  if (name === null) missing.push('이름');
  if (time === null) missing.push('생존 시간');
  if (date === null) missing.push('날짜');
  if (new Set(found.filter(index => index !== null)).size !== found.filter(index => index !== null).length) {
    throw new Error('이름·생존 시간·날짜 제목이 서로 다른 열에 있어야 합니다.');
  }
  throw new Error('기록 시트 1행에서 다음 열 제목을 찾지 못했습니다: ' + missing.join(', ') + '. 1행에 이름, 생존 시간, 날짜 제목을 각각 입력하세요.');
}

function hasRecordHeaders_(sheet) {
  try {
    const columns = getRecordColumnMap_(sheet);
    const width = Math.max(3, sheet.getLastColumn());
    const header = sheet.getRange(1, 1, 1, width).getDisplayValues()[0].map(normalizeHeader_);
    const nameHeaders = ['이름', '닉네임', '플레이어', '사용자', 'name', 'player', 'username'];
    const timeHeaders = ['시간', '생존시간', '생존기록', '기록시간', '기록초', '최고기록', '기록', 'time', 'survivaltime', 'duration'];
    const dateHeaders = ['날짜', '날자', '일자', '기록일', '기록날짜', '등록일', '등록일시', '날짜시간', 'date', 'datetime', 'timestamp'];
    return nameHeaders.includes(header[columns.name]) &&
      timeHeaders.includes(header[columns.time]) &&
      dateHeaders.includes(header[columns.date]);
  } catch (_) {
    return false;
  }
}

function parseTimeMs_(value, rawValue) {
  if (rawValue instanceof Date && !isNaN(rawValue.getTime())) {
    return ((rawValue.getHours() * 60 + rawValue.getMinutes()) * 60 + rawValue.getSeconds()) * 1000 + rawValue.getMilliseconds();
  }
  const text = String(value == null ? '' : value).trim();
  let match = text.match(/^(\d+):(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/);
  if (match) {
    const ms = Number(String(match[4] || '0').padEnd(3, '0'));
    return ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 + ms;
  }
  match = text.match(/^(\d+):(\d{1,2})(?:\.(\d{1,3}))?$/);
  if (match) {
    const ms = Number(String(match[3] || '0').padEnd(3, '0'));
    return (Number(match[1]) * 60 + Number(match[2])) * 1000 + ms;
  }
  if (typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue >= 0 && rawValue < 1 && text.includes(':')) {
    return Math.round(rawValue * 86400000);
  }
  if (/^\d+(\.\d+)?$/.test(text)) return Math.max(0, Math.round(Number(text) * 1000));
  return null;
}

function formatTimeMs_(milliseconds) {
  const total = Math.max(0, Math.floor(Number(milliseconds) || 0));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0') + '.' + String(millis).padStart(3, '0');
}

function validRecordCount_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const columns = getRecordColumnMap_(sheet);
  const width = Math.max(columns.name, columns.time, columns.date) + 1;
  const count = Math.min(lastRow - 1, 5000);
  const range = sheet.getRange(2, 1, count, width);
  const display = range.getDisplayValues();
  const raw = range.getValues();
  let valid = 0;
  for (let i = 0; i < display.length; i++) {
    const name = String(display[i][columns.name] || '').trim();
    const time = parseTimeMs_(display[i][columns.time], raw[i][columns.time]);
    if (name && time !== null) valid++;
  }
  return valid;
}

function getRequestIdColumn_(sheet, createIfMissing, recordColumns) {
  const dataWidth = recordColumns
    ? Math.max(recordColumns.name, recordColumns.time, recordColumns.date) + 1
    : 3;
  const lastColumn = Math.max(sheet.getLastColumn(), dataWidth);
  if (lastColumn >= 1) {
    const headers = sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0];
    for (let i = 0; i < headers.length; i++) {
      const key = normalizeHeader_(headers[i]);
      if (['요청id', 'requestid', 'requestkey'].includes(key)) return i + 1;
    }
  }
  if (!createIfMissing) return null;

  // 기존 데이터 열은 건드리지 않고 데이터 영역의 가장 오른쪽 다음 열에 요청 ID를 둡니다.
  const newColumn = Math.max(lastColumn + 1, dataWidth + 1, 4);
  sheet.getRange(1, newColumn).setValue(REQUEST_ID_HEADER);
  try { sheet.hideColumns(newColumn); } catch (_) {}
  return newColumn;
}

function getRecordSheet_(ensureRequestIdColumn = false) {
  const spreadsheet = getRecordSpreadsheet_();
  const candidates = spreadsheet.getSheets().filter(sheet => sheet.getName() !== '게임 업데이트');
  let sheet = null;

  if (RECORD_SHEET_NAME) {
    sheet = spreadsheet.getSheetByName(RECORD_SHEET_NAME);
    if (!sheet) {
      throw new Error('RECORD_SHEET_NAME에 지정한 탭을 찾지 못했습니다: ' + RECORD_SHEET_NAME);
    }
  } else if (candidates.length === 1) {
    sheet = candidates[0];
  } else {
    const headerMatches = candidates.filter(hasRecordHeaders_);
    if (headerMatches.length === 1) {
      sheet = headerMatches[0];
    } else {
      const names = candidates.map(item => item.getName()).join(', ');
      throw new Error('기록 탭을 안전하게 자동 선택할 수 없습니다. RECORD_SHEET_NAME에 실제 탭 이름을 입력하세요. 후보: ' + names);
    }
  }

  const columns = getRecordColumnMap_(sheet);
  if (ensureRequestIdColumn) getRequestIdColumn_(sheet, true, columns);
  return sheet;
}

function output_(payload, callback) {
  const json = JSON.stringify(payload);
  if (callback && /^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function getRequestRow_(sheet, requestId) {
  if (!requestId) return null;
  const col = getRequestIdColumn_(sheet, false);
  const lastRow = sheet.getLastRow();
  if (!col || lastRow < 2) return null;
  const found = sheet.getRange(2, col, lastRow - 1, 1).createTextFinder(requestId).matchEntireCell(true).findNext();
  return found ? found.getRow() : null;
}

function findFirstEmptyRecordRow_(sheet, requestIdColumn) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 2;
  const lastColumn = Math.max(sheet.getLastColumn(), requestIdColumn, 3);
  const rows = sheet.getRange(2, 1, lastRow - 1, lastColumn).getDisplayValues();
  for (let r = 0; r < rows.length; r++) {
    if (rows[r].every(value => !String(value || '').trim())) return r + 2;
  }
  return lastRow + 1;
}

function acquireRecordLockWithRandomBackoff_(lock) {
  const deadline = Date.now() + RECORD_LOCK_TOTAL_WAIT_MS;
  if (lock.tryLock(250)) return true;
  while (Date.now() < deadline) {
    Utilities.sleep(120 + Math.floor(Math.random() * 680));
    if (lock.tryLock(350)) return true;
  }
  return false;
}

function saveRecord_(payload) {
  const name = String(payload.name || '').trim().replace(/[<>]/g, '').slice(0, 16);
  if (!name) return { ok: false, retryable: false, error: '이름을 입력해야 합니다.' };

  const milliseconds = Number(payload.timeMs);
  const time = Number.isFinite(milliseconds) && milliseconds >= 0
    ? formatTimeMs_(milliseconds)
    : String(payload.time || '').trim();
  if (!/^\d+:\d{2}\.\d{3}$/.test(time)) {
    return { ok: false, retryable: false, error: '시간 형식이 올바르지 않습니다. mm:ss.mmm 형식이어야 합니다.' };
  }

  const requestId = String(payload.requestId || '').trim().slice(0, 100);
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) {
    return { ok: false, retryable: false, error: '기록 요청 ID가 올바르지 않습니다.' };
  }
  const date = String(payload.date || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss')).trim().slice(0, 32);
  const safeName = /^[=+\-@]/.test(name) ? "'" + name : name;

  const lock = LockService.getScriptLock();
  let lockAcquired = false;
  try {
    lockAcquired = acquireRecordLockWithRandomBackoff_(lock);
    if (!lockAcquired) return { ok: false, retryable: true, error: '업로드 요청이 몰려 잠금을 기다리지 못했습니다. 잠시 후 다시 시도합니다.' };

    const sheet = getRecordSheet_(true);
    const columns = getRecordColumnMap_(sheet);
    const dataWidth = Math.max(columns.name, columns.time, columns.date) + 1;
    const requestColumn = getRequestIdColumn_(sheet, true, columns);
    const existingRow = getRequestRow_(sheet, requestId);
    if (existingRow) {
      const existing = sheet.getRange(existingRow, 1, 1, dataWidth).getDisplayValues()[0];
      return {
        ok: true,
        duplicate: true,
        saved: {
          row: existingRow,
          name: String(existing[columns.name] || ''),
          time: String(existing[columns.time] || ''),
          date: String(existing[columns.date] || '')
        }
      };
    }

    const nextRow = Math.max(2, findFirstEmptyRecordRow_(sheet, requestColumn));
    // 실제 제목으로 찾은 세 셀만 기록합니다. 순위/메모 등 다른 열은 덮어쓰지 않습니다.
    const nameCell = sheet.getRange(nextRow, columns.name + 1);
    nameCell.setNumberFormat('@');
    nameCell.setValue(safeName);
    const timeCell = sheet.getRange(nextRow, columns.time + 1);
    timeCell.setNumberFormat('@');
    timeCell.setValue(time);
    const dateCell = sheet.getRange(nextRow, columns.date + 1);
    dateCell.setNumberFormat('@');
    dateCell.setValue(date);
    const idCell = sheet.getRange(nextRow, requestColumn);
    idCell.setNumberFormat('@');
    idCell.setValue(requestId);
    SpreadsheetApp.flush();

    const written = sheet.getRange(nextRow, 1, dataWidth).getDisplayValues()[0];
    const writtenId = String(sheet.getRange(nextRow, requestColumn).getDisplayValue() || '');
    if (String(written[columns.name]) !== name || String(written[columns.time]) !== time ||
        String(written[columns.date]) !== date || writtenId !== requestId) {
      throw new Error('시트에 기록을 입력했지만 저장 확인에 실패했습니다. 열 제목과 저장 권한을 확인하세요.');
    }
    return { ok: true, duplicate: false, saved: { row: nextRow, name: name, time: time, date: date } };
  } catch (error) {
    const message = String(error && error.message || error);
    const configurationError = /대상 스프레드시트|기록 시트를 찾지 못했습니다|기록 탭을 안전하게 자동 선택|RECORD_SHEET_NAME에 지정한 탭|1행에 .* 제목|기록 시트 1행|서로 다른 열/.test(message);
    return { ok: false, retryable: !configurationError, error: message };
  } finally {
    if (lockAcquired && lock.hasLock()) lock.releaseLock();
  }
}

function listRecords_() {
  const sheet = getRecordSheet_();
  const lastRow = sheet.getLastRow();
  const columns = getRecordColumnMap_(sheet);
  const width = Math.max(columns.name, columns.time, columns.date) + 1;
  let records = [];
  if (lastRow >= 2) {
    const range = sheet.getRange(2, 1, lastRow - 1, width);
    const displayRows = range.getDisplayValues();
    const rawRows = range.getValues();
    records = displayRows.map((row, index) => {
      const timeMs = parseTimeMs_(row[columns.time], rawRows[index][columns.time]);
      return {
        name: String(row[columns.name] || '').trim(),
        time: Number.isFinite(timeMs) ? formatTimeMs_(timeMs) : String(row[columns.time] || '').trim(),
        timeMs: timeMs,
        date: String(row[columns.date] || '').trim()
      };
    }).filter(record => record.name && Number.isFinite(record.timeMs) && record.timeMs >= 0)
      .sort((a, b) => (b.timeMs - a.timeMs) || b.date.localeCompare(a.date));
  }
  return { ok: true, totalRecords: records.length, records: records.slice(0, 10) };
}

function doGet(event) {
  const params = event && event.parameter ? event.parameter : {};
  try {
    if (params.action === 'health') {
      const spreadsheet = getRecordSpreadsheet_();
      const candidateSheets = spreadsheet.getSheets()
        .filter(candidate => candidate.getName() !== '게임 업데이트')
        .map(candidate => {
          let hasHeaders = false;
          let validCount = 0;
          let columnMap = null;
          let inspectionError = '';
          try {
            hasHeaders = hasRecordHeaders_(candidate);
            columnMap = getRecordColumnMap_(candidate);
            validCount = validRecordCount_(candidate);
          } catch (error) {
            inspectionError = String(error && error.message || error);
          }
          const previewWidth = Math.max(3, Math.min(candidate.getLastColumn(), 15));
          return {
            name: candidate.getName(),
            lastRow: candidate.getLastRow(),
            lastColumn: candidate.getLastColumn(),
            headers: candidate.getRange(1, 1, 1, previewWidth).getDisplayValues()[0],
            hasRecordHeaders: hasHeaders,
            validRecordCount: validCount,
            columnMap: columnMap,
            inspectionError: inspectionError
          };
        });
      let selectedSheet = null;
      let selectionError = '';
      try {
        selectedSheet = getRecordSheet_();
      } catch (error) {
        selectionError = String(error && error.message || error);
      }
      return output_({
        ok: Boolean(selectedSheet),
        service: 'Pixel Arena Google Sheets API',
        apiVersion: '2026.12.20.22',
        spreadsheetId: spreadsheet.getId(),
        spreadsheetName: spreadsheet.getName(),
        spreadsheetUrl: spreadsheet.getUrl(),
        configuredRecordSheetName: RECORD_SHEET_NAME || '(자동 선택)',
        recordSheet: selectedSheet ? selectedSheet.getName() : null,
        lastRow: selectedSheet ? selectedSheet.getLastRow() : null,
        recordColumnMap: selectedSheet ? getRecordColumnMap_(selectedSheet) : null,
        candidateSheets: candidateSheets,
        error: selectionError || null,
        actions: ['health', 'list', 'append', 'check', 'updateCheck'],
        updateSource: 'GitHub version JS (Google Sheets is not used for game updates)'
      }, params.callback);
    }

    if (params.action === 'append') {
      return output_(saveRecord_({
        name: params.name,
        timeMs: params.timeMs,
        time: params.time,
        date: params.date,
        requestId: params.requestId
      }), params.callback);
    }

    // 게임 업데이트 확인은 기록 탭 선택과 관계없이 항상 응답합니다.
    if (params.action === 'updateCheck') {
      return output_({ ok: true, enabled: false, version: '', url: '', message: '게임 업데이트는 GitHub version JS에서 확인합니다.' }, params.callback);
    }

    const sheet = getRecordSheet_();
    if (params.action === 'check') {
      const requestId = String(params.requestId || '').trim();
      return output_({ ok: true, saved: Boolean(requestId && getRequestRow_(sheet, requestId)) }, params.callback);
    }
    return output_(listRecords_(), params.callback);
  } catch (error) {
    return output_({ ok: false, retryable: false, error: String(error && error.message || error), records: [] }, params.callback);
  }
}
function doPost(event) {
  try {
    const raw = event && event.postData && event.postData.contents;
    if (!raw) return output_({ ok: false, retryable: false, error: '전달된 기록 데이터가 없습니다.' });
    const payload = JSON.parse(raw);
    if (payload && payload.action === 'append') return output_(saveRecord_(payload));
    return output_(saveRecord_(payload));
  } catch (error) {
    return output_({ ok: false, retryable: false, error: String(error && error.message || error) });
  }
}
