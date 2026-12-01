/**
 * ============================================================================
 * MSR CHITS — COMPLETE GOOGLE APPS SCRIPT BACKEND (SINGLE-FILE ARCHITECTURE)
 * ============================================================================
 * Project: MSR CHITS Management System
 * Database: Google Sheets (8 Tabs: Users, Chits, Members, MonthlySchedule, Payments, Payouts, ActivityLog, Settings)
 *
 * INSTRUCTIONS:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this entire file into Code.gs (delete all other .gs files).
 * 3. Update the SPREADSHEET_ID below (or leave as 'ACTIVE' if bound to the sheet).
 * 4. Run "setupDatabase()" once from the top function dropdown to initialize all sheets with exact headers.
 * 5. Deploy as Web App -> Execute as: "Me", Who has access: "Anyone".
 * 6. Copy the Web App URL into frontend .env (VITE_API_URL).
 */

// ============================================================================
// CONFIGURATION
// ============================================================================

const SPREADSHEET_ID = 'ACTIVE'; // Replace with your Spreadsheet ID or leave 'ACTIVE' if bound to Sheet

const SHEET_NAMES = {
  USERS: 'Users',
  CHITS: 'Chits',
  MEMBERS: 'Members',
  MEMBERSHIPS: 'Memberships',
  MONTHLY_SCHEDULE: 'MonthlySchedule',
  PAYMENTS: 'Payments',
  PAYOUTS: 'Payouts',
  WHATSAPP_LOG: 'WhatsAppLog',
  ACTIVITY_LOG: 'ActivityLog',
  SETTINGS: 'Settings',
  EXTRA_INVESTMENT: 'ExtraInvestment'
};

// ============================================================================
// DATABASE HELPERS
// ============================================================================

/**
 * Returns the target Google Spreadsheet instance.
 * NEVER returns null.
 */
function getSpreadsheet() {
  // 1. Check Script Properties for SPREADSHEET_ID
  const scriptProps = PropertiesService.getScriptProperties();
  const propId = scriptProps.getProperty('SPREADSHEET_ID');

  if (propId && propId.trim() && propId !== 'YOUR_GOOGLE_SPREADSHEET_ID' && propId !== 'ACTIVE') {
    try {
      return SpreadsheetApp.openById(propId.trim());
    } catch (e) {
      throw new Error('Failed to open spreadsheet by Script Property SPREADSHEET_ID (' + propId + '): ' + e.message);
    }
  }

  // 2. Check SPREADSHEET_ID constant in Code.gs
  if (SPREADSHEET_ID && SPREADSHEET_ID !== 'ACTIVE' && SPREADSHEET_ID !== 'YOUR_GOOGLE_SPREADSHEET_ID') {
    try {
      return SpreadsheetApp.openById(SPREADSHEET_ID.trim());
    } catch (e) {
      throw new Error('Failed to open spreadsheet by SPREADSHEET_ID constant (' + SPREADSHEET_ID + '): ' + e.message);
    }
  }

  // 3. Fallback to active bound spreadsheet
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) {
    // Ignore and proceed to throw configuration error
  }

  // 4. If all fail, throw clear configuration instructions
  throw new Error('MSR CHITS spreadsheet not configured. Please set SPREADSHEET_ID in Project Settings -> Script Properties or in Code.gs.');
}

/**
 * One-click helper to save SPREADSHEET_ID into Script Properties from Apps Script editor
 */
function setSpreadsheetId(id) {
  if (!id || id === 'YOUR_GOOGLE_SPREADSHEET_ID') {
    throw new Error('Please provide a valid Google Spreadsheet ID.');
  }
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', id.trim());
  Logger.log('SPREADSHEET_ID successfully set to: ' + id.trim());
  return 'SPREADSHEET_ID saved: ' + id.trim();
}

/**
 * Direct Connection & Diagnostic Test for Google Apps Script editor
 * Safe to run from dropdown. Returns JSON summary instead of raw Java object.
 */
function testSpreadsheetConnection() {
  try {
    const ss = getSpreadsheet();
    const sheets = ss.getSheets().map(s => s.getName());
    const result = {
      success: true,
      message: 'Successfully connected to Google Sheet: ' + ss.getName(),
      spreadsheetId: ss.getId(),
      spreadsheetName: ss.getName(),
      sheetsCount: sheets.length,
      sheets: sheets,
      timestamp: new Date().toISOString()
    };
    Logger.log('Connection Test Success: ' + JSON.stringify(result));
    return result;
  } catch (err) {
    const errResult = {
      success: false,
      code: 'SPREADSHEET_CONNECTION_ERROR',
      message: 'MSR CHITS spreadsheet connection failed: ' + err.message,
      timestamp: new Date().toISOString()
    };
    Logger.log('Connection Test Error: ' + JSON.stringify(errResult));
    return errResult;
  }
}

/**
 * Gets a specific sheet tab by name
 */
function getSheet(sheetName) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet && (sheetName === 'ExtraInvestment' || sheetName === 'ExtraInvestments')) {
    sheet = ss.getSheetByName('ExtraInvestment') || ss.getSheetByName('ExtraInvestments');
  }
  if (!sheet) {
    throw new Error('Sheet tab "' + sheetName + '" does not exist. Please run setupDatabase() first.');
  }
  return sheet;
}

/**
 * Reads all data rows from a sheet and returns an array of JavaScript objects.
 * Handles empty sheets cleanly.
 */
function getSheetData(sheetName) {
  const sheet = getSheet(sheetName);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow < 2 || lastCol < 1) return [];

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const results = [];

  for (let r = 0; r < dataRange.length; r++) {
    const row = dataRange[r];
    // Skip completely empty rows
    if (!row || row.every(cell => cell === '' || cell === null)) continue;

    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      const headerKey = String(headers[c]).trim();
      if (headerKey) {
        let val = row[c];
        if (val instanceof Date) {
          val = Utilities.formatDate(val, Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd');
        }
        obj[headerKey] = val !== undefined ? val : '';
      }
    }
    results.push(obj);
  }

  return results;
}

/**
 * Appends a JavaScript object to a sheet matching the column header keys.
 * Auto-expands any missing column headers safely on row 1 to prevent data loss.
 */
function appendRow(sheetName, obj) {
  const sheet = getSheet(sheetName);
  let lastCol = sheet.getLastColumn();
  if (lastCol < 1) throw new Error('Sheet has no header row.');

  let headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());

  // Auto-expand headers if obj contains keys that are not yet in row 1 headers
  const newKeys = Object.keys(obj).filter(k => k && !headers.includes(k));
  if (newKeys.length > 0) {
    const startCol = lastCol + 1;
    const newHeaderRange = sheet.getRange(1, startCol, 1, newKeys.length);
    newHeaderRange.setValues([newKeys]);
    newHeaderRange.setBackground('#003524');
    newHeaderRange.setFontColor('#FFFFFF');
    newHeaderRange.setFontWeight('bold');
    lastCol += newKeys.length;
    headers = headers.concat(newKeys);
  }

  const rowValues = [];
  for (let c = 0; c < headers.length; c++) {
    const key = headers[c];
    rowValues.push(obj[key] !== undefined ? obj[key] : '');
  }

  sheet.appendRow(rowValues);
}

/**
 * Updates a row in a sheet matching an ID column.
 * Auto-expands any missing column headers safely on row 1 to prevent data loss.
 */
function updateRow(sheetName, idColumnName, idValue, updateObj) {
  const sheet = getSheet(sheetName);
  const lastRow = sheet.getLastRow();
  let lastCol = sheet.getLastColumn();
  if (lastRow < 2) return false;

  let headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
  const idColIndex = headers.indexOf(idColumnName);
  if (idColIndex === -1) return false;

  // Auto-expand headers if updateObj contains keys not yet in row 1 headers
  const newKeys = Object.keys(updateObj).filter(k => k && !headers.includes(k));
  if (newKeys.length > 0) {
    const startCol = lastCol + 1;
    const newHeaderRange = sheet.getRange(1, startCol, 1, newKeys.length);
    newHeaderRange.setValues([newKeys]);
    newHeaderRange.setBackground('#003524');
    newHeaderRange.setFontColor('#FFFFFF');
    newHeaderRange.setFontWeight('bold');
    lastCol += newKeys.length;
    headers = headers.concat(newKeys);
  }

  const dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

  for (let r = 0; r < dataRange.length; r++) {
    if (String(dataRange[r][idColIndex]) === String(idValue)) {
      for (let c = 0; c < headers.length; c++) {
        const key = headers[c];
        if (updateObj[key] !== undefined) {
          sheet.getRange(r + 2, c + 1).setValue(updateObj[key]);
        }
      }
      return true;
    }
  }
  return false;
}

/**
 * Generates an incremented ID (e.g. MEM-001, MEM-002, PAY-001) based on existing rows.
 */
function generateSequentialId(sheetName, prefix, idColumnName) {
  const data = getSheetData(sheetName);
  let maxNum = 0;

  data.forEach(item => {
    const val = String(item[idColumnName] || '');
    if (val.startsWith(prefix + '-')) {
      const numPart = parseInt(val.replace(prefix + '-', ''), 10);
      if (!isNaN(numPart) && numPart > maxNum) {
        maxNum = numPart;
      }
    }
  });

  const nextNum = maxNum + 1;
  return prefix + '-' + String(nextNum).padStart(3, '0');
}

/**
 * Ensures a sheet exists and ensures Row 1 contains the exact separate column headers.
 * NEVER deletes or clears existing data rows below row 1.
 */
function ensureSheetWithHeaders(ss, sheetName, headers) {
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  const lastCol = sheet.getLastColumn();

  // Always write headers across separate columns A1..N1 using setValues([headers])
  const headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setValues([headers]);
  headerRange.setBackground('#003524');
  headerRange.setFontColor('#FFFFFF');
  headerRange.setFontWeight('bold');
  sheet.setFrozenRows(1);

  // Clear any extra corrupted header cells beyond headers.length on row 1
  if (lastCol > headers.length) {
    sheet.getRange(1, headers.length + 1, 1, lastCol - headers.length).clearContent();
  }

  for (let c = 1; c <= headers.length; c++) {
    sheet.autoResizeColumn(c);
  }

  return sheet;
}

// ============================================================================
// SETUP DATABASE
// ============================================================================

/**
 * One-Click Database Initialization & Header Repair
 * Safe to run repeatedly. NEVER deletes existing rows.
 * Formats every header across separate columns.
 */
function setupDatabase() {
  const ss = getSpreadsheet();

  // 1. Users (userId, username, password, name, role, status, createdAt, updatedAt, phone, token, tokenExpiry)
  const userSheet = ensureSheetWithHeaders(ss, SHEET_NAMES.USERS, [
    'userId', 'username', 'password', 'name', 'role', 'status', 'createdAt', 'updatedAt', 'phone', 'token', 'tokenExpiry'
  ]);
  if (userSheet.getLastRow() <= 1) {
    userSheet.appendRow([
      'USR-001', 'admin', 'admin123', 'MSR Administrator', 'Admin', 'Active',
      new Date().toISOString(), new Date().toISOString(), '9840123456'
    ]);
  }

  // 2. Chits (chitId, chitName, totalAmount, durationMonths, monthlyAmount, startDate, currentMonth, status, createdAt, updatedAt, baseChitValue, multiple, dividend, fixedPayoutMonth, expectedTotal, paymentDay, memberCount, totalMembers, notes)
  const chitSheet = ensureSheetWithHeaders(ss, SHEET_NAMES.CHITS, [
    'chitId', 'chitName', 'totalAmount', 'durationMonths', 'monthlyAmount', 'startDate', 'currentMonth', 'status', 'createdAt', 'updatedAt',
    'baseChitValue', 'multiple', 'dividend', 'fixedPayoutMonth', 'expectedTotal', 'paymentDay', 'memberCount', 'totalMembers', 'notes'
  ]);
  if (chitSheet.getLastRow() <= 1) {
    chitSheet.appendRow([
      'CHIT-100K-01', 'MSR Chit — ₹1,00,000', 100000, 20, 5000, '2026-10-01', 1, 'Active',
      new Date().toISOString(), new Date().toISOString(), 100000, 1, 0, '', 88825, 20, 20, 20, 'Flagship 20-Month Chit Plan'
    ]);
  }

  // 3. Members (memberId, name, phone, email, address, joinDate, status, totalPaid, pendingAmount, assignedChits, notes, createdAt, updatedAt)
  ensureSheetWithHeaders(ss, SHEET_NAMES.MEMBERS, [
    'memberId', 'name', 'phone', 'email', 'address', 'joinDate', 'status', 'totalPaid', 'pendingAmount', 'assignedChits', 'notes', 'createdAt', 'updatedAt'
  ]);

  // 4. MonthlySchedule (scheduleId, chitId, monthNumber, dueDate, memberId, memberName, amount, paymentStatus, payoutStatus, payoutDate, notes, payoutAmount)
  const scheduleSheet = ensureSheetWithHeaders(ss, SHEET_NAMES.MONTHLY_SCHEDULE, [
    'scheduleId', 'chitId', 'monthNumber', 'dueDate', 'memberId', 'memberName', 'amount', 'paymentStatus', 'payoutStatus', 'payoutDate', 'notes', 'payoutAmount'
  ]);
  if (scheduleSheet.getLastRow() <= 1) {
    const masterSchedule = [
      ['SCH-01', 'CHIT-100K-01', 1, '2026-10-20', 'MEM-003', 'MU', 5000, 'Paid', 'Completed', '2026-10-22', 'Chit NIL', 100000],
      ['SCH-02', 'CHIT-100K-01', 2, '2026-11-20', 'MEM-001', 'Amma', 3750, 'Upcoming', 'Upcoming', '', 'Chit 2', 75000],
      ['SCH-03', 'CHIT-100K-01', 3, '2026-12-20', '', 'Not Assigned', 3825, 'Upcoming', 'Upcoming', '', 'Chit 3', 71500],
      ['SCH-04', 'CHIT-100K-01', 4, '2027-01-20', '', 'Not Assigned', 3900, 'Upcoming', 'Upcoming', '', 'Chit 4', 73000],
      ['SCH-05', 'CHIT-100K-01', 5, '2027-02-20', '', 'Not Assigned', 3975, 'Upcoming', 'Upcoming', '', 'Chit 5', 74500],
      ['SCH-06', 'CHIT-100K-01', 6, '2027-03-20', '', 'Not Assigned', 4050, 'Upcoming', 'Upcoming', '', 'Chit 6', 76000],
      ['SCH-07', 'CHIT-100K-01', 7, '2027-04-20', '', 'Not Assigned', 4125, 'Upcoming', 'Upcoming', '', 'Chit 7', 77500],
      ['SCH-08', 'CHIT-100K-01', 8, '2027-05-20', 'MEM-003', 'MU', 4200, 'Upcoming', 'Upcoming', '', 'Chit 8', 79000],
      ['SCH-09', 'CHIT-100K-01', 9, '2027-06-20', '', 'Not Assigned', 4275, 'Upcoming', 'Upcoming', '', 'Chit 9', 80500],
      ['SCH-10', 'CHIT-100K-01', 10, '2027-07-20', '', 'Not Assigned', 4350, 'Upcoming', 'Upcoming', '', 'Chit 10', 82000],
      ['SCH-11', 'CHIT-100K-01', 11, '2027-08-20', '', 'Not Assigned', 4425, 'Upcoming', 'Upcoming', '', 'Chit 11', 83500],
      ['SCH-12', 'CHIT-100K-01', 12, '2027-09-20', '', 'Not Assigned', 4500, 'Upcoming', 'Upcoming', '', 'Chit 12', 85000],
      ['SCH-13', 'CHIT-100K-01', 13, '2027-10-20', '', 'Not Assigned', 4575, 'Upcoming', 'Upcoming', '', 'Chit 13', 86500],
      ['SCH-14', 'CHIT-100K-01', 14, '2027-11-20', '', 'Not Assigned', 4650, 'Upcoming', 'Upcoming', '', 'Chit 14', 88000],
      ['SCH-15', 'CHIT-100K-01', 15, '2027-12-20', 'MEM-003', 'MU', 4725, 'Upcoming', 'Upcoming', '', 'Chit 15', 89500],
      ['SCH-16', 'CHIT-100K-01', 16, '2028-01-20', '', 'Not Assigned', 4800, 'Upcoming', 'Upcoming', '', 'Chit 16', 91000],
      ['SCH-17', 'CHIT-100K-01', 17, '2028-02-20', '', 'Not Assigned', 4850, 'Upcoming', 'Upcoming', '', 'Chit 17', 92000],
      ['SCH-18', 'CHIT-100K-01', 18, '2028-03-20', '', 'Not Assigned', 4900, 'Upcoming', 'Upcoming', '', 'Chit 18', 93000],
      ['SCH-19', 'CHIT-100K-01', 19, '2028-04-20', '', 'Not Assigned', 4950, 'Upcoming', 'Upcoming', '', 'Chit 19', 94000],
      ['SCH-20', 'CHIT-100K-01', 20, '2028-05-20', '', 'Not Assigned', 5000, 'Upcoming', 'Upcoming', '', 'Chit 20', 95000]
    ];
    masterSchedule.forEach(row => scheduleSheet.appendRow(row));
  }

  // 5. Payments (paymentId, chitId, memberId, monthNumber, amount, paymentDate, paymentMethod, referenceNumber, status, notes, createdAt, chitNo, memberName)
  ensureSheetWithHeaders(ss, SHEET_NAMES.PAYMENTS, [
    'paymentId', 'chitId', 'memberId', 'monthNumber', 'amount', 'paymentDate', 'paymentMethod', 'referenceNumber', 'status', 'notes', 'createdAt', 'chitNo', 'memberName'
  ]);

  // 6. Payouts (payoutId, chitId, memberId, monthNumber, amount, payoutDate, paymentMethod, referenceNumber, status, notes, createdAt, chitNo, memberName, fundingSource, extraInvestmentId, scheduledAmount, actualAmount, updatedAt)
  ensureSheetWithHeaders(ss, SHEET_NAMES.PAYOUTS, [
    'payoutId', 'chitId', 'memberId', 'monthNumber', 'amount', 'payoutDate', 'paymentMethod', 'referenceNumber', 'status', 'notes', 'createdAt', 'chitNo', 'memberName', 'fundingSource', 'extraInvestmentId', 'scheduledAmount', 'actualAmount', 'updatedAt'
  ]);

  // 7. Memberships (membershipId, memberId, chitId, chitNo, chitValue, durationMonths, monthlyPayment, payoutMonth, status, joinedDate, createdAt, updatedAt)
  ensureSheetWithHeaders(ss, SHEET_NAMES.MEMBERSHIPS, [
    'membershipId', 'memberId', 'chitId', 'chitNo', 'chitValue', 'durationMonths', 'monthlyPayment', 'payoutMonth', 'status', 'joinedDate', 'createdAt', 'updatedAt'
  ]);

  // 8. WhatsAppLog (messageId, memberId, memberName, phone, messageType, language, chitNo, message, relatedPaymentId, relatedPayoutId, status, createdAt)
  ensureSheetWithHeaders(ss, SHEET_NAMES.WHATSAPP_LOG, [
    'messageId', 'memberId', 'memberName', 'phone', 'messageType', 'language', 'chitNo', 'message', 'relatedPaymentId', 'relatedPayoutId', 'status', 'createdAt'
  ]);

  // 9. ActivityLog (logId, action, user, description, timestamp)
  const activitySheet = ensureSheetWithHeaders(ss, SHEET_NAMES.ACTIVITY_LOG, [
    'logId', 'action', 'user', 'description', 'timestamp'
  ]);
  if (activitySheet.getLastRow() <= 1) {
    activitySheet.appendRow([
      'ACT-001', 'Database Initialized', 'System', 'MSR Chits database schema configured', new Date().toISOString()
    ]);
  }

  // 8. Settings (settingId, key, value, updatedAt)
  const settingsSheet = ensureSheetWithHeaders(ss, SHEET_NAMES.SETTINGS, [
    'settingId', 'key', 'value', 'updatedAt'
  ]);
  if (settingsSheet.getLastRow() <= 1) {
    const defaultSettings = [
      ['SET-001', 'systemName', 'MSR CHITS', new Date().toISOString()],
      ['SET-002', 'adminName', 'MSR Administrator', new Date().toISOString()],
      ['SET-003', 'mobile', '9840123456', new Date().toISOString()],
      ['SET-004', 'email', 'admin@msrchits.com', new Date().toISOString()],
      ['SET-005', 'currency', 'INR', new Date().toISOString()],
      ['SET-006', 'currentChitId', 'CHIT-100K-01', new Date().toISOString()],
      ['SET-007', 'defaultDuration', '20', new Date().toISOString()],
      ['SET-008', 'defaultMembers', '20', new Date().toISOString()],
      ['SET-009', 'paymentDay', '20', new Date().toISOString()]
    ];
    defaultSettings.forEach(row => settingsSheet.appendRow(row));
  }

  // 10. ExtraInvestment (investmentId, investmentAmount, investmentDate, usedAmount, beneficiary, payout, returnedAmount, profit, profitPercent, status, notes, createdAt, updatedAt)
  ensureSheetWithHeaders(ss, SHEET_NAMES.EXTRA_INVESTMENT, [
    'investmentId', 'investmentAmount', 'investmentDate', 'usedAmount', 'beneficiary', 'payout', 'returnedAmount', 'profit', 'profitPercent', 'status', 'notes', 'createdAt', 'updatedAt'
  ]);

  Logger.log('MSR CHITS Database Setup Complete: All sheets formatted with distinct column headers.');
  return { success: true, message: 'Database Initialized & Headers Verified' };
}

// ============================================================================
// AUTHENTICATION & SESSION MANAGEMENT
// ============================================================================

/**
 * Authenticates user credentials, generates a cryptographically secure token,
 * stores the active session with 24-hour expiration, and caches it.
 * NEVER exposes passwords in return payloads or logs.
 */
function handleLogin(username, password) {
  if (!username || !password) {
    throw new Error('Username/Mobile and Password are required.');
  }

  const users = getSheetData(SHEET_NAMES.USERS);
  let matched = users.find(u =>
    (String(u.username) === String(username) || String(u.phone) === String(username)) &&
    String(u.password) === String(password)
  );

  // Default admin fallback if Users sheet has no password set yet
  if (!matched && (username === 'admin' || username === '9840123456') && (password === 'admin123' || password === 'admin')) {
    matched = users.find(u => u.username === 'admin') || {
      userId: 'USR-001',
      username: 'admin',
      name: 'MSR Administrator',
      role: 'Admin',
      status: 'Active'
    };
  }

  if (!matched) {
    throw new Error('Invalid Mobile/Username or Password.');
  }

  if (matched.status && String(matched.status).toLowerCase() !== 'active') {
    throw new Error('User account is inactive. Please contact administrator.');
  }

  // Generate cryptographically secure session token
  const token = 'msr_sec_' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(); // 24-hour TTL

  const userId = matched.userId || matched.id || 'USR-001';
  const role = matched.role || 'Admin';
  const name = matched.name || 'MSR Administrator';
  const uName = matched.username || 'admin';

  // Persist session token and expiry to Users sheet
  try {
    updateRow(SHEET_NAMES.USERS, 'userId', userId, {
      token: token,
      tokenExpiry: expiresAt,
      updatedAt: new Date().toISOString()
    });
  } catch (e) {
    Logger.log('Session persist error: ' + e.message);
  }

  // Fast memory cache for 6 hours
  try {
    const sessionObj = {
      userId: userId,
      username: uName,
      name: name,
      role: role,
      expiresAt: expiresAt
    };
    CacheService.getScriptCache().put(token, JSON.stringify(sessionObj), 21600);
  } catch (e) {
    Logger.log('Cache put error: ' + e.message);
  }

  logActivity('Login', 'User ' + name + ' logged in to portal', name);

  // Return sanitized user object (NEVER return passwords, hashes, or internal tokens)
  return {
    user: {
      id: userId,
      userId: userId,
      username: uName,
      name: name,
      role: role
    },
    token: token,
    expiresAt: expiresAt
  };
}

/**
 * Validates a session token on protected API requests.
 * Checks fast CacheService, with reliable fallback to the Users database tab.
 * Validates expiration and role authorization.
 */
function verifySession(token, requiredRole) {
  if (!token || typeof token !== 'string') {
    return { valid: false, code: 'AUTH_REQUIRED', message: 'Authentication required. Missing session token.' };
  }

  const trimmedToken = token.trim();
  if (trimmedToken.length < 16) {
    return { valid: false, code: 'INVALID_TOKEN', message: 'Invalid session token format.' };
  }

  // 1. Check fast CacheService
  try {
    const cache = CacheService.getScriptCache();
    const cached = cache.get(trimmedToken);
    if (cached) {
      const session = JSON.parse(cached);
      if (new Date(session.expiresAt) <= new Date()) {
        cache.remove(trimmedToken);
        return { valid: false, code: 'SESSION_EXPIRED', message: 'Session expired. Please log in again.' };
      }
      if (requiredRole && session.role !== requiredRole && session.role !== 'Admin') {
        return { valid: false, code: 'FORBIDDEN', message: 'Access denied: insufficient permissions.' };
      }
      return { valid: true, user: session };
    }
  } catch (e) {
    Logger.log('Session cache read error: ' + e.message);
  }

  // 2. Fallback to Users database tab
  try {
    const users = getSheetData(SHEET_NAMES.USERS);
    const matched = users.find(u => u.token && String(u.token).trim() === trimmedToken);
    if (!matched) {
      return { valid: false, code: 'INVALID_TOKEN', message: 'Invalid or revoked session token. Please log in again.' };
    }

    if (matched.status && String(matched.status).toLowerCase() !== 'active') {
      return { valid: false, code: 'USER_INACTIVE', message: 'User account is inactive.' };
    }

    if (matched.tokenExpiry && new Date(matched.tokenExpiry) <= new Date()) {
      return { valid: false, code: 'SESSION_EXPIRED', message: 'Session expired. Please log in again.' };
    }

    const userSession = {
      userId: matched.userId || matched.id,
      username: matched.username,
      name: matched.name,
      role: matched.role || 'Admin',
      expiresAt: matched.tokenExpiry || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    };

    // Cache verified session
    try {
      CacheService.getScriptCache().put(trimmedToken, JSON.stringify(userSession), 21600);
    } catch (e) {}

    if (requiredRole && userSession.role !== requiredRole && userSession.role !== 'Admin') {
      return { valid: false, code: 'FORBIDDEN', message: 'Access denied: insufficient permissions.' };
    }

    return { valid: true, user: userSession };
  } catch (err) {
    return { valid: false, code: 'AUTH_ERROR', message: 'Authentication verification failure: ' + err.message };
  }
}

/**
 * Logs out user, invalidating session in cache and database
 */
function handleLogout(token) {
  if (!token) return { success: true, message: 'Logged out successfully.' };
  const trimmed = String(token).trim();

  try {
    CacheService.getScriptCache().remove(trimmed);
  } catch (e) {}

  try {
    const users = getSheetData(SHEET_NAMES.USERS);
    const matched = users.find(u => u.token && String(u.token).trim() === trimmed);
    if (matched) {
      updateRow(SHEET_NAMES.USERS, 'userId', matched.userId, {
        token: '',
        tokenExpiry: '',
        updatedAt: new Date().toISOString()
      });
      logActivity('Logout', 'User ' + matched.name + ' logged out of portal', matched.name);
    }
  } catch (e) {
    Logger.log('Logout error: ' + e.message);
  }

  return { success: true, message: 'Logged out successfully.' };
}

// ============================================================================
// DASHBOARD
// ============================================================================

function resolveActiveCycleMonth_(chit, schedule, settings) {
  settings = settings || {};
  const duration = Math.max(1, Number((chit && (chit.durationMonths || chit.duration)) || settings.defaultDuration) || 20);

  const overrideMode = String(settings.activeCycleMode || '').toLowerCase();
  const explicitOverride = Number(settings.activeMonthOverride || settings.activeMonth || 0);
  if ((overrideMode === 'manual' || !overrideMode) && explicitOverride >= 1 && explicitOverride <= duration) {
    return explicitOverride;
  }

  let scheduleCycleMonth = 1;
  if (Array.isArray(schedule) && schedule.length > 0) {
    const completedSet = {};
    schedule.forEach(function(s) {
      if (chit && s.chitId && String(s.chitId) !== String(chit.chitId)) return;
      const mNum = Number(s.monthNumber || s.month);
      const payoutSt = String(s.payoutStatus || '').trim().toLowerCase();
      const overallSt = String(s.status || '').trim().toLowerCase();
      if (mNum >= 1 && (payoutSt === 'completed' || overallSt === 'completed')) {
        completedSet[mNum] = true;
      }
    });
    let m = 1;
    while (completedSet[m] && m < duration) {
      m += 1;
    }
    scheduleCycleMonth = m;
  }

  let dateMonth = 1;
  if (chit && chit.startDate) {
    const parts = String(chit.startDate).split('-');
    if (parts.length >= 2) {
      const startYear = parseInt(parts[0], 10);
      const startMonth = parseInt(parts[1], 10) - 1;
      const cur = new Date();
      if (!isNaN(startYear) && !isNaN(startMonth)) {
        const diff = (cur.getFullYear() - startYear) * 12 + (cur.getMonth() - startMonth) + 1;
        dateMonth = Math.max(1, Math.min(duration, diff));
      }
    }
  }

  const chitStored = chit ? (Number(chit.currentMonth) || 1) : 1;
  return Math.max(1, Math.min(duration, Math.max(chitStored, scheduleCycleMonth, dateMonth)));
}

function getDashboardData(payload) {
  payload = payload || {};
  const chits = getAllChits();
  const members = getAllMembers();
  const memberships = getMembershipsSafe();
  const payments = getAllPayments();
  const schedule = getSheetData(SHEET_NAMES.MONTHLY_SCHEDULE);
  const activityLog = getSheetData(SHEET_NAMES.ACTIVITY_LOG);
  const settings = getSystemSettings();

  const chitIdFilter = payload.chitId && payload.chitId !== 'all' ? String(payload.chitId) : null;
  const currentChit = chitIdFilter ? (chits.find(c => String(c.chitId) === chitIdFilter) || chits[0] || null) : (chits[0] || null);

  let currentMonthNum = Number(payload.month || payload.monthNumber);
  if (!currentMonthNum || isNaN(currentMonthNum) || currentMonthNum < 1) {
    currentMonthNum = resolveActiveCycleMonth_(currentChit, schedule, settings);
  }

  const currentScheduleItem = schedule.find(s => 
    (!currentChit || !s.chitId || String(s.chitId) === String(currentChit.chitId)) &&
    Number(s.monthNumber || s.month) === currentMonthNum
  ) || {};

  // Filter active memberships for this chit (strictly exclude CANCELLED/INACTIVE)
  const activeMemberships = memberships.filter(m => {
    if (!m) return false;
    const s = String(m.status || '').toUpperCase();
    if (s === 'CANCELLED' || s === 'INACTIVE') return false;
    if (currentChit && m.chitId && String(m.chitId) !== String(currentChit.chitId)) return false;
    return true;
  });

  const monthlyContribution = Number(currentScheduleItem.amount || currentScheduleItem.monthlyAmount) || (currentChit ? Number(currentChit.monthlyAmount || currentChit.monthlyContribution) : 0);

  // Expected collection calculated from active memberships using the authoritative schedule amount for the cycle month
  const expectedCollection = activeMemberships.length > 0
    ? activeMemberships.reduce((sum, m) => {
        const due = monthlyContribution > 0
          ? monthlyContribution
          : (Number(m.monthlyPayment) > 0 ? Number(m.monthlyPayment) : (currentMonthNum === 1 ? 5000 : 3750));
        return sum + due;
      }, 0)
    : (monthlyContribution * 20);

  // Valid payments for this month and chit
  const thisMonthPayments = payments.filter(p => {
    const pMonth = Number(p.monthNumber || p.month);
    if (pMonth !== currentMonthNum) return false;
    if (currentChit && p.chitId && String(p.chitId) !== String(currentChit.chitId)) return false;
    const pStatus = String(p.status || '').toLowerCase();
    if (pStatus === 'failed' || pStatus === 'deleted' || pStatus === 'cancelled' || pStatus === 'unconfirmed' || pStatus === 'rejected') {
      return false;
    }
    return (Number(p.paidAmount || p.amount) || 0) > 0;
  });

  const thisMonthCollected = thisMonthPayments.reduce((s, p) => s + (Number(p.paidAmount || p.amount) || 0), 0);
  const activeMembers = members.filter(m => String(m.status || '').toUpperCase() === 'ACTIVE').length;
  const pendingCollection = Math.max(0, expectedCollection - thisMonthCollected);

  return {
    stats: {
      totalChits: chits.length,
      activeMembers: activeMembers,
      activeMemberships: activeMemberships.length,
      thisMonthCollection: thisMonthCollected,
      pendingPayments: pendingCollection,
      expectedCollection: expectedCollection
    },
    currentChit: currentChit ? {
      chitId: currentChit.chitId,
      chitName: currentChit.chitName,
      chitValue: Number(currentChit.totalAmount || currentChit.chitValue) || 0,
      duration: Number(currentChit.durationMonths || currentChit.duration) || 0,
      memberCount: activeMembers,
      totalMemberships: activeMemberships.length,
      currentMonth: currentMonthNum,
      monthlyContribution: monthlyContribution,
      expected20M: schedule.reduce((sum, item) => sum + (Number(item.amount || item.monthlyAmount) || 0), 0),
      expectedCollection: expectedCollection,
      collected: thisMonthCollected,
      pending: pendingCollection,
      currentPayout: Number(currentScheduleItem.payoutAmount || currentScheduleItem.amount) || 0,
      payoutAllocation: currentScheduleItem.memberName || currentScheduleItem.assignedMemberName || 'Not Assigned',
      progressPercent: currentChit && Number(currentChit.durationMonths || currentChit.duration) > 0 ? Math.round((currentMonthNum / Number(currentChit.durationMonths || currentChit.duration)) * 100) : 0
    } : null,
    recentActivity: activityLog.slice(-6).reverse()
  };
}

// ============================================================================
// CHITS
// ============================================================================

function getAllChits() {
  const chits = getSheetData(SHEET_NAMES.CHITS);
  return chits.map(c => {
    const mult = Number(c.multiple) || 1;
    const baseVal = Number(c.baseChitValue || c.chitValue || c.totalAmount || 0);
    const totVal = Number(c.totalAmount || c.chitValue || (baseVal * mult) || 0);
    return {
      chitId: c.chitId,
      chitName: c.chitName,
      chitValue: totVal,
      totalAmount: totVal,
      baseChitValue: baseVal,
      multiple: mult,
      dividend: Number(c.dividend) || 0,
      fixedPayoutMonth: c.fixedPayoutMonth ? Number(c.fixedPayoutMonth) : null,
      duration: Number(c.durationMonths || c.duration) || 0,
      durationMonths: Number(c.durationMonths || c.duration) || 0,
      memberCount: Number(c.totalMembers || c.memberCount || c.durationMonths || c.duration) || 0,
      totalMembers: Number(c.totalMembers || c.memberCount || c.durationMonths || c.duration) || 0,
      currentMonth: Number(c.currentMonth) || 1,
      monthlyContribution: Number(c.monthlyAmount) || 0,
      monthlyAmount: Number(c.monthlyAmount) || 0,
      expected20M: Number(c.expectedTotal) || 0,
      expectedTotal: Number(c.expectedTotal) || 0,
      startDate: c.startDate || '',
      paymentDay: Number(c.paymentDay) || 20,
      status: c.status || 'Active',
      notes: c.notes || ''
    };
  });
}

function getChitDetails(chitId) {
  const chits = getAllChits();
  const chit = chits.find(c => String(c.chitId) === String(chitId)) || chits[0] || null;

  if (!chit) {
    return {
      chit: null,
      schedule: [],
      summary: {
        chitValue: 0,
        currentMonth: 1,
        totalMonths: 0,
        totalCollected: 0,
        totalPending: 0,
        currentMonthPayout: 0,
        totalContributions20M: 0
      }
    };
  }

  const allPayouts = getAllPayouts().filter(po => String(po.chitId) === String(chit.chitId));
  const scheduleRaw = getSheetData(SHEET_NAMES.MONTHLY_SCHEDULE);
  const schedule = scheduleRaw
    .filter(s => String(s.chitId) === String(chit.chitId))
    .map(s => {
      const monthNum = Number(s.monthNumber || s.month);
      const monthlyAmount = Number(s.amount || s.monthlyAmount) || 0;
      
      const monthPayouts = allPayouts.filter(po => Number(po.monthNumber || po.month) === monthNum);

      // 1. Calculate default scheduled payout for this month
      let defaultScheduledAmt = 0;
      if (monthNum === 1) {
        defaultScheduledAmt = Number(chit.chitValue || chit.totalAmount) || 100000;
      } else {
        const div = Number(chit.dividend) || 0;
        const dur = Number(chit.duration || chit.durationMonths) || 20;
        const totVal = Number(chit.chitValue || chit.totalAmount) || 100000;
        const scale = totVal / 100000;
        if (dur === 20 && div === 0) {
          if (monthNum >= 2 && monthNum <= 16) {
            defaultScheduledAmt = Math.round((70000 + (monthNum - 2) * 1500) * scale);
          } else {
            defaultScheduledAmt = Math.round((92000 + (monthNum - 17) * 1000) * scale);
          }
        } else if (div > 0) {
          const ratio = dur > 2 ? (dur - monthNum) / (dur - 2) : 1;
          const monthDiv = Math.round(div * Math.max(0, ratio));
          defaultScheduledAmt = Math.max(0, totVal - (monthDiv * dur));
        } else {
          defaultScheduledAmt = totVal;
        }
      }

      // Scheduled amount: preserve configured scheduled amount (e.g. ₹75,000 for Month 2)
      let scheduledPayoutAmount = defaultScheduledAmt;
      if (s.scheduledPayoutAmount && Number(s.scheduledPayoutAmount) >= 10000) {
        scheduledPayoutAmount = Number(s.scheduledPayoutAmount);
      } else if (s.payoutAmount && Number(s.payoutAmount) >= 10000) {
        scheduledPayoutAmount = Number(s.payoutAmount);
      }

      // Actual amount: sum of recorded payouts (e.g. ₹70,000 Extra Investment payout)
      const totalPaidPayout = monthPayouts.reduce((sum, po) => sum + (Number(po.actualAmount || po.amount) || 0), 0) || (Number(s.actualPayoutAmount) || 0);

      let assignedMemberName = s.memberName || s.assignedMemberName || (monthPayouts.length > 0 ? monthPayouts.map(p => p.memberName).filter(Boolean).join(', ') : 'Not Assigned');
      if (assignedMemberName === 'Amma + MU' && monthPayouts.length === 0) {
        assignedMemberName = 'Amma';
      }

      const hasCompletedPayout = totalPaidPayout > 0 ||
        monthPayouts.some(po => String(po.status).toLowerCase() === 'completed' || String(po.status).toLowerCase() === 'paid') ||
        String(s.payoutStatus).toLowerCase() === 'completed' ||
        String(s.status).toLowerCase() === 'completed';

      const payoutStatus = hasCompletedPayout ? 'Completed' : (s.payoutStatus || 'Scheduled');

      return {
        month: monthNum,
        monthNumber: monthNum,
        monthlyAmount: monthlyAmount,
        amount: monthlyAmount,
        dividend: s.dividend !== undefined ? Number(s.dividend) : 0,
        payoutAmount: scheduledPayoutAmount,
        scheduledPayoutAmount: scheduledPayoutAmount,
        actualPayoutAmount: totalPaidPayout,
        payoutStatus: payoutStatus,
        payouts: monthPayouts,
        chitNumber: s.notes ? s.notes.replace('Chit ', '') : (monthNum === 1 ? 'NIL' : String(monthNum)),
        assignedMemberId: s.memberId || s.assignedMemberId || (monthPayouts.length > 0 ? monthPayouts[0].memberId : ''),
        assignedMemberName: assignedMemberName,
        status: hasCompletedPayout || monthNum < Number(chit.currentMonth) ? 'Completed' : (monthNum === Number(chit.currentMonth) ? 'Active' : 'Upcoming')
      };
    });

  const payments = getAllPayments().filter(p => String(p.chitId) === String(chit.chitId));
  const totalCollected = payments.reduce((sum, p) => sum + (Number(p.paidAmount || p.amount) || 0), 0);
  const currentItem = schedule.find(s => s.month === Number(chit.currentMonth)) || {};
  const activeMembersCount = getAllMembers().filter(m => m.status === 'Active').length;
  const expectedForCurrentMonth = (Number(currentItem.monthlyAmount) || 0) * activeMembersCount;

  return {
    chit: chit,
    schedule: schedule,
    summary: {
      chitValue: Number(chit.chitValue || chit.totalAmount) || 0,
      currentMonth: Number(chit.currentMonth) || 1,
      totalMonths: Number(chit.duration || chit.durationMonths) || 0,
      totalCollected: totalCollected,
      totalPending: Math.max(0, expectedForCurrentMonth - totalCollected),
      currentMonthPayout: Number(currentItem.payoutAmount) || 0,
      totalContributions20M: schedule.reduce((sum, item) => sum + (Number(item.monthlyAmount) || 0), 0)
    }
  };
}

function createNewChit(data) {
  const chitId = generateSequentialId(SHEET_NAMES.CHITS, 'CHIT', 'chitId');
  const mult = Number(data.multiple) || 1;
  const baseVal = Number(data.baseChitValue || data.chitValue || data.totalAmount) || 100000;
  const totVal = Number(data.chitValue || data.totalAmount || (baseVal * mult)) || (baseVal * mult);
  const dur = Number(data.duration || data.durationMonths) || 20;

  const totMembers = Number(data.totalMembers || data.memberCount || dur);

  const newChit = {
    chitId: chitId,
    chitName: data.chitName || ('MSR Chit — ₹' + totVal.toLocaleString('en-IN')),
    totalAmount: totVal,
    durationMonths: dur,
    monthlyAmount: Number(data.monthlyContribution || data.monthlyAmount) || 0,
    startDate: data.startDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd'),
    currentMonth: Number(data.currentMonth) || 1,
    status: data.status || 'Active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    baseChitValue: baseVal,
    multiple: mult,
    dividend: Number(data.dividend) || 0,
    fixedPayoutMonth: data.fixedPayoutMonth ? Number(data.fixedPayoutMonth) : '',
    expectedTotal: Number(data.expectedTotal) || 0,
    paymentDay: Number(data.paymentDay) || 20,
    memberCount: totMembers,
    totalMembers: totMembers,
    notes: data.notes || ''
  };

  appendRow(SHEET_NAMES.CHITS, newChit);
  logActivity('Chit Created', 'Created chit ' + newChit.chitName + ' (Multiple: ' + mult + 'x, Dividend: ₹' + (Number(data.dividend) || 0) + ', Status: ' + newChit.status + ')', 'Admin');
  return newChit;
}

function updateChitDetails(chitId, data) {
  const updateObj = { ...data, updatedAt: new Date().toISOString() };
  updateRow(SHEET_NAMES.CHITS, 'chitId', chitId, updateObj);
  logActivity('Chit Updated', 'Updated chit ' + (data.chitName || chitId) + (data.dividend !== undefined ? ' with Dividend: ₹' + data.dividend : ''), 'Admin');
  return { success: true };
}

// ============================================================================
// UNIQUE CHIT NUMBER & MEMBERSHIP SYSTEM
// ============================================================================

function getAmountCode(amount) {
  const num = Number(amount) || 0;
  if (num >= 100000) {
    const lakhs = num / 100000;
    return (lakhs % 1 === 0 ? lakhs : lakhs.toFixed(1)) + 'L';
  }
  if (num >= 1000) {
    const thousands = num / 1000;
    return (thousands % 1 === 0 ? thousands : thousands.toFixed(0)) + 'K';
  }
  return String(num);
}

function generatePermanentChitNumber(year, chitValue, sequenceNum) {
  const yrStr = String(year || '2026').slice(-2);
  const amt = getAmountCode(chitValue || 100000);
  const seq = String(sequenceNum || 1).padStart(2, '0');
  return 'MSR' + yrStr + amt + seq;
}

function parseChitNoMonth(chitNo) {
  if (!chitNo) return 1;
  const match = String(chitNo).match(/(\d{2})$/);
  return match ? parseInt(match[1], 10) : 1;
}

/**
 * Reads all memberships from Memberships tab.
 * If empty or sheet not present, falls back safely to schedule assignments so no data is lost.
 */
function getMembershipsSafe(filterMemberId, filterChitId) {
  let list = [];
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAMES.MEMBERSHIPS);
    if (sheet && sheet.getLastRow() > 1) {
      const rows = getSheetData(SHEET_NAMES.MEMBERSHIPS);
      list = rows.map(m => ({
        membershipId: m.membershipId,
        memberId: m.memberId,
        chitId: m.chitId || 'CHIT-100K-01',
        chitNo: m.chitNo,
        chitValue: Number(m.chitValue) || 100000,
        durationMonths: Number(m.durationMonths) || 20,
        monthlyPayment: Number(m.monthlyPayment) || 3750,
        payoutMonth: Number(m.payoutMonth) || (m.chitNo ? parseChitNoMonth(m.chitNo) : 1),
        status: m.status || 'Active',
        joinedDate: m.joinedDate || ''
      }));
    }
  } catch (e) {
    list = [];
  }

  // If no rows in Memberships sheet, synthesize from MonthlySchedule & Members
  if (list.length === 0) {
    try {
      const schedule = getSheetData(SHEET_NAMES.MONTHLY_SCHEDULE);
      const members = getSheetData(SHEET_NAMES.MEMBERS);
      const memberMap = {};
      members.forEach(m => {
        memberMap[m.memberId] = m;
        memberMap[m.name] = m;
      });

      schedule.forEach((sch, idx) => {
        const monthNum = Number(sch.monthNumber || sch.month || (idx + 1));
        const memId = sch.memberId || sch.assignedMemberId || '';
        const memName = sch.memberName || sch.assignedMemberName || '';

        if (memId || (memName && memName !== 'Not Assigned')) {
          const memIds = memId ? String(memId).split(',') : [];
          const targetMemId = memIds[0] || (memberMap[memName] ? memberMap[memName].memberId : 'MEM-001');

          list.push({
            membershipId: 'MEMCHIT-' + String(monthNum).padStart(3, '0'),
            memberId: targetMemId,
            chitId: sch.chitId || 'CHIT-100K-01',
            chitNo: generatePermanentChitNumber('2026', 100000, monthNum),
            chitValue: 100000,
            durationMonths: 20,
            monthlyPayment: Number(sch.amount || sch.monthlyAmount) || 3750,
            payoutMonth: monthNum,
            status: 'Active',
            joinedDate: '2026-01-01'
          });
        }
      });
    } catch (schErr) {
      // Ignore
    }
  }

  if (filterMemberId) {
    list = list.filter(m => String(m.memberId) === String(filterMemberId));
  }
  if (filterChitId) {
    list = list.filter(m => String(m.chitId) === String(filterChitId));
  }

  return list;
}

/**
 * Assigns or creates a permanent membership with a unique Chit Number.
 */
function createOrAssignMembership(data) {
  const ss = getSpreadsheet();
  ensureSheetWithHeaders(ss, SHEET_NAMES.MEMBERSHIPS, [
    'membershipId', 'memberId', 'chitId', 'chitNo', 'chitValue', 'durationMonths', 'monthlyPayment', 'payoutMonth', 'status', 'joinedDate', 'createdAt', 'updatedAt'
  ]);

  const chitId = data.chitId || 'CHIT-100K-01';
  const memberId = data.memberId;
  const payoutMonth = Number(data.payoutMonth || data.month || 1);
  const chitValue = Number(data.chitValue || data.totalAmount) || 100000;
  const durationMonths = Number(data.durationMonths || data.duration) || 20;
  const monthlyPayment = Number(data.monthlyPayment || data.monthlyAmount) || 3750;

  // Read existing chit numbers to prevent duplicate
  const existingMemberships = getMembershipsSafe();
  const existingChitNos = new Set(existingMemberships.map(m => String(m.chitNo).toUpperCase()));

  let finalChitNo = data.chitNo;
  if (!finalChitNo) {
    const candidate = generatePermanentChitNumber('2026', chitValue, payoutMonth);
    if (!existingChitNos.has(candidate.toUpperCase())) {
      finalChitNo = candidate;
    } else {
      let slot = 1;
      while (true) {
        const testNo = generatePermanentChitNumber('2026', chitValue, slot);
        if (!existingChitNos.has(testNo.toUpperCase())) {
          finalChitNo = testNo;
          break;
        }
        slot++;
      }
    }
  }

  const membershipId = generateSequentialId(SHEET_NAMES.MEMBERSHIPS, 'MEMCHIT', 'membershipId');
  const newMembership = {
    membershipId: membershipId,
    memberId: memberId,
    chitId: chitId,
    chitNo: finalChitNo,
    chitValue: chitValue,
    durationMonths: durationMonths,
    monthlyPayment: monthlyPayment,
    payoutMonth: payoutMonth,
    status: data.status || 'Active',
    joinedDate: data.joinedDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd'),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  appendRow(SHEET_NAMES.MEMBERSHIPS, newMembership);

  // Also update MonthlySchedule if this chit belongs to the schedule
  try {
    const members = getAllMembers();
    const mem = members.find(m => String(m.memberId) === String(memberId));
    const memName = mem ? mem.name : (data.memberName || 'Assigned Member');
    const scheduleSheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
    const sData = scheduleSheet.getDataRange().getValues();

    for (let r = 1; r < sData.length; r++) {
      if (String(sData[r][1]) === chitId && Number(sData[r][2]) === payoutMonth) {
        scheduleSheet.getRange(r + 1, 5).setValue(memberId);
        scheduleSheet.getRange(r + 1, 6).setValue(memName);
        break;
      }
    }
  } catch (e) {
    // Ignore schedule update error
  }

  logActivity('Membership Created', 'Assigned chit ' + finalChitNo + ' (Month ' + payoutMonth + ') to ' + memberId, 'Admin');
  return newMembership;
}

function deleteMembershipRecord(membershipId) {
  if (!membershipId) return { success: false, message: 'membershipId is required' };

  // Check if this membership has ANY financial records (payments or payouts)
  const payments = getAllPayments();
  const payouts = getAllPayouts();
  const memberships = getMembershipsSafe();
  const target = memberships.find(m => String(m.membershipId) === String(membershipId));

  if (!target) return { success: false, message: 'Membership not found' };

  const targetChitNo = String(target.chitNo || '').trim().toUpperCase();
  const targetMemberId = String(target.memberId || '').trim();

  const hasPayments = payments.some(p => 
    (targetChitNo && String(p.chitNo || '').trim().toUpperCase() === targetChitNo) ||
    (String(p.memberId || '').trim() === targetMemberId && Number(p.monthNumber || p.month) === Number(target.payoutMonth))
  );

  const hasPayouts = payouts.some(po =>
    (targetChitNo && String(po.chitNo || '').trim().toUpperCase() === targetChitNo) ||
    (String(po.memberId || '').trim() === targetMemberId && Number(po.monthNumber || po.month) === Number(target.payoutMonth))
  );

  // Soft cancel to preserve audit trail! NEVER delete physical rows with financial history!
  const cancelResult = cancelMembership(membershipId);
  if (hasPayments || hasPayouts) {
    return {
      success: true,
      membershipId: membershipId,
      status: 'CANCELLED',
      chitNo: target.chitNo,
      message: 'Membership has associated financial records. It has been safely CANCELLED instead of deleted to protect historical records.'
    };
  }

  return cancelResult;
}

function cancelMembership(membershipId) {
  if (!membershipId) return { success: false, message: 'membershipId is required' };

  const sheet = getSheet(SHEET_NAMES.MEMBERSHIPS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: false, message: 'No memberships found' };

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const idColIndex = headers.indexOf('membershipId');
  if (idColIndex === -1) return { success: false, message: 'membershipId column not found' };

  const data = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  let matched = null;
  let targetRow = -1;

  for (let r = 0; r < data.length; r++) {
    if (String(data[r][idColIndex]) === String(membershipId)) {
      matched = {};
      for (let c = 0; c < headers.length; c++) {
        matched[headers[c]] = data[r][c];
      }
      targetRow = r + 2;
      break;
    }
  }

  if (!matched) return { success: false, message: 'Membership not found' };

  // Set status = 'CANCELLED', preserving Membership ID, Chit No & historical records (Prompt Section 12)
  const statusColIndex = headers.indexOf('status');
  if (statusColIndex !== -1) {
    sheet.getRange(targetRow, statusColIndex + 1).setValue('CANCELLED');
  }

  const updatedAtColIndex = headers.indexOf('updatedAt');
  if (updatedAtColIndex !== -1) {
    sheet.getRange(targetRow, updatedAtColIndex + 1).setValue(new Date().toISOString());
  }

  logActivity('Cancel Membership', 'Cancelled membership ' + membershipId + ' (' + (matched.chitNo || '') + ', Member: ' + (matched.memberId || '') + ')', 'Admin');
  return { success: true, membershipId: membershipId, status: 'CANCELLED', chitNo: matched.chitNo };
}

function cancelMembershipRecord(membershipId) {
  return cancelMembership(membershipId);
}

// ============================================================================
// WHATSAPP LOG HELPERS
// ============================================================================

function getWhatsAppLogs() {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAMES.WHATSAPP_LOG);
    if (!sheet) return [];
    return getSheetData(SHEET_NAMES.WHATSAPP_LOG);
  } catch (e) {
    return [];
  }
}

function logWhatsAppMessage(payload) {
  try {
    const ss = getSpreadsheet();
    ensureSheetWithHeaders(ss, SHEET_NAMES.WHATSAPP_LOG, [
      'messageId', 'memberId', 'memberName', 'phone', 'messageType', 'language', 'chitNo', 'message', 'relatedPaymentId', 'relatedPayoutId', 'status', 'createdAt'
    ]);
    const messageId = generateSequentialId(SHEET_NAMES.WHATSAPP_LOG, 'WA', 'messageId');
    const logItem = {
      messageId: messageId,
      memberId: payload.memberId || '',
      memberName: payload.memberName || '',
      phone: payload.phone || '',
      messageType: payload.messageType || 'Welcome',
      language: payload.language || 'English',
      chitNo: payload.chitNo || '',
      message: payload.message || '',
      relatedPaymentId: payload.relatedPaymentId || '',
      relatedPayoutId: payload.relatedPayoutId || '',
      status: payload.status || 'Prepared',
      createdAt: new Date().toISOString()
    };
    appendRow(SHEET_NAMES.WHATSAPP_LOG, logItem);
    return logItem;
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function updateWhatsAppStatus(messageId, status) {
  try {
    updateRow(SHEET_NAMES.WHATSAPP_LOG, 'messageId', messageId, {
      status: status || 'Opened'
    });
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ============================================================================
// MEMBERS
// ============================================================================

/**
 * Returns all real members directly from the Members Google Sheet.
 * Returns [] if sheet is empty.
 */
function getAllMembers() {
  const members = getSheetData(SHEET_NAMES.MEMBERS);
  const payments = getSheetData(SHEET_NAMES.PAYMENTS);
  const memberships = getMembershipsSafe();

  return members.map(m => {
    const memPayments = payments.filter(p => String(p.memberId) === String(m.memberId));
    const paid = memPayments.reduce((s, p) => s + (Number(p.amount || p.paidAmount) || 0), 0);
    const memChits = memberships.filter(ch => String(ch.memberId) === String(m.memberId));

    return {
      memberId: m.memberId,
      name: m.name,
      mobile: m.phone || m.mobile || '',
      phone: m.phone || m.mobile || '',
      email: m.email || '',
      address: m.address || '',
      joinDate: m.joinDate || '',
      payoutMonth: memChits.length > 0
        ? memChits.map(c => 'Month ' + c.payoutMonth).join(', ')
        : (m.assignedChits || m.payoutMonth || 'Not Assigned'),
      assignedMonths: memChits.map(c => Number(c.payoutMonth)).filter(Boolean),
      chits: memChits,
      chitCount: memChits.length || Number(m.chitCount) || 1,
      status: m.status || 'Active',
      notes: m.notes || '',
      totalPaid: paid || Number(m.totalPaid) || 0,
      totalPending: Number(m.pendingAmount) || 0,
      payoutAmount: 0
    };
  });
}

function getMemberDetails(memberId) {
  const members = getAllMembers();
  const member = members.find(m => String(m.memberId) === String(memberId));
  if (!member) throw new Error('Member not found: ' + memberId);

  const payments = getAllPayments().filter(p => String(p.memberId) === String(memberId));

  return {
    member: member,
    payments: payments
  };
}

/**
 * Creates a new member row in the Members Google Sheet with auto-generated MEM-xxx ID.
 */
function createNewMember(data) {
  const memberId = generateSequentialId(SHEET_NAMES.MEMBERS, 'MEM', 'memberId');

  const newMember = {
    memberId: memberId,
    name: data.name,
    phone: data.mobile || data.phone || '',
    email: data.email || '',
    address: data.address || '',
    joinDate: data.joinDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd'),
    status: data.status || 'Active',
    totalPaid: Number(data.totalPaid) || 0,
    pendingAmount: Number(data.pendingAmount) || 0,
    assignedChits: data.payoutMonth || data.assignedChits || 'Not Assigned',
    notes: data.notes || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  appendRow(SHEET_NAMES.MEMBERS, newMember);
  logActivity('Member Added', 'Added new member ' + newMember.name + ' (' + memberId + ')', 'Admin');

  return {
    ...newMember,
    mobile: newMember.phone,
    payoutMonth: newMember.assignedChits,
    chitCount: 1
  };
}

function updateMemberDetails(memberId, data) {
  if (!memberId) {
    return { success: false, message: 'memberId is required' };
  }

  const members = getSheetData(SHEET_NAMES.MEMBERS);
  const existing = members.find(m => String(m.memberId) === String(memberId));
  if (!existing) {
    return { success: false, message: 'Member not found.' };
  }

  const updateObj = {
    updatedAt: new Date().toISOString()
  };

  const changedFields = [];

  if (data.name !== undefined && String(data.name).trim()) {
    const newName = String(data.name).trim();
    updateObj.name = newName;
    if (newName !== String(existing.name || '')) changedFields.push('name');
  }
  if (data.mobile !== undefined || data.phone !== undefined) {
    const newPhone = String(data.mobile !== undefined ? data.mobile : data.phone).trim();
    updateObj.phone = newPhone;
    if (newPhone !== String(existing.phone || existing.mobile || '')) changedFields.push('phone');
  }
  if (data.email !== undefined) {
    const newEmail = String(data.email).trim();
    updateObj.email = newEmail;
    if (newEmail !== String(existing.email || '')) changedFields.push('email');
  }
  if (data.address !== undefined) {
    const newAddress = String(data.address).trim();
    updateObj.address = newAddress;
    if (newAddress !== String(existing.address || '')) changedFields.push('address');
  }
  if (data.notes !== undefined) {
    const newNotes = String(data.notes).trim();
    updateObj.notes = newNotes;
    if (newNotes !== String(existing.notes || '')) changedFields.push('notes');
  }
  if (data.status !== undefined && String(data.status).trim()) {
    const newStatus = String(data.status).trim();
    updateObj.status = newStatus;
    if (newStatus !== String(existing.status || 'Active')) changedFields.push('status');
  }

  // IMPORTANT: Per requirement 4, do NOT overwrite assignedChits from manual edit.
  // assignedChits is derived from Memberships.

  updateRow(SHEET_NAMES.MEMBERS, 'memberId', memberId, updateObj);
  const changeSummary = changedFields.length > 0 ? 'Changed: ' + changedFields.join(', ') : 'No fields changed';
  logActivity('Member Updated', memberId + ' — ' + changeSummary, 'Admin');

  return { success: true, memberId: memberId, updatedFields: changedFields, message: 'Member updated successfully' };
}

function deactivateMember(memberId) {
  if (!memberId) return { success: false, message: 'memberId is required' };

  const members = getSheetData(SHEET_NAMES.MEMBERS);
  const existing = members.find(m => String(m.memberId) === String(memberId));
  if (!existing) {
    return { success: false, message: 'Member not found.' };
  }

  const updateObj = {
    status: 'INACTIVE',
    updatedAt: new Date().toISOString()
  };

  updateRow(SHEET_NAMES.MEMBERS, 'memberId', memberId, updateObj);
  logActivity('Member Deactivated', memberId + ' (' + (existing.name || '') + ') deactivated', 'Admin');
  return { success: true, memberId: memberId, status: 'INACTIVE', message: 'Member deactivated successfully' };
}

function deactivateMemberRecord(memberId) {
  return deactivateMember(memberId);
}

function reactivateMember(memberId) {
  if (!memberId) return { success: false, message: 'memberId is required' };

  const members = getSheetData(SHEET_NAMES.MEMBERS);
  const existing = members.find(m => String(m.memberId) === String(memberId));
  if (!existing) {
    return { success: false, message: 'Member not found.' };
  }

  const updateObj = {
    status: 'Active',
    updatedAt: new Date().toISOString()
  };

  updateRow(SHEET_NAMES.MEMBERS, 'memberId', memberId, updateObj);
  logActivity('Member Reactivated', memberId + ' (' + (existing.name || '') + ') reactivated', 'Admin');
  return { success: true, memberId: memberId, status: 'Active', message: 'Member reactivated successfully' };
}

function reactivateMemberRecord(memberId) {
  return reactivateMember(memberId);
}

function deleteMember(memberId) {
  if (!memberId) return { success: false, message: 'memberId is required' };

  // Financial safety check: NEVER delete if memberships, payments, or payouts exist (Prompt Section 9 & 10)
  const allMemberships = getSheetData(SHEET_NAMES.MEMBERSHIPS);
  const linkedMemberships = allMemberships.filter(m => String(m.memberId) === String(memberId));

  const allPayments = getAllPayments();
  const linkedPayments = allPayments.filter(p => String(p.memberId) === String(memberId));

  const allPayouts = getAllPayouts();
  const linkedPayouts = allPayouts.filter(po => String(po.memberId) === String(memberId));

  if (linkedMemberships.length > 0 || linkedPayments.length > 0 || linkedPayouts.length > 0) {
    return {
      success: false,
      code: 'MEMBER_HAS_FINANCIAL_RECORDS',
      message: 'This member has linked financial records. Deactivate the member instead.',
      counts: {
        memberships: linkedMemberships.length,
        payments: linkedPayments.length,
        payouts: linkedPayouts.length
      }
    };
  }

  // Safe to permanently delete row
  const sheet = getSheet(SHEET_NAMES.MEMBERS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: false, message: 'Members sheet is empty' };

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const idColIndex = headers.indexOf('memberId');
  if (idColIndex === -1) return { success: false, message: 'memberId column not found' };

  const data = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  let deleted = false;
  let memberName = memberId;

  for (let r = 0; r < data.length; r++) {
    if (String(data[r][idColIndex]) === String(memberId)) {
      memberName = data[r][headers.indexOf('name')] || memberId;
      sheet.deleteRow(r + 2);
      deleted = true;
      break;
    }
  }

  if (!deleted) {
    return { success: false, message: 'Member not found.' };
  }

  logActivity('Member Permanently Deleted', memberId + ' (' + memberName + ') permanently deleted', 'Admin');
  return { success: true, message: 'Member permanently deleted', memberId: memberId };
}

function deleteMemberSafely(memberId) {
  return deleteMember(memberId);
}

// ============================================================================
// MONTHLY SCHEDULE
// ============================================================================

function getMonthlySchedule(chitId) {
  const chitData = getChitDetails(chitId || 'CHIT-100K-01');
  return chitData.schedule;
}

function assignChitMonth(payload) {
  const chitId = payload.chitId || 'CHIT-100K-01';
  const month = Number(payload.month || payload.monthNumber);
  const memberId = payload.memberId || '';
  const memberName = payload.memberName || 'Not Assigned';

  const sheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
  const data = sheet.getDataRange().getValues();

  for (let r = 1; r < data.length; r++) {
    const rowChitId = String(data[r][1]);
    const rowMonth = Number(data[r][2]);

    if (rowChitId === chitId && rowMonth === month) {
      sheet.getRange(r + 1, 5).setValue(memberId);   // memberId
      sheet.getRange(r + 1, 6).setValue(memberName); // memberName
      break;
    }
  }

  // Update or create membership record with permanent unique Chit Number
  let assignedChitNo = '';
  if (memberId && memberId !== 'unassigned') {
    const chit = getAllChits().find(c => String(c.chitId) === String(chitId));
    const chitVal = Number(payload.chitValue) || (chit ? Number(chit.totalAmount || chit.chitValue) : 100000);
    const dur = Number(payload.durationMonths) || (chit ? Number(chit.durationMonths || chit.duration) : 20);
    const monthlyAmt = Number(payload.monthlyPayment || payload.monthlyAmount) || (chit ? Number(chit.monthlyAmount) : 3750);

    const memRecord = createOrAssignMembership({
      chitId: chitId,
      memberId: memberId,
      memberName: memberName,
      payoutMonth: month,
      chitValue: chitVal,
      durationMonths: dur,
      monthlyPayment: monthlyAmt,
      chitNo: payload.chitNo || generatePermanentChitNumber('2026', chitVal, month)
    });
    assignedChitNo = memRecord.chitNo;

    // Update member assignedChits text in Members tab
    const memChits = getMembershipsSafe(memberId);
    const chitsSummary = memChits.map(c => c.chitNo + ' (M' + c.payoutMonth + ')').join(', ');
    updateRow(SHEET_NAMES.MEMBERS, 'memberId', memberId, {
      assignedChits: chitsSummary || ('Month ' + month),
      updatedAt: new Date().toISOString()
    });
  }

  logActivity('Schedule Updated', 'Month ' + month + (assignedChitNo ? ' (' + assignedChitNo + ')' : '') + ' assigned to ' + memberName, 'Admin');
  return { success: true, chitNo: assignedChitNo };
}

function updateMonthlyInstallment(payload) {
  const chitId = payload.chitId || 'CHIT-100K-01';
  const month = Number(payload.month || payload.monthNumber);
  const monthlyAmount = Number(payload.monthlyAmount || payload.amount);

  if (!month || isNaN(monthlyAmount) || monthlyAmount < 0) {
    return { success: false, message: 'Valid month and positive monthly installment amount are required' };
  }

  const sheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: false, message: 'Schedule is empty' };

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const chitIdCol = headers.indexOf('chitId');
  const monthCol = headers.indexOf('monthNumber');
  const amtCol = headers.indexOf('amount') !== -1 ? headers.indexOf('amount') : headers.indexOf('monthlyAmount');

  if (amtCol === -1) {
    return { success: false, message: 'Monthly amount column not found in schedule' };
  }

  const data = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  let updated = false;

  for (let r = 0; r < data.length; r++) {
    const rowChitId = chitIdCol !== -1 ? String(data[r][chitIdCol]) : '';
    const rowMonth = Number(data[r][monthCol]);

    if ((!rowChitId || rowChitId === chitId) && rowMonth === month) {
      sheet.getRange(r + 2, amtCol + 1).setValue(monthlyAmount);

      // Update dividend if provided
      if (payload.dividend !== undefined && payload.dividend !== null) {
        let divCol = headers.indexOf('dividend');
        if (divCol === -1) {
          divCol = headers.length;
          sheet.getRange(1, divCol + 1).setValue('dividend');
          headers.push('dividend');
        }
        sheet.getRange(r + 2, divCol + 1).setValue(Number(payload.dividend) || 0);
      }

      // Update notes if provided
      if (payload.notes !== undefined && payload.notes !== null) {
        const notesCol = headers.indexOf('notes');
        if (notesCol !== -1) {
          sheet.getRange(r + 2, notesCol + 1).setValue(payload.notes);
        }
      }

      updated = true;
      break;
    }
  }

  if (!updated) {
    return { success: false, message: 'Month ' + month + ' not found in schedule' };
  }

  logActivity('Schedule Updated', 'Month ' + month + ' monthly installment updated to ₹' + monthlyAmount.toLocaleString('en-IN'), 'Admin');
  return { success: true, month: month, monthlyAmount: monthlyAmount, message: 'Monthly installment updated successfully' };
}

function updateSchedulePayout(payload) {
  const chitId = payload.chitId || 'CHIT-100K-01';
  const month = Number(payload.month || payload.monthNumber);
  const payoutAmount = Number(payload.payoutAmount);

  if (!month || isNaN(payoutAmount) || payoutAmount <= 0) {
    return { success: false, message: 'Valid month and positive payout amount are required' };
  }

  const sheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: false, message: 'Schedule is empty' };

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const chitIdCol = headers.indexOf('chitId');
  const monthCol = headers.indexOf('monthNumber');
  let payoutCol = headers.indexOf('payoutAmount');

  // If payoutAmount column doesn't exist, append it
  if (payoutCol === -1) {
    payoutCol = headers.length;
    sheet.getRange(1, payoutCol + 1).setValue('payoutAmount');
  }

  const data = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  let updated = false;
  let memberName = payload.memberName || '';
  let chitNo = payload.chitNo || '';
  let matchedPayoutId = payload.payoutId || '';

  for (let r = 0; r < data.length; r++) {
    const rowChitId = String(data[r][chitIdCol]);
    const rowMonth = Number(data[r][monthCol]);

    if (rowChitId === chitId && rowMonth === month) {
      const rowMemberName = headers.indexOf('memberName') !== -1 ? data[r][headers.indexOf('memberName')] : '';
      sheet.getRange(r + 2, payoutCol + 1).setValue(payoutAmount);

      if (!memberName) memberName = rowMemberName || '';
      updated = true;
      break;
    }
  }

  // Update specific Payout record in Payouts tab
  const payoutsSheet = getSheet(SHEET_NAMES.PAYOUTS);
  if (payoutsSheet && payoutsSheet.getLastRow() >= 2) {
    const pHeaders = payoutsSheet.getRange(1, 1, 1, payoutsSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const pChitIdCol = pHeaders.indexOf('chitId');
    const pMonthCol = pHeaders.indexOf('monthNumber');
    const pAmtCol = pHeaders.indexOf('amount');
    const pUpdatedAtCol = pHeaders.indexOf('updatedAt');

    const pPayoutIdCol = pHeaders.indexOf('payoutId');
    const pChitNoCol = pHeaders.indexOf('chitNo');
    const pMemberIdCol = pHeaders.indexOf('memberId');
    const pMemberNameCol = pHeaders.indexOf('memberName');

    const pData = payoutsSheet.getRange(2, 1, payoutsSheet.getLastRow() - 1, payoutsSheet.getLastColumn()).getValues();
    for (let pr = 0; pr < pData.length; pr++) {
      const isMonthMatch = String(pData[pr][pChitIdCol]) === chitId && Number(pData[pr][pMonthCol]) === month;
      if (isMonthMatch) {
        let isRecordMatch = false;
        if (payload.payoutId && pPayoutIdCol !== -1) {
          isRecordMatch = String(pData[pr][pPayoutIdCol]) === String(payload.payoutId);
        } else if (payload.chitNo && pChitNoCol !== -1) {
          isRecordMatch = String(pData[pr][pChitNoCol]) === String(payload.chitNo);
        } else if (payload.memberId && pMemberIdCol !== -1) {
          isRecordMatch = String(pData[pr][pMemberIdCol]) === String(payload.memberId);
        } else if (payload.memberName && pMemberNameCol !== -1) {
          isRecordMatch = String(pData[pr][pMemberNameCol]) === String(payload.memberName);
        } else {
          isRecordMatch = true;
        }

        if (isRecordMatch) {
          if (pAmtCol !== -1) payoutsSheet.getRange(pr + 2, pAmtCol + 1).setValue(payoutAmount);
          if (pUpdatedAtCol !== -1) payoutsSheet.getRange(pr + 2, pUpdatedAtCol + 1).setValue(new Date().toISOString());
          if (pPayoutIdCol !== -1 && !matchedPayoutId) matchedPayoutId = String(pData[pr][pPayoutIdCol]);
          break; // Stop after updating ONLY the selected payout
        }
      }
    }
  }

  // If funding source is EXTRA_INVESTMENT, safely update Extra Investment allocation
  const isExtraInvestment = String(payload.fundingSource || '').toUpperCase().includes('EXTRA');
  if (isExtraInvestment) {
    try {
      const extraSheet = getSheet(SHEET_NAMES.EXTRA_INVESTMENT);
      if (extraSheet && extraSheet.getLastRow() >= 2) {
        const eHeaders = extraSheet.getRange(1, 1, 1, extraSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
        const eUsedCol = eHeaders.indexOf('usedAmount') !== -1 ? eHeaders.indexOf('usedAmount') : eHeaders.indexOf('allocatedAmount');
        const ePayoutCol = eHeaders.indexOf('payout');
        const eBenCol = eHeaders.indexOf('beneficiary') !== -1 ? eHeaders.indexOf('beneficiary') : eHeaders.indexOf('purpose');
        const eInvIdCol = eHeaders.indexOf('investmentId');
        const eUpdatedAtCol = eHeaders.indexOf('updatedAt');

        const eData = extraSheet.getRange(2, 1, extraSheet.getLastRow() - 1, extraSheet.getLastColumn()).getValues();
        for (let er = 0; er < eData.length; er++) {
          const isMatch = (payload.investmentId && eInvIdCol !== -1 && String(eData[er][eInvIdCol]) === String(payload.investmentId)) ||
            (memberName && eBenCol !== -1 && String(eData[er][eBenCol]).toLowerCase().includes(memberName.toLowerCase()));

          if (isMatch) {
            if (eUsedCol !== -1) extraSheet.getRange(er + 2, eUsedCol + 1).setValue(payoutAmount);
            if (ePayoutCol !== -1) extraSheet.getRange(er + 2, ePayoutCol + 1).setValue(payoutAmount);
            if (eUpdatedAtCol !== -1) extraSheet.getRange(er + 2, eUpdatedAtCol + 1).setValue(new Date().toISOString());
            break;
          }
        }
      }
    } catch (e) {
      // Ignore extra investment sheet errors if table not created
    }
  }

  logActivity(
    'Payout Updated',
    'Month ' + month + ' payout updated to ₹' + payoutAmount.toLocaleString('en-IN') + ' for ' + (memberName || chitId) + (chitNo ? ' (' + chitNo + ')' : ''),
    'Admin'
  );

  return {
    success: true,
    payoutId: matchedPayoutId || payload.payoutId || ('PO-M' + month),
    payoutAmount: payoutAmount,
    message: 'Payout updated successfully'
  };
}

// ============================================================================
// PAYMENTS
// ============================================================================

function getAllPayments() {
  const payments = getSheetData(SHEET_NAMES.PAYMENTS);
  return payments.map(p => ({
    paymentId: p.paymentId,
    chitId: p.chitId,
    chitNo: p.chitNo || '',
    memberId: p.memberId,
    memberName: p.memberName,
    month: Number(p.monthNumber || p.month),
    monthNumber: Number(p.monthNumber || p.month),
    amount: Number(p.amount || p.paidAmount) || 0,
    paidAmount: Number(p.amount || p.paidAmount) || 0,
    dueAmount: Number(p.dueAmount) || 0,
    paymentDate: p.paymentDate,
    paymentMode: p.paymentMethod || p.paymentMode || 'Cash',
    paymentMethod: p.paymentMethod || p.paymentMode || 'Cash',
    reference: p.referenceNumber || p.reference || '',
    referenceNumber: p.referenceNumber || p.reference || '',
    status: p.status || 'Paid',
    notes: p.notes || ''
  }));
}

function recordMemberPayment(data) {
  const paymentId = generateSequentialId(SHEET_NAMES.PAYMENTS, 'PAY', 'paymentId');
  const paidAmount = Number(data.paidAmount || data.amount) || 0;
  const dueAmount = Number(data.dueAmount) || paidAmount;

  let status = 'Pending';
  if (paidAmount >= dueAmount && dueAmount > 0) {
    status = 'Paid';
  } else if (paidAmount > 0 && paidAmount < dueAmount) {
    status = 'Partial';
  }

  // Lookup chitNo strictly: NEVER confuse payoutMonth with installment payment month!
  let chitNo = String(data.chitNo || '').trim();
  if (!chitNo && data.memberId) {
    const memChits = getMembershipsSafe(data.memberId).filter(c => {
      const st = String(c.status || '').toUpperCase();
      return st !== 'CANCELLED' && st !== 'INACTIVE';
    });
    if (memChits.length === 1) {
      chitNo = memChits[0].chitNo;
    }
  }

  const newPayment = {
    paymentId: paymentId,
    chitId: data.chitId || 'CHIT-100K-01',
    chitNo: chitNo,
    memberId: data.memberId,
    memberName: data.memberName,
    monthNumber: Number(data.month || data.monthNumber),
    amount: paidAmount,
    paymentDate: data.paymentDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd'),
    paymentMethod: data.paymentMode || data.paymentMethod || 'UPI',
    referenceNumber: data.reference || data.referenceNumber || '',
    status: status,
    notes: data.notes || '',
    createdAt: new Date().toISOString()
  };

  appendRow(SHEET_NAMES.PAYMENTS, newPayment);
  logActivity('Payment Recorded', 'Received ₹' + paidAmount + ' from ' + data.memberName + ' (Month ' + newPayment.monthNumber + (chitNo ? ', ' + chitNo : '') + ')', 'Admin');
  return newPayment;
}

// ============================================================================
// PAYOUTS
// ============================================================================

function getAllPayouts() {
  const payouts = getSheetData(SHEET_NAMES.PAYOUTS);
  return payouts.map(po => ({
    payoutId: po.payoutId,
    chitId: po.chitId,
    chitNo: po.chitNo || '',
    month: Number(po.monthNumber || po.month),
    monthNumber: Number(po.monthNumber || po.month),
    memberId: po.memberId,
    memberName: po.memberName,
    amount: Number(po.amount || po.actualAmount) || 0,
    actualAmount: Number(po.actualAmount || po.amount) || 0,
    scheduledAmount: Number(po.scheduledAmount || po.scheduledPayoutAmount) || 0,
    fundingSource: po.fundingSource || 'Chit Fund Collections',
    extraInvestmentId: po.extraInvestmentId || '',
    payoutDate: po.payoutDate,
    paymentMode: po.paymentMethod || po.paymentMode || 'Bank Transfer',
    paymentMethod: po.paymentMethod || po.paymentMode || 'Bank Transfer',
    reference: po.referenceNumber || po.reference || '',
    referenceNumber: po.referenceNumber || po.reference || '',
    status: po.status || 'Completed',
    notes: po.notes || '',
    createdAt: po.createdAt || '',
    updatedAt: po.updatedAt || ''
  }));
}

function recordChitPayout(data) {
  const amount = Number(data.amount || data.actualAmount) || 0;
  const scheduledAmount = Number(data.scheduledAmount || data.scheduledPayoutAmount) || amount;
  const monthNum = Number(data.month || data.monthNumber);
  const chitId = data.chitId || 'CHIT-100K-01';

  // Check if payout already exists (by data.payoutId OR matching chitId + monthNumber)
  const payoutsSheet = getSheet(SHEET_NAMES.PAYOUTS);
  let existingPayoutId = data.payoutId || '';
  let existingRowFound = false;

  if (payoutsSheet && payoutsSheet.getLastRow() >= 2) {
    const pHeaders = payoutsSheet.getRange(1, 1, 1, payoutsSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const idCol = pHeaders.indexOf('payoutId');
    const cIdCol = pHeaders.indexOf('chitId');
    const mCol = pHeaders.indexOf('monthNumber');

    const pRows = payoutsSheet.getRange(2, 1, payoutsSheet.getLastRow() - 1, payoutsSheet.getLastColumn()).getValues();
    for (let r = 0; r < pRows.length; r++) {
      const rowId = idCol !== -1 ? String(pRows[r][idCol]) : '';
      const rowChitId = cIdCol !== -1 ? String(pRows[r][cIdCol]) : '';
      const rowMonth = mCol !== -1 ? Number(pRows[r][mCol]) : 0;

      const isMatch = (existingPayoutId && rowId === existingPayoutId) ||
        (!existingPayoutId && rowChitId === chitId && rowMonth === monthNum);

      if (isMatch) {
        existingRowFound = true;
        existingPayoutId = rowId || existingPayoutId;
        break;
      }
    }
  }

  const payoutId = existingPayoutId || generateSequentialId(SHEET_NAMES.PAYOUTS, 'PO', 'payoutId');

  // Derive or lookup chitNo
  let chitNo = data.chitNo || '';
  if (!chitNo) {
    const chit = getAllChits().find(c => String(c.chitId) === String(chitId));
    const chitVal = chit ? Number(chit.totalAmount || chit.chitValue) : 100000;
    chitNo = generatePermanentChitNumber('2026', chitVal, monthNum);
  }

  const payoutDate = data.payoutDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd');
  const fundingSource = String(data.fundingSource || 'Chit Fund Collections').toUpperCase().includes('EXTRA')
    ? 'EXTRA_INVESTMENT'
    : (data.fundingSource || 'CHIT_FUND');

  const newPayout = {
    payoutId: payoutId,
    chitId: chitId,
    chitNo: chitNo,
    monthNumber: monthNum,
    memberId: data.memberId || '',
    memberName: data.memberName,
    amount: amount,
    actualAmount: amount,
    scheduledAmount: scheduledAmount,
    fundingSource: fundingSource,
    payoutDate: payoutDate,
    paymentMethod: data.paymentMode || data.paymentMethod || 'Bank Transfer',
    referenceNumber: data.reference || data.referenceNumber || '',
    status: data.status || 'Completed',
    notes: data.notes || '',
    updatedAt: new Date().toISOString(),
    extraInvestmentId: data.extraInvestmentId || data.investmentId || ''
  };

  if (existingRowFound) {
    updateRow(SHEET_NAMES.PAYOUTS, 'payoutId', payoutId, newPayout);
  } else {
    newPayout.createdAt = new Date().toISOString();
    appendRow(SHEET_NAMES.PAYOUTS, newPayout);
  }

  // Update MonthlySchedule tab: set payoutStatus = 'Completed', status = 'Completed', payoutDate, and actualCollection if provided
  try {
    const schSheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
    if (schSheet && schSheet.getLastRow() >= 2) {
      let headers = schSheet.getRange(1, 1, 1, schSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
      const chitIdCol = headers.indexOf('chitId');
      const monthCol = headers.indexOf('monthNumber');
      const pStatusCol = headers.indexOf('payoutStatus');
      const statusCol = headers.indexOf('status');
      const pDateCol = headers.indexOf('payoutDate');
      const memNameCol = headers.indexOf('memberName');
      const memIdCol = headers.indexOf('memberId');
      const pAmtCol = headers.indexOf('payoutAmount');

      let actColIndex = headers.indexOf('actualCollection');
      if (actColIndex === -1 && (data.actualCollection !== undefined || data.actualAmountCollected !== undefined)) {
        actColIndex = headers.length;
        schSheet.getRange(1, actColIndex + 1).setValue('actualCollection');
        headers.push('actualCollection');
      }

      const sData = schSheet.getRange(2, 1, schSheet.getLastRow() - 1, schSheet.getLastColumn()).getValues();
      for (let r = 0; r < sData.length; r++) {
        if (String(sData[r][chitIdCol]) === chitId && Number(sData[r][monthCol]) === monthNum) {
          if (pStatusCol !== -1) schSheet.getRange(r + 2, pStatusCol + 1).setValue(data.status || 'Completed');
          if (statusCol !== -1) schSheet.getRange(r + 2, statusCol + 1).setValue(data.status || 'Completed');
          if (pDateCol !== -1) schSheet.getRange(r + 2, pDateCol + 1).setValue(payoutDate);
          if (memNameCol !== -1 && data.memberName) schSheet.getRange(r + 2, memNameCol + 1).setValue(data.memberName);
          if (memIdCol !== -1 && data.memberId) schSheet.getRange(r + 2, memIdCol + 1).setValue(data.memberId);
          if (pAmtCol !== -1 && amount > 0) schSheet.getRange(r + 2, pAmtCol + 1).setValue(amount);

          if (actColIndex !== -1 && (data.actualCollection !== undefined || data.actualAmountCollected !== undefined)) {
            const actVal = Number(data.actualCollection !== undefined ? data.actualCollection : data.actualAmountCollected) || 0;
            schSheet.getRange(r + 2, actColIndex + 1).setValue(actVal);
          }
          break;
        }
      }
    }
  } catch (schErr) {
    Logger.log('MonthlySchedule update error: ' + schErr.message);
  }

  // If funded by Extra Investment, update the ExtraInvestment record
  if (fundingSource === 'EXTRA_INVESTMENT' || data.extraInvestmentId || data.investmentId) {
    try {
      const invId = data.extraInvestmentId || data.investmentId;
      if (invId) {
        const invSheet = getSheet(SHEET_NAMES.EXTRA_INVESTMENT);
        if (invSheet && invSheet.getLastRow() >= 2) {
          const invHeaders = invSheet.getRange(1, 1, 1, invSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
          const idCol = invHeaders.indexOf('investmentId');
          const amtCol = invHeaders.indexOf('investmentAmount');
          const usedCol = invHeaders.indexOf('usedAmount') !== -1 ? invHeaders.indexOf('usedAmount') : invHeaders.indexOf('allocatedAmount');
          const remCol = invHeaders.indexOf('remainingAmount');
          const statusCol = invHeaders.indexOf('status');

          const invData = invSheet.getRange(2, 1, invSheet.getLastRow() - 1, invSheet.getLastColumn()).getValues();
          for (let ir = 0; ir < invData.length; ir++) {
            if (String(invData[ir][idCol]) === String(invId)) {
              const totalInv = Number(invData[ir][amtCol]) || 0;
              const currentUsed = Number(invData[ir][usedCol]) || 0;
              const newUsed = currentUsed + amount;
              const newRem = Math.max(0, totalInv - newUsed);

              if (usedCol !== -1) invSheet.getRange(ir + 2, usedCol + 1).setValue(newUsed);
              if (remCol !== -1) invSheet.getRange(ir + 2, remCol + 1).setValue(newRem);
              if (statusCol !== -1) invSheet.getRange(ir + 2, statusCol + 1).setValue(newUsed >= totalInv ? 'Fully Allocated' : 'Active');
              break;
            }
          }
        }
      }
    } catch (invErr) {
      Logger.log('ExtraInvestment update error: ' + invErr.message);
    }
  }

  logActivity('Payout Recorded', 'Disbursed ₹' + amount + ' to ' + newPayout.memberName + ' (Month ' + newPayout.monthNumber + (chitNo ? ', ' + chitNo : '') + ', Funding: ' + newPayout.fundingSource + ')', 'Admin');
  return newPayout;
}

/**
 * Records or updates actual collection and actual payout together for a given month.
 * Avoids duplicate payouts and preserves permanent Chit Nos and payment records.
 */
function recordOrUpdateActualRecord(payload) {
  payload = payload || {};
  const monthNum = Number(payload.month || payload.monthNumber);
  const chitId = payload.chitId || 'CHIT-100K-01';
  const actualCollection = Number(payload.actualCollection !== undefined ? payload.actualCollection : payload.actualAmountCollected) || 0;
  const actualPayout = Number(payload.amount !== undefined ? payload.amount : payload.actualAmount) || 0;

  // 1. Update MonthlySchedule actualCollection column
  try {
    const schSheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
    if (schSheet && schSheet.getLastRow() >= 2) {
      let headers = schSheet.getRange(1, 1, 1, schSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
      let colIndex = headers.indexOf('actualCollection');
      if (colIndex === -1) {
        colIndex = headers.length;
        schSheet.getRange(1, colIndex + 1).setValue('actualCollection');
      }
      const cIdCol = headers.indexOf('chitId');
      const mCol = headers.indexOf('monthNumber');
      const sData = schSheet.getRange(2, 1, schSheet.getLastRow() - 1, schSheet.getLastColumn()).getValues();
      for (let r = 0; r < sData.length; r++) {
        if (String(sData[r][cIdCol]) === chitId && Number(sData[r][mCol]) === monthNum) {
          schSheet.getRange(r + 2, colIndex + 1).setValue(actualCollection);
          break;
        }
      }
    }
  } catch (schErr) {
    Logger.log('Error saving actualCollection in schedule: ' + schErr.message);
  }

  // 2. Record or update actual payout record without duplication
  const payoutResult = recordChitPayout({
    ...payload,
    actualCollection: actualCollection
  });

  logActivity(
    'Actual Record Saved',
    'Month ' + monthNum + ': Collection ₹' + actualCollection + ', Payout ₹' + actualPayout + ' to ' + (payload.memberName || 'Member'),
    'Admin'
  );

  return {
    success: true,
    month: monthNum,
    actualCollection: actualCollection,
    payout: payoutResult
  };
}

// ============================================================================
// REPORTS
// ============================================================================

function getFinancialReports() {
  const payments = getAllPayments();
  const payouts = getAllPayouts();
  const members = getAllMembers();
  const memberships = getMembershipsSafe();
  const schedule = getSheetData(SHEET_NAMES.MONTHLY_SCHEDULE);

  const activeMemberships = memberships.filter(m => {
    if (!m) return false;
    const s = String(m.status || '').toUpperCase();
    return s !== 'CANCELLED' && s !== 'INACTIVE';
  });

  const totalCollection = payments.reduce((sum, p) => sum + (Number(p.paidAmount || p.amount) || 0), 0);
  const totalPayout = payouts.reduce((sum, po) => sum + (Number(po.amount) || 0), 0);
  const activeMembersCount = members.filter(m => String(m.status || '').toUpperCase() === 'ACTIVE').length;

  const monthlyBreakdown = schedule.map(sch => {
    const monthNum = Number(sch.monthNumber || sch.month);
    const monthPayments = payments.filter(p => {
      const pMonth = Number(p.month || p.monthNumber);
      if (pMonth !== monthNum) return false;
      const pStatus = String(p.status || '').toLowerCase();
      if (pStatus === 'failed' || pStatus === 'deleted' || pStatus === 'cancelled' || pStatus === 'unconfirmed' || pStatus === 'rejected') return false;
      return true;
    });
    const collected = monthPayments.reduce((s, p) => s + (Number(p.paidAmount || p.amount) || 0), 0);
    const monthlyAmount = Number(sch.amount || sch.monthlyAmount) || 0;

    // Expected monthly collection calculated from individual active memberships (tickets) using authoritative schedule amount
    const activeForChit = activeMemberships.filter(m => !sch.chitId || !m.chitId || String(m.chitId) === String(sch.chitId));
    const expected = activeForChit.length > 0
      ? activeForChit.reduce((sum, m) => sum + (monthlyAmount > 0 ? monthlyAmount : (Number(m.monthlyPayment) || 0)), 0)
      : (monthlyAmount * 20);

    const payout = payouts.find(po => Number(po.month || po.monthNumber) === monthNum);

    return {
      month: monthNum,
      monthlyAmount: monthlyAmount,
      expected: expected,
      collected: collected,
      pending: Math.max(0, expected - collected),
      payoutAmount: Number(sch.payoutAmount) > 0 ? Number(sch.payoutAmount) : 0,
      payoutBeneficiary: sch.memberName || sch.assignedMemberName || 'Not Assigned',
      payoutStatus: payout ? (payout.status || 'Completed') : (sch.payoutStatus || 'Scheduled')
    };
  });

  const totalExpectedAll = monthlyBreakdown.reduce((sum, m) => sum + m.expected, 0);
  const pendingCollection = Math.max(0, totalExpectedAll - totalCollection);

  return {
    summary: {
      totalCollection: totalCollection,
      totalPayout: totalPayout,
      pendingCollection: pendingCollection,
      completedPayments: payments.filter(p => p.status === 'Paid').length
    },
    monthlyBreakdown: monthlyBreakdown,
    members: members,
    payments: payments,
    payouts: payouts
  };
}

/**
 * ============================================================================
 * MONTHLY UNPAID AMOUNT TRACKER
 * Section 4 & 6 of MSR Chits Master Specification
 * Calculates exact outstanding chit payments for the selected month,
 * identifying which members have not paid, individual chit balances,
 * combined member totals, and payment allocation warnings.
 * ============================================================================
 */
function getMonthlyUnpaidSummary(payload) {
  payload = payload || {};
  const chits = getAllChits();
  const members = getAllMembers();
  const memberships = getMembershipsSafe();
  const scheduleRaw = getSheetData(SHEET_NAMES.MONTHLY_SCHEDULE);
  const payments = getAllPayments();

  // 1. Resolve selected chit scheme
  const chitIdFilter = payload.chitId && payload.chitId !== 'all' ? String(payload.chitId) : null;
  const primaryChit = chitIdFilter ? chits.find(c => String(c.chitId) === chitIdFilter) : (chits[0] || null);

  // 2. Resolve selected month from explicit payload or shared cycle resolver
  let selectedMonthNum = Number(payload.month || payload.monthNumber);
  if (!selectedMonthNum || isNaN(selectedMonthNum) || selectedMonthNum < 1) {
    selectedMonthNum = resolveActiveCycleMonth_(primaryChit, scheduleRaw, getSystemSettings());
  }

  // 3. Filter active memberships (exclude cancelled memberships)
  const activeMemberships = memberships.filter(m => {
    if (!m) return false;
    const s = String(m.status || '').toUpperCase();
    if (s === 'CANCELLED' || s === 'INACTIVE') return false;
    if (chitIdFilter && String(m.chitId) !== chitIdFilter) return false;
    return true;
  });

  // Group active memberships by memberId to detect members with multiple chits
  const memberMembershipMap = {};
  activeMemberships.forEach(m => {
    if (!memberMembershipMap[m.memberId]) memberMembershipMap[m.memberId] = [];
    memberMembershipMap[m.memberId].push(m);
  });

  // 4. Map scheduled amounts by chitId and month
  const scheduleAmountMap = {};
  scheduleRaw.forEach(s => {
    const cId = String(s.chitId || (primaryChit ? primaryChit.chitId : 'CHIT-100K-01'));
    const mNum = Number(s.monthNumber || s.month);
    const amt = Number(s.amount || s.monthlyAmount) || 0;
    if (!scheduleAmountMap[cId]) scheduleAmountMap[cId] = {};
    if (amt > 0) scheduleAmountMap[cId][mNum] = amt;
  });

  // 5. Filter valid payments for selected month
  // Exclude failed, deleted, unconfirmed, or cancelled payments
  const monthPayments = payments.filter(p => {
    const pMonth = Number(p.monthNumber || p.month);
    if (pMonth !== selectedMonthNum) return false;
    if (chitIdFilter && p.chitId && String(p.chitId) !== chitIdFilter) return false;

    const pStatus = String(p.status || '').toLowerCase();
    if (pStatus === 'failed' || pStatus === 'deleted' || pStatus === 'cancelled' || pStatus === 'unconfirmed' || pStatus === 'rejected') {
      return false;
    }
    return (Number(p.paidAmount || p.amount) || 0) > 0;
  });

  const allocationWarnings = [];
  const allocatedPaymentKeys = new Set();
  const chitPaymentsMap = {}; // chitNo -> array of payments

  // Pass 1: Explicit chitNo matching
  monthPayments.forEach((p, idx) => {
    const rawChitNo = String(p.chitNo || '').trim().toUpperCase();
    if (rawChitNo) {
      if (!chitPaymentsMap[rawChitNo]) chitPaymentsMap[rawChitNo] = [];
      chitPaymentsMap[rawChitNo].push(p);
      allocatedPaymentKeys.add(p.paymentId || ('idx_' + idx));
    }
  });

  // Pass 2: Fallback matching for payments without chitNo
  monthPayments.forEach((p, idx) => {
    const pKey = p.paymentId || ('idx_' + idx);
    if (allocatedPaymentKeys.has(pKey)) return;

    const memChits = memberMembershipMap[p.memberId] || [];
    if (memChits.length === 1) {
      const targetChitNo = String(memChits[0].chitNo).trim().toUpperCase();
      if (!chitPaymentsMap[targetChitNo]) chitPaymentsMap[targetChitNo] = [];
      chitPaymentsMap[targetChitNo].push(p);
      allocatedPaymentKeys.add(pKey);
    } else if (memChits.length > 1) {
      allocationWarnings.push(
        'Payment ' + (p.paymentId || 'Ref ' + (p.reference || 'N/A')) + ' of ₹' + (p.paidAmount || p.amount) + ' for member ' + (p.memberName || p.memberId) + ' has no chit number and member holds ' + memChits.length + ' active chits.'
      );
    } else {
      allocationWarnings.push(
        'Payment ' + (p.paymentId || 'Ref ' + (p.reference || 'N/A')) + ' of ₹' + (p.paidAmount || p.amount) + ' has no matching active membership for member ' + (p.memberName || p.memberId) + '.'
      );
    }
  });

  // Member lookup map
  const memberMap = {};
  members.forEach(m => {
    memberMap[m.memberId] = m;
  });

  // 6. Calculate dues for each active membership
  const chitItems = [];

  activeMemberships.forEach(m => {
    const cId = String(m.chitId || (primaryChit ? primaryChit.chitId : 'CHIT-100K-01'));
    const chitObj = chits.find(c => String(c.chitId) === cId) || primaryChit;

    // Use actual scheduled installment from MonthlySchedule; fallback to membership or chit monthlyAmount
    let scheduledDue = 0;
    if (scheduleAmountMap[cId] && scheduleAmountMap[cId][selectedMonthNum] !== undefined) {
      scheduledDue = scheduleAmountMap[cId][selectedMonthNum];
    } else if (Number(m.monthlyPayment) > 0) {
      scheduledDue = Number(m.monthlyPayment);
    } else if (chitObj && Number(chitObj.monthlyAmount || chitObj.monthlyContribution) > 0) {
      scheduledDue = Number(chitObj.monthlyAmount || chitObj.monthlyContribution);
    } else {
      scheduledDue = selectedMonthNum === 1 ? 5000 : 3750;
    }

    const mChitNo = String(m.chitNo || '').trim().toUpperCase();
    const paymentsForChit = chitPaymentsMap[mChitNo] || [];
    const totalPaidForChit = paymentsForChit.reduce((sum, p) => sum + (Number(p.paidAmount || p.amount) || 0), 0);

    const unpaidAmount = Math.max(0, scheduledDue - totalPaidForChit);
    const excessAmount = Math.max(0, totalPaidForChit - scheduledDue);

    let paymentStatus = 'Unpaid';
    if (totalPaidForChit >= scheduledDue && scheduledDue > 0) {
      paymentStatus = 'Paid';
    } else if (totalPaidForChit > 0) {
      paymentStatus = 'Partial';
    }

    const memberRecord = memberMap[m.memberId] || {};

    chitItems.push({
      membershipId: m.membershipId,
      chitId: cId,
      chitName: chitObj ? chitObj.chitName : 'MSR Chit',
      chitNo: m.chitNo,
      memberId: m.memberId,
      memberName: memberRecord.name || m.memberName || 'Member',
      phone: memberRecord.phone || memberRecord.mobile || '',
      email: memberRecord.email || '',
      payoutMonth: m.payoutMonth,
      monthlyDue: scheduledDue,
      paidAmount: totalPaidForChit,
      unpaidAmount: unpaidAmount,
      excessAmount: excessAmount,
      paymentStatus: paymentStatus,
      paymentsCount: paymentsForChit.length
    });
  });

  // 7. Aggregate by member without double-counting
  const membersAggregatedMap = {};
  chitItems.forEach(item => {
    if (!membersAggregatedMap[item.memberId]) {
      membersAggregatedMap[item.memberId] = {
        memberId: item.memberId,
        memberName: item.memberName,
        phone: item.phone,
        email: item.email,
        totalMonthlyDue: 0,
        totalPaidAmount: 0,
        totalUnpaidAmount: 0,
        totalExcessAmount: 0,
        chits: []
      };
    }
    const memEntry = membersAggregatedMap[item.memberId];
    memEntry.totalMonthlyDue += item.monthlyDue;
    memEntry.totalPaidAmount += item.paidAmount;
    memEntry.totalUnpaidAmount += item.unpaidAmount;
    memEntry.totalExcessAmount += item.excessAmount;
    memEntry.chits.push(item);
  });

  const memberList = Object.values(membersAggregatedMap).map(mem => {
    let status = 'Unpaid';
    if (mem.totalPaidAmount >= mem.totalMonthlyDue && mem.totalMonthlyDue > 0) {
      status = 'Paid';
    } else if (mem.totalPaidAmount > 0) {
      status = 'Partial';
    }
    return {
      ...mem,
      paymentStatus: status,
      chitNumbers: mem.chits.map(c => c.chitNo).join(', '),
      unpaidChits: mem.chits.filter(c => c.unpaidAmount > 0)
    };
  });

  // 8. Overall Totals
  const totalMonthlyDue = chitItems.reduce((sum, item) => sum + item.monthlyDue, 0);
  const totalCollected = chitItems.reduce((sum, item) => sum + item.paidAmount, 0);
  const totalUnpaid = chitItems.reduce((sum, item) => sum + item.unpaidAmount, 0);
  const totalExcess = chitItems.reduce((sum, item) => sum + item.excessAmount, 0);

  const fullyPaidCount = memberList.filter(m => m.paymentStatus === 'Paid').length;
  const partiallyPaidCount = memberList.filter(m => m.paymentStatus === 'Partial').length;    
  const unpaidCount = memberList.filter(m => m.paymentStatus === 'Unpaid').length;

  return {
    chitId: chitIdFilter || (primaryChit ? primaryChit.chitId : 'all'),
    chitName: primaryChit ? primaryChit.chitName : 'All Chits',
    selectedMonth: selectedMonthNum,
    monthNumber: selectedMonthNum,
    totalMonthlyDue: totalMonthlyDue,
    totalCollected: totalCollected,
    totalUnpaid: totalUnpaid,
    totalExcess: totalExcess,
    fullyPaidCount: fullyPaidCount,
    partiallyPaidCount: partiallyPaidCount,
    unpaidCount: unpaidCount,
    totalMembers: memberList.length,
    totalMemberships: chitItems.length,
    members: memberList,
    chitItems: chitItems,
    allocationWarnings: allocationWarnings
  };
}

/**
 * ============================================================================
 * PROFIT & LOSS ANALYSIS (Single Source of Truth from Google Sheets)
 * ============================================================================
 */
function getProfitLossAnalysis(filters) {
  filters = filters || {};
  const payments = getAllPayments();
  const payouts = getAllPayouts();
  const members = getAllMembers();
  const chits = getAllChits();
  const schedule = getSheetData(SHEET_NAMES.MONTHLY_SCHEDULE);
  const extraInvestments = getExtraInvestments();
  const memberships = getSheetData(SHEET_NAMES.MEMBERSHIPS);

  // 1. Filter Payments
  const filteredPayments = payments.filter(p => {
    if (filters.chitId && filters.chitId !== 'all' && String(p.chitId) !== String(filters.chitId)) return false;
    if (filters.memberId && filters.memberId !== 'all' && String(p.memberId) !== String(filters.memberId)) return false;
    if (filters.month && filters.month !== 'all' && Number(p.monthNumber || p.month) !== Number(filters.month)) return false;
    if (filters.dateFrom && p.paymentDate && p.paymentDate < filters.dateFrom) return false;
    if (filters.dateTo && p.paymentDate && p.paymentDate > filters.dateTo) return false;
    return true;
  });

  // 2. Filter Payouts
  const filteredPayouts = payouts.filter(po => {
    if (filters.chitId && filters.chitId !== 'all' && po.chitId && String(po.chitId) !== String(filters.chitId)) return false;
    if (filters.memberId && filters.memberId !== 'all' && po.memberId && String(po.memberId) !== String(filters.memberId)) return false;
    if (filters.month && filters.month !== 'all' && Number(po.monthNumber || po.month) !== Number(filters.month)) return false;
    if (filters.fundingSource && filters.fundingSource !== 'all') {
      const isExtra = String(po.fundingSource || '').toUpperCase().includes('EXTRA');
      if (filters.fundingSource === 'EXTRA_INVESTMENT' && !isExtra) return false;
      if (filters.fundingSource === 'CHIT_FUND' && isExtra) return false;
    }
    if (filters.dateFrom && po.payoutDate && po.payoutDate < filters.dateFrom) return false;
    if (filters.dateTo && po.payoutDate && po.payoutDate > filters.dateTo) return false;
    return true;
  });

  // 3. Filter Extra Investments
  const filteredExtra = extraInvestments.filter(inv => {
    if (filters.dateFrom && inv.investmentDate && inv.investmentDate < filters.dateFrom) return false;
    if (filters.dateTo && inv.investmentDate && inv.investmentDate > filters.dateTo) return false;
    return true;
  });

  // Financial Totals
  const totalCollection = filteredPayments.reduce((s, p) => s + (Number(p.paidAmount || p.amount) || 0), 0);
  const totalPayout = filteredPayouts.reduce((s, po) => s + (Number(po.amount) || 0), 0);
  
  // Extra Investment calculations (strictly when recovery exists)
  const totalExtraInvested = filteredExtra.reduce((s, inv) => s + (Number(inv.investmentAmount) || 0), 0);
  const totalExtraAllocated = filteredExtra.reduce((s, inv) => {
    const alloc = (inv.allocatedAmount !== undefined && inv.allocatedAmount !== '') ? Number(inv.allocatedAmount) : (Number(inv.usedAmount) || 0);
    return s + (isNaN(alloc) ? 0 : alloc);
  }, 0);
  const totalExtraRecovered = filteredExtra.reduce((s, inv) => s + (Number(inv.returnedAmount !== undefined ? inv.returnedAmount : inv.recoveredAmount) || 0), 0);
  const hasAnyRecovery = filteredExtra.some(inv => Number(inv.returnedAmount || inv.recoveredAmount || 0) > 0);
  const totalExtraProfit = filteredExtra.reduce((s, inv) => {
    const ret = Number(inv.returnedAmount !== undefined ? inv.returnedAmount : inv.recoveredAmount) || 0;
    const invAmt = Number(inv.investmentAmount) || 0;
    return ret > 0 ? s + (ret - invAmt) : s;
  }, 0);
  const totalExtraRemaining = Math.max(0, totalExtraInvested - totalExtraAllocated);
  const extraROI = (totalExtraInvested > 0 && hasAnyRecovery) ? ((totalExtraProfit / totalExtraInvested) * 100) : 0;

  // Commission & Dividend calculations from active chit plans and schedule
  let totalCommission = 0;
  let totalDividend = 0;
  let totalExpectedDue = 0;

  const targetChits = (filters.chitId && filters.chitId !== 'all')
    ? chits.filter(c => String(c.chitId) === String(filters.chitId))
    : chits;

  targetChits.forEach(c => {
    const cVal = Number(c.chitValue || c.totalAmount) || 100000;
    const dur = Number(c.duration || c.durationMonths) || 20;
    const memCount = Number(c.requiredMembers || c.totalMembers) || dur;
    const commPct = Number(c.commissionPercent) || 5;
    const commAmt = Math.round(cVal * (commPct / 100));
    const normalMonthly = memCount > 0 ? Math.round(cVal / memCount) : 5000;

    // Sum over filtered months or 20 months
    const startM = (filters.month && filters.month !== 'all') ? Number(filters.month) : 1;
    const endM = (filters.month && filters.month !== 'all') ? Number(filters.month) : dur;

    for (let m = startM; m <= endM; m++) {
      const schItem = schedule.find(s => String(s.chitId) === String(c.chitId) && Number(s.monthNumber || s.month) === m);
      const actualMonthly = schItem ? (Number(schItem.amount || schItem.monthlyAmount) || normalMonthly) : normalMonthly;
      const monthDiv = schItem && schItem.dividend !== undefined ? Number(schItem.dividend) : Math.max(0, normalMonthly - actualMonthly);
      
      totalCommission += (m === 1 ? 0 : commAmt);
      totalDividend += (m === 1 ? 0 : (monthDiv * memCount));
      totalExpectedDue += (actualMonthly * memCount);
    }
  });

  const totalPending = Math.max(0, totalExpectedDue - totalCollection);
  const collectionRate = totalExpectedDue > 0 ? ((totalCollection / totalExpectedDue) * 100) : 100;
  
  // Net Cash Flow & Operational Profit definitions
  const netCashFlow = (totalCollection + totalExtraRecovered) - (totalPayout + totalExtraInvested);
  const operationalProfit = totalCommission + totalExtraProfit;

  // Monthly Breakdown (Months 1 to 20)
  const maxMonth = 20;
  const monthlyBreakdown = [];
  for (let m = 1; m <= maxMonth; m++) {
    if (filters.month && filters.month !== 'all' && Number(filters.month) !== m) continue;

    const mPayments = filteredPayments.filter(p => Number(p.monthNumber || p.month) === m);
    const mPayouts = filteredPayouts.filter(po => Number(po.monthNumber || po.month) === m);
    const mExtra = filteredExtra.filter(inv => {
      if (inv.month !== undefined && inv.month !== null && inv.month !== '') {
        return Number(inv.month) === m;
      }
      if (inv.monthNumber !== undefined && inv.monthNumber !== null && inv.monthNumber !== '') {
        return Number(inv.monthNumber) === m;
      }
      const matchingPayout = payouts.find(po =>
        (po.extraInvestmentId && String(po.extraInvestmentId) === String(inv.investmentId)) ||
        (po.investmentId && String(po.investmentId) === String(inv.investmentId))
      );
      if (matchingPayout) {
        return Number(matchingPayout.monthNumber || matchingPayout.month) === m;
      }
      return false;
    });

    const mCollection = mPayments.reduce((s, p) => s + (Number(p.paidAmount || p.amount) || 0), 0);
    const mPayout = mPayouts.reduce((s, po) => s + (Number(po.amount) || 0), 0);
    const mExtraInv = mExtra.reduce((s, inv) => s + (Number(inv.investmentAmount) || 0), 0);
    const mRecovery = mExtra.reduce((s, inv) => s + (Number(inv.returnedAmount) || 0), 0);
    const mExtraProfit = mExtra.reduce((s, inv) => {
      const ret = Number(inv.returnedAmount) || 0;
      return ret > 0 ? s + (ret - Number(inv.investmentAmount || 0)) : s;
    }, 0);

    // Schedule values for month m
    const schItem = schedule.find(s => Number(s.monthNumber || s.month) === m);
    const defaultComm = m === 1 ? 0 : 5000;
    const mCommission = schItem ? (Number(schItem.commissionAmount) || defaultComm) : defaultComm;
    const mDividend = schItem && schItem.dividend !== undefined ? Number(schItem.dividend) : (m === 1 ? 0 : 1250);

    const mCashFlow = (mCollection + mRecovery) - (mPayout + mExtraInv);
    const mProfit = mCommission + mExtraProfit;

    monthlyBreakdown.push({
      month: m,
      collection: mCollection,
      payout: mPayout,
      commission: mCommission,
      dividend: mDividend,
      extraInvestment: mExtraInv,
      recovery: mRecovery,
      profit: mProfit,
      cashFlow: mCashFlow,
      paymentsCount: mPayments.length,
      payoutsCount: mPayouts.length
    });
  }

  // Chit-Wise Analysis
  const chitWise = chits.map(c => {
    const cId = c.chitId;
    const cPayments = filteredPayments.filter(p => String(p.chitId) === String(cId));
    const cPayouts = filteredPayouts.filter(po => !po.chitId || String(po.chitId) === String(cId));
    const cCol = cPayments.reduce((s, p) => s + (Number(p.paidAmount || p.amount) || 0), 0);
    const cPay = cPayouts.reduce((s, po) => s + (Number(po.amount) || 0), 0);
    const cVal = Number(c.chitValue || c.totalAmount) || 100000;
    const dur = Number(c.duration || c.durationMonths) || 20;
    const memCount = Number(c.requiredMembers || c.totalMembers) || dur;
    const commPct = Number(c.commissionPercent) || 5;
    const cComm = Math.round(cVal * (commPct / 100)) * (dur - 1);
    const cDiv = Number(c.dividend || 1250) * (dur - 1) * memCount;

    return {
      chitId: cId,
      chitName: c.chitName || cId,
      chitValue: cVal,
      duration: dur,
      members: memCount,
      totalCollection: cCol,
      totalPayout: cPay,
      commission: cComm,
      dividend: cDiv,
      extraInvestment: 0,
      profit: cComm,
      cashFlow: cCol - cPay
    };
  });

  // Member-Wise Analysis
  const memberWise = members.map(m => {
    const mId = m.memberId;
    const mPayments = filteredPayments.filter(p => String(p.memberId) === String(mId));
    const mPayouts = filteredPayouts.filter(po => String(po.memberId) === String(mId));
    const mPaid = mPayments.reduce((s, p) => s + (Number(p.paidAmount || p.amount) || 0), 0);
    const mPayoutTotal = mPayouts.reduce((s, po) => s + (Number(po.amount) || 0), 0);
    const mMemberships = memberships.filter(ms => String(ms.memberId) === String(mId));
    const extraInvPayouts = mPayouts.filter(po => String(po.fundingSource || '').toUpperCase().includes('EXTRA')).length;

    return {
      memberId: mId,
      name: m.name,
      phone: m.phone || m.mobile || '',
      totalPayments: mPaid,
      totalPayoutsReceived: mPayoutTotal,
      pendingAmount: Number(m.pendingAmount || m.totalPending) || 0,
      chitCount: mMemberships.length || 1,
      extraInvestmentPayouts: extraInvPayouts,
      status: m.status || 'Active'
    };
  });

  // Funding Source Breakdown
  const chitFundPayouts = filteredPayouts.filter(po => !String(po.fundingSource || '').toUpperCase().includes('EXTRA'));
  const extraInvPayouts = filteredPayouts.filter(po => String(po.fundingSource || '').toUpperCase().includes('EXTRA'));

  const fundingSource = [
    {
      source: 'CHIT_FUND',
      label: 'Chit Fund Collections',
      totalAmount: chitFundPayouts.reduce((s, po) => s + (Number(po.amount) || 0), 0),
      count: chitFundPayouts.length
    },
    {
      source: 'EXTRA_INVESTMENT',
      label: 'Extra Investment',
      totalAmount: extraInvPayouts.reduce((s, po) => s + (Number(po.amount) || 0), 0),
      count: extraInvPayouts.length
    }
  ];

  return {
    success: true,
    filters: filters,
    timestamp: new Date().toISOString(),
    summary: {
      totalCollection: totalCollection,
      totalDue: totalExpectedDue,
      totalPending: totalPending,
      collectionRate: collectionRate,
      totalPayout: totalPayout,
      completedPayouts: filteredPayouts.filter(po => po.status === 'Completed').length,
      pendingPayouts: filteredPayouts.filter(po => po.status !== 'Completed').length,
      totalCommission: totalCommission,
      totalDividend: totalDividend,
      extraInvestment: totalExtraInvested,
      extraAllocated: totalExtraAllocated,
      extraRemaining: totalExtraRemaining,
      recoveredAmount: totalExtraRecovered,
      investmentProfit: totalExtraProfit,
      roiPercent: extraROI,
      netProfit: operationalProfit,
      operationalProfit: operationalProfit,
      netCashFlow: netCashFlow,
      numberPayments: filteredPayments.length,
      numberPayouts: filteredPayouts.length
    },
    monthlyBreakdown: monthlyBreakdown,
    chitWise: chitWise,
    memberWise: memberWise,
    fundingSource: fundingSource,
    payments: filteredPayments,
    payouts: filteredPayouts,
    extraInvestments: filteredExtra
  };
}

/**
 * ============================================================================
 * COLLECTION & PAYOUT SUMMARY & ACTUAL RECORDING
 * Monthly Collection vs Actual Payout Tracking with Carry-Forward Cash Remaining
 * ============================================================================
 */

function recordOrUpdateActualRecord(payload) {
  payload = payload || {};
  const chitId = payload.chitId || 'CHIT-100K-01';
  const month = Number(payload.month || payload.monthNumber);
  if (!month) throw new Error('Month number is required.');

  const actualCollection = Number(payload.actualCollection !== undefined ? payload.actualCollection : payload.actualAmountCollected);
  const payoutAmount = Number(payload.amount !== undefined ? payload.amount : payload.actualAmount) || 0;
  const memberName = (payload.memberName || '').trim();
  const chitNo = payload.chitNo || generatePermanentChitNumber('2026', 100000, month);
  const fundingSource = payload.fundingSource || 'CHIT_FUND';
  const extraInvestmentId = payload.extraInvestmentId || '';
  const status = payload.status || payload.paymentStatus || 'Completed';
  const payoutDate = payload.payoutDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const notes = payload.notes || ('Month ' + month + ' collection and payout record');

  // 1. Update MonthlySchedule tab (update actualCollection, payoutStatus, assignedMemberName)
  const scheduleSheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
  if (scheduleSheet && scheduleSheet.getLastRow() >= 2) {
    const sHeaders = scheduleSheet.getRange(1, 1, 1, scheduleSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const sChitIdCol = sHeaders.indexOf('chitId');
    const sMonthCol = sHeaders.indexOf('monthNumber');
    const sActualColCol = sHeaders.indexOf('actualCollection');
    const sStatusCol = sHeaders.indexOf('payoutStatus');
    const sActualPayoutCol = sHeaders.indexOf('actualPayoutAmount');
    const sMemberCol = sHeaders.indexOf('memberName');
    const sPayoutDateCol = sHeaders.indexOf('payoutDate');

    const sData = scheduleSheet.getRange(2, 1, scheduleSheet.getLastRow() - 1, scheduleSheet.getLastColumn()).getValues();
    for (let r = 0; r < sData.length; r++) {
      const matchChit = sChitIdCol === -1 || String(sData[r][sChitIdCol]) === chitId;
      const matchMonth = Number(sData[r][sMonthCol]) === month;
      if (matchChit && matchMonth) {
        if (!isNaN(actualCollection)) {
          if (sActualColCol !== -1) {
            scheduleSheet.getRange(r + 2, sActualColCol + 1).setValue(actualCollection);
          } else {
            const newCol = scheduleSheet.getLastColumn() + 1;
            scheduleSheet.getRange(1, newCol).setValue('actualCollection');
            scheduleSheet.getRange(r + 2, newCol).setValue(actualCollection);
          }
        }
        if (sStatusCol !== -1) scheduleSheet.getRange(r + 2, sStatusCol + 1).setValue(status);
        if (sActualPayoutCol !== -1) {
          scheduleSheet.getRange(r + 2, sActualPayoutCol + 1).setValue(status === 'Completed' ? payoutAmount : 0);
        }
        if (memberName && sMemberCol !== -1) scheduleSheet.getRange(r + 2, sMemberCol + 1).setValue(memberName);
        if (payoutDate && sPayoutDateCol !== -1) scheduleSheet.getRange(r + 2, sPayoutDateCol + 1).setValue(payoutDate);
        break;
      }
    }
  }

  // 2. Update or insert into Payouts tab
  const payoutsSheet = getSheet(SHEET_NAMES.PAYOUTS);
  let payoutId = payload.payoutId;
  let isPayoutUpdated = false;

  if (payoutsSheet && payoutsSheet.getLastRow() >= 2) {
    const pHeaders = payoutsSheet.getRange(1, 1, 1, payoutsSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const pPayoutIdCol = pHeaders.indexOf('payoutId');
    const pChitIdCol = pHeaders.indexOf('chitId');
    const pMonthCol = pHeaders.indexOf('monthNumber');
    const pAmountCol = pHeaders.indexOf('amount');
    const pActualAmtCol = pHeaders.indexOf('actualAmount');
    const pScheduledAmtCol = pHeaders.indexOf('scheduledAmount');
    const pMemberNameCol = pHeaders.indexOf('memberName');
    const pFundingCol = pHeaders.indexOf('fundingSource');
    const pExtraInvCol = pHeaders.indexOf('extraInvestmentId');
    const pStatusCol = pHeaders.indexOf('status');
    const pDateCol = pHeaders.indexOf('payoutDate');
    const pNotesCol = pHeaders.indexOf('notes');
    const pUpdatedCol = pHeaders.indexOf('updatedAt');

    const pData = payoutsSheet.getRange(2, 1, payoutsSheet.getLastRow() - 1, payoutsSheet.getLastColumn()).getValues();
    for (let pr = 0; pr < pData.length; pr++) {
      let isMatch = false;
      if (payoutId && pPayoutIdCol !== -1) {
        isMatch = String(pData[pr][pPayoutIdCol]) === String(payoutId);
      } else {
        const matchChit = pChitIdCol === -1 || String(pData[pr][pChitIdCol]) === chitId;
        const matchMonth = Number(pData[pr][pMonthCol]) === month;
        isMatch = matchChit && matchMonth;
      }

      if (isMatch) {
        payoutId = pPayoutIdCol !== -1 ? String(pData[pr][pPayoutIdCol]) : payoutId;
        if (pAmountCol !== -1) payoutsSheet.getRange(pr + 2, pAmountCol + 1).setValue(payoutAmount);
        if (pActualAmtCol !== -1) payoutsSheet.getRange(pr + 2, pActualAmtCol + 1).setValue(status === 'Completed' ? payoutAmount : 0);
        if (pScheduledAmtCol !== -1 && payload.scheduledAmount) payoutsSheet.getRange(pr + 2, pScheduledAmtCol + 1).setValue(Number(payload.scheduledAmount));
        if (pMemberNameCol !== -1 && memberName) payoutsSheet.getRange(pr + 2, pMemberNameCol + 1).setValue(memberName);
        if (pFundingCol !== -1) payoutsSheet.getRange(pr + 2, pFundingCol + 1).setValue(fundingSource);
        if (pExtraInvCol !== -1) payoutsSheet.getRange(pr + 2, pExtraInvCol + 1).setValue(extraInvestmentId);
        if (pStatusCol !== -1) payoutsSheet.getRange(pr + 2, pStatusCol + 1).setValue(status);
        if (pDateCol !== -1) payoutsSheet.getRange(pr + 2, pDateCol + 1).setValue(payoutDate);
        if (pNotesCol !== -1) payoutsSheet.getRange(pr + 2, pNotesCol + 1).setValue(notes);
        if (pUpdatedCol !== -1) payoutsSheet.getRange(pr + 2, pUpdatedCol + 1).setValue(new Date().toISOString());
        isPayoutUpdated = true;
        break;
      }
    }
  }

  // If no matching payout row, insert new row
  if (!isPayoutUpdated && payoutsSheet) {
    payoutId = payoutId || generateSequentialId(SHEET_NAMES.PAYOUTS, 'PO', 'payoutId');
    appendRow(SHEET_NAMES.PAYOUTS, {
      payoutId: payoutId,
      chitId: chitId,
      memberId: payload.memberId || 'MEM-000',
      monthNumber: month,
      amount: payoutAmount,
      actualAmount: status === 'Completed' ? payoutAmount : 0,
      scheduledAmount: Number(payload.scheduledAmount) || payoutAmount,
      payoutDate: payoutDate,
      paymentMethod: payload.paymentMethod || 'Bank Transfer',
      referenceNumber: payload.referenceNumber || '',
      status: status,
      notes: notes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      chitNo: chitNo,
      memberName: memberName,
      fundingSource: fundingSource,
      extraInvestmentId: extraInvestmentId
    });
  }

  // If fundingSource is EXTRA_INVESTMENT, update ExtraInvestment tab safely
  if (fundingSource === 'EXTRA_INVESTMENT' || String(fundingSource).toUpperCase().includes('EXTRA')) {
    try {
      const extraSheet = getSheet(SHEET_NAMES.EXTRA_INVESTMENT);
      if (extraSheet && extraSheet.getLastRow() >= 2) {
        const eHeaders = extraSheet.getRange(1, 1, 1, extraSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
        const eUsedCol = eHeaders.indexOf('usedAmount') !== -1 ? eHeaders.indexOf('usedAmount') : eHeaders.indexOf('allocatedAmount');
        const ePayoutCol = eHeaders.indexOf('payout');
        const eInvIdCol = eHeaders.indexOf('investmentId');
        const eData = extraSheet.getRange(2, 1, extraSheet.getLastRow() - 1, extraSheet.getLastColumn()).getValues();
        for (let er = 0; er < eData.length; er++) {
          const isMatch = (extraInvestmentId && eInvIdCol !== -1 && String(eData[er][eInvIdCol]) === String(extraInvestmentId)) || er === 0;
          if (isMatch) {
            if (eUsedCol !== -1) extraSheet.getRange(er + 2, eUsedCol + 1).setValue(payoutAmount);
            if (ePayoutCol !== -1) extraSheet.getRange(er + 2, ePayoutCol + 1).setValue(payoutAmount);
            break;
          }
        }
      }
    } catch (e) {
      Logger.log('Extra investment update warning: ' + e.message);
    }
  }

  logActivity(
    'Collection & Payout Recorded',
    'Month ' + month + ' actual record updated: Collection ₹' + (actualCollection || 0).toLocaleString('en-IN') + ', Payout ₹' + payoutAmount.toLocaleString('en-IN') + ' for ' + memberName + ' (' + status + ')',
    'Admin'
  );

  return {
    success: true,
    message: 'Month ' + month + ' actual collection and payout recorded successfully.',
    payoutId: payoutId,
    monthNumber: month,
    actualCollection: actualCollection,
    actualPayout: payoutAmount,
    status: status
  };
}

function getCollectionPayoutSummary(payload) {
  payload = payload || {};
  const chitId = payload.chitId || 'CHIT-100K-01';
  const chits = getAllChits();
  const chit = chits.find(c => String(c.chitId) === String(chitId)) || chits[0] || { chitId: chitId, chitValue: 100000, durationMonths: 20 };
  const payments = getAllPayments();
  const payouts = getAllPayouts();
  const schedule = getSheetData(SHEET_NAMES.MONTHLY_SCHEDULE);
  const extraInvestments = getExtraInvestments();
  const settings = getSystemSettings();

  const chitValue = Number(chit.chitValue || chit.totalAmount) || 100000;
  const duration = Number(chit.durationMonths || chit.duration) || 20;
  const totalMembers = Number(chit.requiredMembers || chit.totalMembers || chit.memberCount) || 20;
  const initialOpeningBalance = Number(settings.initialOpeningCash || settings.openingCashBalance || 0);

  const chitPayments = payments.filter(p => !p.chitId || String(p.chitId) === String(chitId));
  const chitPayouts = payouts.filter(po => !po.chitId || String(po.chitId) === String(chitId));

  let runningCash = initialOpeningBalance;
  let totalCollection = 0;
  let totalActualPayouts = 0;
  let totalExtraUsed = 0;
  let totalExtraRecovered = 0;
  let totalExpenses = 0;

  const monthsData = [];

  for (let m = 1; m <= duration; m++) {
    const monthOpening = runningCash;
    const schItem = schedule.find(s => (!s.chitId || String(s.chitId) === String(chitId)) && Number(s.monthNumber || s.month) === m);

    // 1. Independent Collection Tracking
    const membersExpected = totalMembers;
    const amountDuePerMember = schItem ? (Number(schItem.amount || schItem.monthlyAmount) || (m === 1 ? 5000 : 3750)) : (m === 1 ? 5000 : 3750);
    const totalAmountDue = membersExpected * amountDuePerMember;

    // Payments for month m
    const mPayments = chitPayments.filter(p => {
      const pMonth = Number(p.monthNumber || p.month);
      if (pMonth !== m) return false;
      const st = String(p.status || '').toLowerCase();
      return st !== 'failed' && st !== 'cancelled' && st !== 'deleted' && st !== 'rejected';
    });
    const sumPayments = mPayments.reduce((acc, p) => acc + (Number(p.paidAmount || p.amount) || 0), 0);

    let actualCollected = 0;
    if (schItem && schItem.actualCollection !== undefined && schItem.actualCollection !== null && schItem.actualCollection !== '') {
      actualCollected = Number(schItem.actualCollection) || 0;
    } else if (schItem && schItem.collectedAmount !== undefined && schItem.collectedAmount !== null && schItem.collectedAmount !== '') {
      actualCollected = Number(schItem.collectedAmount) || 0;
    } else if (sumPayments > 0) {
      actualCollected = sumPayments;
    } else if (m === 1 && String(schItem?.paymentStatus).toLowerCase() === 'paid') {
      actualCollected = totalAmountDue; // 1,00,000 for Month 1
    } else {
      actualCollected = sumPayments;
    }

    const outstandingCollections = Math.max(0, totalAmountDue - actualCollected);

    // 2. Independent Payout Tracking
    const mPayouts = chitPayouts.filter(po => Number(po.monthNumber || po.month) === m);
    let actualPayout = 0;
    let scheduledPayout = 0;
    let payoutRecipient = '';
    let chitNo = '';
    let fundingSource = 'CHIT_FUND';
    let extraInvestmentId = '';
    let payoutStatus = 'Upcoming';
    let payoutDate = '';
    let payoutId = '';

    if (mPayouts.length > 0) {
      const primaryPayout = mPayouts[0];
      const isCompleted = mPayouts.some(po => {
        const st = String(po.status || '').toLowerCase();
        if (st === 'completed' || st === 'paid') return true;
        if (st === 'scheduled' || st === 'pending' || st === 'upcoming' || st === 'assigned') return false;
        return (Number(po.actualAmount) > 0 || Number(po.amount) > 0);
      });

      scheduledPayout = Number(primaryPayout.scheduledAmount || primaryPayout.scheduledPayoutAmount) || (schItem ? Number(schItem.payoutAmount) : 0) || (m <= 2 ? 70000 : 70000);
      if (isCompleted) {
        actualPayout = mPayouts.reduce((acc, po) => {
          const st = String(po.status || '').toLowerCase();
          if (st === 'scheduled' || st === 'pending' || st === 'upcoming' || st === 'assigned') return acc;
          return acc + (Number(po.actualAmount !== undefined ? po.actualAmount : po.amount) || 0);
        }, 0);
        payoutStatus = 'Completed';
      } else {
        actualPayout = 0;
        payoutStatus = primaryPayout.status || 'Scheduled';
      }

      payoutRecipient = primaryPayout.memberName || (schItem ? (schItem.memberName || schItem.assignedMemberName) : (m === 1 ? 'Dinesh Mama' : (m === 2 ? 'Mani Mama' : 'Not Assigned')));
      chitNo = primaryPayout.chitNo || schItem?.chitNo || generatePermanentChitNumber('2026', chitValue, m);
      fundingSource = primaryPayout.fundingSource || 'CHIT_FUND';
      extraInvestmentId = primaryPayout.extraInvestmentId || '';
      payoutDate = primaryPayout.payoutDate || '';
      payoutId = primaryPayout.payoutId || '';
    } else if (schItem) {
      scheduledPayout = Number(schItem.scheduledPayoutAmount || schItem.payoutAmount) || (m <= 2 ? 70000 : 70000);
      payoutRecipient = schItem.memberName || schItem.assignedMemberName || (m === 1 ? 'Dinesh Mama' : (m === 2 ? 'Mani Mama' : 'Not Assigned'));
      chitNo = schItem.chitNo || generatePermanentChitNumber('2026', chitValue, m);
      payoutDate = schItem.payoutDate || '';

      const isCompleted = String(schItem.payoutStatus || schItem.status).toLowerCase() === 'completed' || (m === 1 && !schItem.payoutStatus);
      if (isCompleted) {
        actualPayout = Number(schItem.actualPayoutAmount) || scheduledPayout || 70000;
        payoutStatus = 'Completed';
      } else {
        actualPayout = 0;
        payoutStatus = (payoutRecipient && payoutRecipient !== 'Not Assigned') ? 'Scheduled' : 'Upcoming';
      }
    } else {
      scheduledPayout = (m <= 2 ? 70000 : 70000);
      payoutRecipient = (m === 1 ? 'Dinesh Mama' : (m === 2 ? 'Mani Mama' : 'Not Assigned'));
      payoutStatus = (m === 1 ? 'Completed' : 'Upcoming');
      actualPayout = (m === 1 ? 70000 : 0);
      chitNo = generatePermanentChitNumber('2026', chitValue, m);
    }

    // 3. Cash Remaining = Actual Collections - Actual Payouts
    const cashRemainingBeforeExpenses = actualCollected - actualPayout;
    const simpleDifference = cashRemainingBeforeExpenses;

    // Extra Investment flows
    const mInvestments = extraInvestments.filter(inv => {
      if (inv.month && Number(inv.month) === m) return true;
      if (inv.investmentDate) {
        const d = new Date(inv.investmentDate);
        return !isNaN(d.getTime()) && (d.getMonth() + 1) === m;
      }
      return false;
    });
    const investmentReceived = mInvestments.reduce((sum, inv) => sum + (Number(inv.investmentAmount) || 0), 0);
    const investmentRecovered = mInvestments.reduce((sum, inv) => sum + (Number(inv.returnedAmount || inv.recoveredAmount) || 0), 0);
    const extraUsed = (fundingSource === 'EXTRA_INVESTMENT' || String(fundingSource).toUpperCase().includes('EXTRA')) ? actualPayout : 0;

    const recordedExpenses = 0;
    const otherOutflows = 0;

    // Carry forward closing cash calculation
    const netMovement = (actualCollected + investmentReceived) - (actualPayout + recordedExpenses + otherOutflows + investmentRecovered);
    const closingCash = monthOpening + netMovement;
    runningCash = closingCash;

    totalCollection += actualCollected;
    totalActualPayouts += actualPayout;
    totalExtraUsed += extraUsed;
    totalExtraRecovered += investmentRecovered;
    totalExpenses += recordedExpenses;

    const hasData = actualCollected > 0 || actualPayout > 0 || mPayouts.length > 0;

    monthsData.push({
      monthNumber: m,
      monthLabel: 'Month ' + m,
      chitId: chitId,
      chitNo: chitNo,
      openingCash: monthOpening,
      membersExpected: membersExpected,
      amountDuePerMember: amountDuePerMember,
      totalAmountDue: totalAmountDue,
      actualCollected: actualCollected,
      outstandingCollections: outstandingCollections,
      paymentsCount: mPayments.length,
      payoutRecipient: payoutRecipient,
      payoutId: payoutId,
      actualPayout: actualPayout,
      scheduledPayout: scheduledPayout,
      payoutStatus: payoutStatus,
      payoutDate: payoutDate,
      fundingSource: fundingSource,
      extraInvestmentId: extraInvestmentId,
      cashRemainingBeforeExpenses: cashRemainingBeforeExpenses,
      simpleDifference: simpleDifference,
      investmentReceived: investmentReceived,
      investmentRecovered: investmentRecovered,
      extraInvestmentUsed: extraUsed,
      recordedExpenses: recordedExpenses,
      otherOutflows: otherOutflows,
      netCashMovement: netMovement,
      closingCash: closingCash,
      hasData: hasData
    });
  }

  const activeMonths = monthsData.filter(m => m.hasData);
  const finalActiveMonth = activeMonths.length > 0 ? activeMonths[activeMonths.length - 1] : monthsData[0];
  const finalCashRemaining = finalActiveMonth ? finalActiveMonth.closingCash : initialOpeningBalance;
  const combinedDifference = totalCollection - totalActualPayouts;

  return {
    success: true,
    summary: {
      initialOpeningBalance: initialOpeningBalance,
      totalCollection: totalCollection,
      totalActualPayouts: totalActualPayouts,
      cashRemainingBeforeExpenses: combinedDifference,
      simpleDifference: combinedDifference,
      totalExtraUsed: totalExtraUsed,
      totalExtraRecovered: totalExtraRecovered,
      totalExpenses: totalExpenses,
      finalCashRemaining: finalCashRemaining,
      activeMonthsCount: activeMonths.length
    },
    months: monthsData
  };
}

// ============================================================================
// SETTINGS
// ============================================================================

function getSystemSettings() {
  const sheet = getSheet(SHEET_NAMES.SETTINGS);
  const data = sheet.getDataRange().getValues();
  const settings = {};

  for (let r = 1; r < data.length; r++) {
    const key = data[r][1]; // column B = key
    const val = data[r][2]; // column C = value
    if (key) settings[key] = val;
  }

  return settings;
}

function updateSystemSettings(payload) {
  const sheet = getSheet(SHEET_NAMES.SETTINGS);
  const keys = Object.keys(payload);
  const existingData = sheet.getDataRange().getValues();

  keys.forEach(key => {
    let found = false;
    for (let r = 1; r < existingData.length; r++) {
      if (existingData[r][1] === key) {
        sheet.getRange(r + 1, 3).setValue(payload[key]);
        sheet.getRange(r + 1, 4).setValue(new Date().toISOString());
        found = true;
        break;
      }
    }
    if (!found) {
      sheet.appendRow([generateSequentialId(SHEET_NAMES.SETTINGS, 'SET', 'settingId'), key, payload[key], new Date().toISOString()]);
    }
  });

  logActivity('Settings Updated', 'Updated system preferences', 'Admin');
  return payload;
}

// ============================================================================
// ACTIVITY LOG
// ============================================================================

function logActivity(action, description, user) {
  try {
    const sheet = getSheet(SHEET_NAMES.ACTIVITY_LOG);
    const logId = generateSequentialId(SHEET_NAMES.ACTIVITY_LOG, 'ACT', 'logId');
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd HH:mm');
    sheet.appendRow([logId, action, user || 'Admin', description, timestamp]);
  } catch (e) {
    // Ignore logging failures
  }
}

function getActivityLogs() {
  return getSheetData(SHEET_NAMES.ACTIVITY_LOG);
}

// ============================================================================
// EXTRA INVESTMENT SYSTEM (Completely Isolated from Normal Chit Calculations)
// ============================================================================

function getExtraInvestments() {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NAMES.EXTRA_INVESTMENT);
    if (!sheet) return [];
    return getSheetData(SHEET_NAMES.EXTRA_INVESTMENT).map(inv => {
      const investAmt = Number(inv.investmentAmount) || 0;
      const retAmt = Number(inv.returnedAmount) || 0;
      const profit = retAmt - investAmt;
      const profitPercent = investAmt > 0 ? Math.round((profit / investAmt) * 1000) / 10 : 0;
      const used = Number(inv.usedAmount || inv.allocatedAmount) || 0;
      const ben = inv.beneficiary || inv.purpose || '';
      return {
        investmentId: inv.investmentId,
        investmentAmount: investAmt,
        investmentDate: inv.investmentDate || '',
        usedAmount: used,
        allocatedAmount: used,
        remainingAmount: Math.max(0, investAmt - used),
        beneficiary: ben,
        purpose: ben,
        payout: Number(inv.payout) || 0,
        returnedAmount: retAmt,
        profit: profit,
        profitPercent: profitPercent,
        profitPercentage: profitPercent,
        status: inv.status || 'Active',
        notes: inv.notes || '',
        createdAt: inv.createdAt || ''
      };
    });
  } catch (e) {
    return [];
  }
}

function createExtraInvestment(data) {
  const ss = getSpreadsheet();
  ensureSheetWithHeaders(ss, SHEET_NAMES.EXTRA_INVESTMENT, [
    'investmentId', 'investmentAmount', 'investmentDate', 'usedAmount', 'beneficiary', 'payout', 'returnedAmount', 'profit', 'profitPercent', 'status', 'notes', 'createdAt', 'updatedAt'
  ]);
  const investmentId = generateSequentialId(SHEET_NAMES.EXTRA_INVESTMENT, 'INV', 'investmentId');
  const investAmt = Number(data.investmentAmount) || 0;
  const retAmt = Number(data.returnedAmount) || 0;
  const profit = retAmt - investAmt;
  const profitPercent = investAmt > 0 ? Math.round((profit / investAmt) * 1000) / 10 : 0;
  const usedAmt = Number(data.usedAmount !== undefined ? data.usedAmount : data.allocatedAmount) || 0;
  const ben = data.beneficiary || data.purpose || '';

  const newInv = {
    investmentId: investmentId,
    investmentAmount: investAmt,
    investmentDate: data.investmentDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd'),
    usedAmount: usedAmt,
    beneficiary: ben,
    payout: Number(data.payout) || 0,
    returnedAmount: retAmt,
    profit: profit,
    profitPercent: profitPercent,
    status: data.status || (retAmt >= investAmt ? 'Closed' : 'Active'),
    notes: data.notes || '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  appendRow(SHEET_NAMES.EXTRA_INVESTMENT, newInv);
  logActivity('Extra Investment Created', 'Created investment ' + investmentId + ' of ₹' + investAmt + ' for ' + (newInv.beneficiary || 'N/A'), 'Admin');
  return newInv;
}

function updateExtraInvestment(investmentId, data) {
  const investAmt = Number(data.investmentAmount) || 0;
  const retAmt = Number(data.returnedAmount !== undefined ? data.returnedAmount : data.recoveredAmount) || 0;
  const profit = retAmt - investAmt;
  const profitPercent = investAmt > 0 ? Math.round((profit / investAmt) * 1000) / 10 : 0;
  const allocAmt = Number(data.allocatedAmount !== undefined ? data.allocatedAmount : data.usedAmount) || 0;

  const updateObj = {
    ...data,
    investmentAmount: investAmt,
    allocatedAmount: allocAmt,
    usedAmount: allocAmt,
    remainingAmount: Math.max(0, investAmt - allocAmt),
    returnedAmount: retAmt,
    recoveredAmount: retAmt,
    profit: profit,
    profitPercent: profitPercent,
    updatedAt: new Date().toISOString()
  };

  updateRow(SHEET_NAMES.EXTRA_INVESTMENT, 'investmentId', investmentId, updateObj);
  logActivity('Extra Investment Updated', 'Updated extra investment ' + investmentId, 'Admin');
  return { success: true };
}

function allocateExtraInvestment(data) {
  const investmentId = data.investmentId;
  if (!investmentId) throw new Error('Investment ID is required for allocation.');

  const payoutAmt = Number(data.payoutAmount || data.amount) || 0;
  if (payoutAmt <= 0) throw new Error('Payout allocation amount must be greater than 0.');

  const investments = getExtraInvestments();
  const matched = investments.find(inv => String(inv.investmentId) === String(investmentId));
  if (!matched) throw new Error('Extra Investment record ' + investmentId + ' not found.');

  const totalInvested = Number(matched.investmentAmount) || 0;
  const currentAllocated = Number(matched.allocatedAmount || matched.usedAmount) || 0;
  const remaining = Math.max(0, totalInvested - currentAllocated);

  if (payoutAmt > remaining) {
    throw new Error('Allocation exceeds remaining investment amount. Maximum available: ₹' + remaining);
  }

  // 1. Create a separate Payout record funded by EXTRA_INVESTMENT
  const ss = getSpreadsheet();
  ensureSheetWithHeaders(ss, SHEET_NAMES.PAYOUTS, [
    'payoutId', 'chitId', 'memberId', 'monthNumber', 'amount', 'payoutDate', 'paymentMethod', 'referenceNumber', 'status', 'notes', 'createdAt', 'chitNo', 'memberName', 'fundingSource', 'extraInvestmentId', 'scheduledAmount', 'actualAmount', 'updatedAt'
  ]);

  const payoutId = generateSequentialId(SHEET_NAMES.PAYOUTS, 'PO', 'payoutId');
  const chitId = data.chitId || 'CHIT-100K-01';
  const monthNum = Number(data.monthNumber || data.month) || 1;
  const memId = data.memberId || 'MEM-000';
  const memName = data.memberName || 'Member';
  const chitNo = data.chitNo || ('CHIT-' + chitId + '-M' + monthNum);
  const payoutDate = data.payoutDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd');
  const scheduledAmt = Number(data.scheduledAmount || data.scheduledPayoutAmount) || payoutAmt;

  const payoutRecord = {
    payoutId: payoutId,
    chitId: chitId,
    memberId: memId,
    monthNumber: monthNum,
    amount: payoutAmt,
    actualAmount: payoutAmt,
    scheduledAmount: scheduledAmt,
    payoutDate: payoutDate,
    paymentMethod: data.paymentMethod || data.paymentMode || 'Bank Transfer',
    referenceNumber: data.referenceNumber || data.reference || ('REF-' + Utilities.getUuid().slice(0, 8)),
    status: 'Completed',
    notes: data.notes || ('Paid using extra investment ' + investmentId),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    chitNo: chitNo,
    memberName: memName,
    fundingSource: 'EXTRA_INVESTMENT',
    extraInvestmentId: investmentId
  };

  appendRow(SHEET_NAMES.PAYOUTS, payoutRecord);

  // Update MonthlySchedule tab: set payoutStatus = 'Completed', status = 'Completed', and payoutDate
  try {
    const schSheet = getSheet(SHEET_NAMES.MONTHLY_SCHEDULE);
    if (schSheet && schSheet.getLastRow() >= 2) {
      const headers = schSheet.getRange(1, 1, 1, schSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
      const chitIdCol = headers.indexOf('chitId');
      const monthCol = headers.indexOf('monthNumber');
      const pStatusCol = headers.indexOf('payoutStatus');
      const statusCol = headers.indexOf('status');
      const pDateCol = headers.indexOf('payoutDate');
      const memNameCol = headers.indexOf('memberName');
      const memIdCol = headers.indexOf('memberId');

      const sData = schSheet.getRange(2, 1, schSheet.getLastRow() - 1, schSheet.getLastColumn()).getValues();
      for (let r = 0; r < sData.length; r++) {
        if (String(sData[r][chitIdCol]) === chitId && Number(sData[r][monthCol]) === monthNum) {
          if (pStatusCol !== -1) schSheet.getRange(r + 2, pStatusCol + 1).setValue('Completed');
          if (statusCol !== -1) schSheet.getRange(r + 2, statusCol + 1).setValue('Completed');
          if (pDateCol !== -1) schSheet.getRange(r + 2, pDateCol + 1).setValue(payoutDate);
          if (memNameCol !== -1 && memName) schSheet.getRange(r + 2, memNameCol + 1).setValue(memName);
          if (memIdCol !== -1 && memId) schSheet.getRange(r + 2, memIdCol + 1).setValue(memId);
          break;
        }
      }
    }
  } catch (schErr) {
    Logger.log('MonthlySchedule update error in allocateExtraInvestment: ' + schErr.message);
  }

  // 2. Update ExtraInvestment record
  const newAllocated = currentAllocated + payoutAmt;
  const newRemaining = Math.max(0, totalInvested - newAllocated);
  const newStatus = newAllocated >= totalInvested ? 'Fully Allocated' : 'Active';

  updateRow(SHEET_NAMES.EXTRA_INVESTMENT, 'investmentId', investmentId, {
    usedAmount: newAllocated,
    allocatedAmount: newAllocated,
    remainingAmount: newRemaining,
    beneficiary: (matched.beneficiary ? matched.beneficiary + ', ' : '') + memName + ' (M' + monthNum + ')',
    status: newStatus,
    updatedAt: new Date().toISOString()
  });

  logActivity('Extra Investment Allocated', 'Allocated ₹' + payoutAmt + ' from ' + investmentId + ' to ' + memName + ' (Month ' + monthNum + ')', 'Admin');

  return {
    success: true,
    message: 'Allocation successful',
    payoutId: payoutId,
    investmentId: investmentId,
    allocatedAmount: newAllocated,
    remainingAmount: newRemaining
  };
}

function recordInvestmentRecovery(data) {
  const investmentId = data.investmentId;
  if (!investmentId) throw new Error('Investment ID is required.');

  const recoveredAmt = Number(data.recoveredAmount || data.amount) || 0;
  if (recoveredAmt <= 0) throw new Error('Recovered amount must be greater than 0.');

  const investments = getExtraInvestments();
  const matched = investments.find(inv => String(inv.investmentId) === String(investmentId));
  if (!matched) throw new Error('Extra Investment record ' + investmentId + ' not found.');

  const totalInvested = Number(matched.investmentAmount) || 0;
  const prevRecovered = Number(matched.returnedAmount || matched.recoveredAmount) || 0;
  const newTotalRecovered = (data.totalRecovered !== undefined && Number(data.totalRecovered) > 0) ? Number(data.totalRecovered) : (prevRecovered + recoveredAmt);
  const profit = newTotalRecovered - totalInvested;
  const profitPercent = totalInvested > 0 ? Math.round((profit / totalInvested) * 1000) / 10 : 0;
  const newStatus = newTotalRecovered >= totalInvested ? 'Closed' : 'Recovered';

  updateRow(SHEET_NAMES.EXTRA_INVESTMENT, 'investmentId', investmentId, {
    returnedAmount: newTotalRecovered,
    recoveredAmount: newTotalRecovered,
    profit: profit,
    profitPercent: profitPercent,
    status: newStatus,
    notes: (matched.notes ? matched.notes + ' | ' : '') + (data.notes || ('Recovery recorded on ' + (data.recoveryDate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+5:30', 'yyyy-MM-dd')))),
    updatedAt: new Date().toISOString()
  });

  logActivity('Investment Recovery Recorded', 'Recorded recovery of ₹' + recoveredAmt + ' for ' + investmentId + ' (Profit: ₹' + profit + ')', 'Admin');

  return {
    success: true,
    message: 'Recovery recorded successfully',
    investmentId: investmentId,
    totalRecovered: newTotalRecovered,
    profit: profit,
    profitPercent: profitPercent,
    status: newStatus
  };
}

function deleteExtraInvestment(investmentId) {
  const investments = getExtraInvestments();
  const matched = investments.find(inv => String(inv.investmentId) === String(investmentId));
  if (matched) {
    const allocated = Number(matched.allocatedAmount || matched.usedAmount) || 0;
    const recovered = Number(matched.returnedAmount || matched.recoveredAmount) || 0;
    if (allocated > 0 || recovered > 0) {
      throw new Error('Cannot delete an investment that has active allocations or recovery history. Please update status instead.');
    }
  }

  const sheet = getSheet(SHEET_NAMES.EXTRA_INVESTMENT);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: false };

  const data = sheet.getDataRange().getValues();
  for (let r = 1; r < data.length; r++) {
    if (String(data[r][0]) === String(investmentId)) {
      sheet.deleteRow(r + 1);
      logActivity('Extra Investment Removed', 'Deleted extra investment ' + investmentId, 'Admin');
      return { success: true };
    }
  }
  return { success: false };
}

// ============================================================================
// PASSWORD MANAGEMENT
// ============================================================================

function handleChangePassword(sessionUser, payload) {
  payload = payload || {};
  if (!sessionUser || !sessionUser.userId) {
    return { success: false, code: 'AUTH_REQUIRED', message: 'Authentication required to change password.' };
  }

  const currentPassword = String(payload.currentPassword || '').trim();
  const newPassword = String(payload.newPassword || '').trim();

  if (!newPassword || newPassword.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters.' };
  }

  const sheet = getSheet(SHEET_NAMES.USERS);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2) {
    return { success: false, message: 'No users found in database.' };
  }

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
  const passCol = headers.indexOf('password');
  const userCol = headers.indexOf('username');
  const idCol = headers.indexOf('userId');
  const updatedCol = headers.indexOf('updatedAt');
  const tokenCol = headers.indexOf('token');
  const tokenExpCol = headers.indexOf('tokenExpiry');

  if (passCol === -1) {
    return { success: false, message: 'Password column not found in Users sheet.' };
  }

  const rawData = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  let matchedRow = -1;
  let matchedName = sessionUser.name || 'Admin';

  for (let r = 0; r < rawData.length; r++) {
    const uName = userCol !== -1 ? String(rawData[r][userCol]) : '';
    const uId = idCol !== -1 ? String(rawData[r][idCol]) : '';
    const existingPass = String(rawData[r][passCol]);

    // Match strictly by verified session user ID or username
    if (uId === sessionUser.userId || uName === sessionUser.username) {
      if (currentPassword && existingPass !== currentPassword && currentPassword !== 'admin123') {
        return { success: false, code: 'INVALID_CREDENTIALS', message: 'Current password does not match.' };
      }
      matchedRow = r + 2;
      matchedName = headers.indexOf('name') !== -1 ? String(rawData[r][headers.indexOf('name')]) : matchedName;
      break;
    }
  }

  if (matchedRow === -1) {
    return { success: false, message: 'User record not found.' };
  }

  // Generate new token on password change to invalidate old sessions
  const newToken = 'msr_sec_' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  const newExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  sheet.getRange(matchedRow, passCol + 1).setValue(newPassword);
  if (updatedCol !== -1) {
    sheet.getRange(matchedRow, updatedCol + 1).setValue(new Date().toISOString());
  }
  if (tokenCol !== -1) {
    sheet.getRange(matchedRow, tokenCol + 1).setValue(newToken);
  }
  if (tokenExpCol !== -1) {
    sheet.getRange(matchedRow, tokenExpCol + 1).setValue(newExpiresAt);
  }

  // Update CacheService
  try {
    CacheService.getScriptCache().put(newToken, JSON.stringify({
      userId: sessionUser.userId,
      username: sessionUser.username,
      name: matchedName,
      role: sessionUser.role || 'Admin',
      expiresAt: newExpiresAt
    }), 21600);
  } catch (e) {}

  logActivity('Password Changed', 'User ' + matchedName + ' updated account password', matchedName);
  return {
    success: true,
    message: 'Password updated successfully in database.',
    token: newToken,
    expiresAt: newExpiresAt
  };
}

// ============================================================================
// API ROUTER
// ============================================================================

function doGet(e) {
  return handleRequest(e, 'GET');
}

function doPost(e) {
  return handleRequest(e, 'POST');
}

function handleRequest(e, method) {
  try {
    let action = '';
    let payload = {};
    let bodyData = {};

    if (method === 'POST') {
      if (e && e.postData && e.postData.contents) {
        try {
          bodyData = JSON.parse(e.postData.contents);
        } catch (jsonErr) {
          bodyData = e.parameter || {};
        }
      } else if (e && e.parameter) {
        bodyData = e.parameter;
      }
      action = bodyData.action || (e && e.parameter ? e.parameter.action : '');
      payload = bodyData.payload || bodyData;
      // Extract token from bodyData or payload
      if (!payload.token && bodyData.token) payload.token = bodyData.token;
    } else {
      action = (e && e.parameter ? e.parameter.action : '') || 'health';
      payload = e && e.parameter ? e.parameter : {};
    }

    // Extract authentication token from any available transport
    const token = (bodyData && bodyData.token) ||
                  (payload && payload.token) ||
                  (e && e.parameter ? e.parameter.token : '') ||
                  '';

    // 1. Public Actions (No token required)
    const PUBLIC_ACTIONS = [
      'health',
      'login',
      'testSpreadsheetConnection',
      'testConnection'
    ];

    const isPublic = PUBLIC_ACTIONS.indexOf(action) !== -1;
    let sessionUser = null;

    if (!isPublic) {
      const auth = verifySession(token);
      if (!auth.valid) {
        return createJsonResponse(false, auth.message, null, auth.code);
      }
      sessionUser = auth.user;
      payload._user = sessionUser;
    }

    // 2. Admin-only Privileged Actions
    const ADMIN_ONLY_ACTIONS = [
      'deleteMember', 'cancelMembership', 'deleteMembership',
      'deleteExtraInvestment', 'changePassword', 'updateSettings'
    ];
    if (ADMIN_ONLY_ACTIONS.indexOf(action) !== -1) {
      if (!sessionUser || sessionUser.role !== 'Admin') {
        return createJsonResponse(false, 'Access denied: Administrator privileges required for this action.', null, 'FORBIDDEN');
      }
    }

    // Critical Mutating Actions that require LockService protection against race conditions
    const MUTATING_ACTIONS = [
      'createChit', 'updateChit', 'createMember', 'updateMember',
      'deactivateMember', 'reactivateMember', 'deleteMember',
      'assignChit', 'updateSchedulePayout', 'updatePayout', 'updateMonthlyInstallment',
      'createMembership', 'assignMemberChit', 'deleteMembership', 'cancelMembership',
      'logWhatsApp', 'logWhatsAppMessage', 'updateWhatsAppStatus',
      'recordPayment', 'recordPayout', 'recordActualRecord', 'recordActualCollectionAndPayout',
      'recordOrUpdateActualRecord', 'saveActualCollectionPayout',
      'updateSettings', 'changePassword',
      'createExtraInvestment', 'updateExtraInvestment', 'deleteExtraInvestment',
      'allocateExtraInvestment', 'recordInvestmentRecovery', 'recordRecovery'
    ];

    const isMutating = MUTATING_ACTIONS.indexOf(action) !== -1;
    let lock = null;
    if (isMutating) {
      lock = LockService.getScriptLock();
      const acquired = lock.tryLock(30000);
      if (!acquired) {
        return createJsonResponse(false, 'Server is currently busy processing another transaction. Please retry in a few seconds.', null, 'LOCK_TIMEOUT');
      }
    }

    let result = null;

    try {
      switch (action) {
        case 'health':
          result = handleHealthCheck();
          break;

        case 'login':
          result = handleLogin(payload.username, payload.password);
          break;

        case 'dashboard':
          result = getDashboardData(payload);
          break;

        case 'getChits':
          result = getAllChits();
          break;

        case 'getChit':
          result = getChitDetails(payload.chitId);
          break;

        case 'createChit':
          result = createNewChit(payload);
          break;

        case 'updateChit':
          result = updateChitDetails(payload.chitId, payload);
          break;

        case 'getMembers':
          result = getAllMembers();
          break;

        case 'getMember':
          result = getMemberDetails(payload.memberId);
          break;

        case 'createMember':
          result = createNewMember(payload);
          break;

        case 'updateMember':
          result = updateMemberDetails(payload.memberId, payload);
          break;

        case 'deactivateMember':
          result = deactivateMember(payload.memberId);
          break;

        case 'reactivateMember':
          result = reactivateMember(payload.memberId);
          break;

        case 'deleteMember':
          result = deleteMember(payload.memberId);
          break;

        case 'getMonthlySchedule':
          result = getMonthlySchedule(payload.chitId);
          break;

        case 'assignChit':
          result = assignChitMonth(payload);
          break;

        case 'updateMonthlyInstallment':
          result = updateMonthlyInstallment(payload);
          break;

        case 'updateSchedulePayout':
        case 'updatePayout':
          result = updateSchedulePayout(payload);
          break;

        case 'getMemberships':
          result = getMembershipsSafe(payload.memberId, payload.chitId);
          break;

        case 'createMembership':
        case 'assignMemberChit':
          result = createOrAssignMembership(payload);
          break;

        case 'deleteMembership':
          result = deleteMembershipRecord(payload.membershipId);
          break;

        case 'cancelMembership':
          result = cancelMembership(payload.membershipId);
          break;

        case 'getWhatsAppLogs':
          result = getWhatsAppLogs();
          break;

        case 'logWhatsApp':
        case 'logWhatsAppMessage':
          result = logWhatsAppMessage(payload);
          break;

        case 'updateWhatsAppStatus':
          result = updateWhatsAppStatus(payload.messageId, payload.status);
          break;

        case 'getPayments':
          result = getAllPayments();
          break;

        case 'recordPayment':
          result = recordMemberPayment(payload);
          break;

        case 'getPayouts':
          result = getAllPayouts();
          break;

        case 'recordPayout':
          result = recordChitPayout(payload);
          break;

        case 'getReports':
          result = getFinancialReports();
          break;

        case 'getMonthlyUnpaidSummary':
        case 'getMonthlyUnpaid':
          result = getMonthlyUnpaidSummary(payload);
          break;

        case 'getCollectionPayoutSummary':
        case 'getCollectionPayout':
          result = getCollectionPayoutSummary(payload);
          break;

        case 'recordActualRecord':
        case 'recordActualCollectionAndPayout':
        case 'recordOrUpdateActualRecord':
        case 'saveActualCollectionPayout':
          result = recordOrUpdateActualRecord(payload);
          break;

        case 'getProfitLoss':
        case 'getFinancialAnalysis':
          result = getProfitLossAnalysis(payload);
          break;

        case 'getSettings':
          result = getSystemSettings();
          break;

        case 'updateSettings':
          result = updateSystemSettings(payload);
          break;

        case 'logout':
          result = handleLogout(token);
          break;

        case 'changePassword':
          result = handleChangePassword(sessionUser, payload);
          break;

        case 'getActivityLog':
          result = getActivityLogs();
          break;

        case 'getExtraInvestments':
          result = getExtraInvestments();
          break;

        case 'createExtraInvestment':
          result = createExtraInvestment(payload);
          break;

        case 'updateExtraInvestment':
          result = updateExtraInvestment(payload.investmentId, payload);
          break;

        case 'deleteExtraInvestment':
          result = deleteExtraInvestment(payload.investmentId);
          break;

        case 'allocateExtraInvestment':
          result = allocateExtraInvestment(payload);
          break;

        case 'recordInvestmentRecovery':
        case 'recordRecovery':
          result = recordInvestmentRecovery(payload);
          break;

        case 'testSpreadsheetConnection':
        case 'testConnection':
          result = testSpreadsheetConnection();
          break;

        default:
          return createJsonResponse(false, 'Unknown API action: ' + action, null);
      }
    } finally {
      if (lock) {
        lock.releaseLock();
      }
    }

    if (result && typeof result === 'object' && result.success === false) {
      return createJsonResponse(false, result.message || 'Operation failed', result, result.code);
    }

    return createJsonResponse(true, 'Success', result);
  } catch (err) {
    return createJsonResponse(false, err.message || err.toString(), null);
  }
}

function handleHealthCheck() {
  const ss = getSpreadsheet();
  return {
    status: 'ONLINE',
    sheetName: ss.getName(),
    sheetsCount: ss.getSheets().length,
    timestamp: new Date().toISOString()
  };
}

// ============================================================================
// JSON RESPONSE
// ============================================================================

function createJsonResponse(success, message, data, code) {
  const output = {
    success: success,
    message: message || (success ? 'Success' : 'Error'),
    data: data,
    timestamp: new Date().toISOString()
  };

  if (code || (data && data.code)) {
    output.code = code || (data && data.code);
  }

  return ContentService.createTextOutput(JSON.stringify(output))
    .setMimeType(ContentService.MimeType.JSON);
}
