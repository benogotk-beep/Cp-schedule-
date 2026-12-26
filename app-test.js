/**
* 🔮 分店智能排班系統 V12.3-三店測試版 - 核心邏輯引擎 (app-test.js)
* 三間店：F79A（常規 3 師傅）、G2（常規 6 師傅 + 1 學徒）、G38A（常規 6 師傅 + 1 學徒）
* 舊五店資料會喺載入時自動遷移，唔會令頁面空白。
*/

// ==================== 1. 全域狀態管理與預設資料 ====================
window.state = {
employees: [],
currentYear: 2026,
currentMonth: 5,
currentDay: 1,
holidays: {},
overrides: {},
notes: {},
pendingApprovals: {},
bookings: [],
currentRole: 'none', // 'none' | 'employee' | 'manager'
localHolidaysDraft: {},
settings: {
webTitle: "分店智能排班系統 V12.3-三店測試版",
lockDay: 26,
maxFtLeave: 4,
maxPtLeave: 10,
limitLow: 12, // 告急線：美甲師 <= 12 人
limitHigh: 15, // 充沛線：美甲師 >= 15 人（即三店常規總數）
passEmployee: "", // 無寫死預設密碼；由雲端設定或首次設定流程提供
passManager: ""
}
};

window.isCloudMode = false;
window.database = null;

// ============================================================
// 🧪 測試版資料隔離：所有 Firebase 路徑同 localStorage key 都加呢個前綴，
// 同正式版（v8_）完全分開，測試唔會讀寫正式排班資料。
// 【正式上架時】將下面一行改做 'v8_'，並將檔案改名做 index.html/app.js/style.css、
// 更新 test.html 入面兩個引用、移除測試橫額，即可連返正式資料。
const DB_PREFIX = 'v12test_';
window.DB_PREFIX = DB_PREFIX;
// ============================================================

// 三間店與常規人手
const ALL_SHOPS = ['F79A', 'G2', 'G38A'];
const SHOP_TECH_TARGETS = { F79A: 3, G2: 6, G38A: 6}; // 常規師傅人數（合共 15）
const SHOP_APPRENTICE_TARGETS = { F79A: 0, G2: 1, G38A: 1}; // 常規學徒人數
const SHOP_MIN_SLOTS = { F79A: 4, G2: 8, G38A: 8}; // 每店最少顯示格數（常規 + 1 後備格畀手動微調）
const SHOP_HEADER_COLORS = { F79A: '#4f46e5', G2: '#0d9488', G38A: '#d97706'};
const DEFAULT_WEB_TITLE = "分店智能排班系統 V12.3-三店測試版";
const OLD_DEFAULT_WEB_TITLES = ["分店智能排班系統 V11.5-Ultimate Pro", "分店智能排班系統 V12.0-三店版", "分店智能排班系統 V12.1-三店版", "分店智能排班系統 V12.1-三店測試版"];

// 舊店名 -> 新店名（只喺呢度出現舊名，用作資料遷移）
const SHOP_NAME_MIGRATION = {
'F79': 'F79A',
'F79A': 'F79A',
'GK3': 'G2',
'GK3A': 'G2',
'G2': 'G2',
'G38': 'G38A',
'G38A': 'G38A',
'G19B': 'G38A'
};
// 合併舊手動微調時，每間新店按呢個次序收集舊格（新名優先，其次被歸納嘅舊店）
const SHOP_MERGE_SOURCES = {
F79A: ['F79A', 'F79'],
G2: ['G2', 'GK3A', 'GK3'],
G38A: ['G38A', 'G38', 'G19B']
};

// 預設員工名單（店舖已按三店遷移；密碼留空，唔再用工號做預設密碼，須由管理員喺設定頁設定）
const defaultEmployeesList = [
{ id: "101", name: "阿平", role: "Full-time", p_shops: "G2, G38A, F79A", times: "12:00, 13:00", password: ""},
{ id: "102", name: "RUBY", role: "Part-time", p_shops: "G2, G38A", times: "11:00, 18:00", password: ""},
{ id: "103", name: "如意", role: "Full-time", p_shops: "F79A, G38A", times: "12:00", password: ""},
{ id: "104", name: "影", role: "Full-time", p_shops: "F79A, G38A", times: "13:00, 14:00", password: ""},
{ id: "105", name: "慧嫻", role: "Full-time", p_shops: "F79A, G38A", times: "13:00", password: ""},
{ id: "106", name: "二妹", role: "Full-time", p_shops: "G2, G38A", times: "12:00, 11:00, 13:00", password: ""},
{ id: "107", name: "TT", role: "Part-time", p_shops: "G38A", times: "10:30, 11:00", password: ""},
{ id: "108", name: "Cici", role: "Full-time", p_shops: "G38A", times: "11:00, 12:00, 10:30", password: ""},
{ id: "109", name: "珍", role: "Full-time", p_shops: "G2, G38A", times: "11:00, 12:00, 13:00", password: ""},
{ id: "110", name: "Jackie", role: "Part-time", p_shops: "G38A", times: "13:00, 14:00", password: ""},
{ id: "111", name: "澄澄", role: "Full-time", p_shops: "G2, G38A", times: "11:00", password: ""},
{ id: "112", name: "ALICE", role: "Full-time", p_shops: "G2, G38A", times: "12:00, 13:00", password: ""},
{ id: "113", name: "阿璇", role: "Full-time", p_shops: "G2, G38A, F79A", times: "13:00, 12:00", password: ""},
{ id: "114", name: "Mandy婷", role: "Full-time", p_shops: "G2, G38A, F79A", times: "12:00, 11:00, 13:00", password: ""},
{ id: "115", name: "妙妙", role: "Part-time", p_shops: "G2, F79A, G38A", times: "13:00, 12:00", password: ""},
{ id: "116", name: "葉子", role: "Full-time", p_shops: "G2, G38A", times: "12:00, 13:00", password: ""},
{ id: "117", name: "Lucia", role: "Full-time", p_shops: "G2, G38A, F79A", times: "13:00, 12:00", password: ""},
{ id: "118", name: "AMY", role: "Full-time", p_shops: "G2, G38A", times: "13:00, 12:00", password: ""},
{ id: "119", name: "小茹", role: "學徒", p_shops: "G2, G38A, F79A", times: "13:00", password: ""},
{ id: "120", name: "文君", role: "學徒", p_shops: "G2, G38A", times: "11:00, 12:00, 13:00", password: ""}
];

// ==================== 2. 舊五店資料遷移 ====================
function migrateShopName(name) {
const key = String(name || '').trim().toUpperCase();
return SHOP_NAME_MIGRATION[key] || null;
}

// 將 p_shops 字串遷移到三店，去重並保留原本優先次序
function migratePShops(pShops) {
const seen = {};
const result = [];
String(pShops || '').split(',').forEach(part => {
const mapped = migrateShopName(part);
if (mapped &&!seen[mapped]) {
seen[mapped] = true;
result.push(mapped);
}
});
return result.join(', ');
}

// 員工可去店舖（已遷移、按優先次序）；無登記時預設 G2，避免排唔到人
const eligibleShopsCache = new WeakMap();
function eligibleShops(emp) {
if (emp && typeof emp === 'object') {
const cached = eligibleShopsCache.get(emp);
if (cached && cached.raw === emp.p_shops) return cached.list;
const list = migratePShops(emp.p_shops).split(',').map(s => s.trim()).filter(Boolean);
const result = list.length ? list : ['G2'];
eligibleShopsCache.set(emp, { raw: emp.p_shops, list: result });
return result;
}
const list = migratePShops(emp && emp.p_shops).split(',').map(s => s.trim()).filter(Boolean);
return list.length? list: ['G2'];
}


// 姓名正規化：去頭尾空白、合併中間多餘空白（資料以姓名做 key，唔統一會出現幽靈員工）
function normalizeName(name) {
return String(name === undefined || name === null ? '' : name).trim().replace(/\s+/g, ' ');
}
function normalizeRole(role) {
const r = String(role || '').trim();
if (r === '學徒' || /^apprentice$/i.test(r)) return '學徒';
if (/^part[-\s]?time$/i.test(r) || r === '兼職') return 'Part-time';
return 'Full-time';
}
// 放假日正規化：Firebase 可能將陣列存成物件、日子可能係字串/重複/超出範圍，統一成排序整數陣列
function normalizeDayList(days) {
let arr = [];
if (Array.isArray(days)) arr = days;
else if (days && typeof days === 'object') arr = Object.values(days);
const seen = {};
const out = [];
arr.forEach(d => {
const n = parseInt(d, 10);
if (n >= 1 && n <= 31 && !seen[n]) { seen[n] = true; out.push(n); }
});
return out.sort((a, b) => a - b);
}
function normalizeHolidays(holidays) {
const out = {};
if (!holidays || typeof holidays !== 'object') return out;
Object.keys(holidays).forEach(name => {
const key = normalizeName(name);
if (key) out[key] = normalizeDayList(holidays[name]);
});
return out;
}
function normalizeNotes(notes) {
const out = {};
if (!notes || typeof notes !== 'object') return out;
Object.keys(notes).forEach(name => {
const key = normalizeName(name);
if (key && notes[name] && typeof notes[name] === 'object') out[key] = Object.assign({}, notes[name]);
});
return out;
}
// 設定數字：0 係有效值，唔可以俾 || 預設值食咗
function settingNumber(value, fallback) {
const n = Number(value);
return (value !== '' && value !== null && value !== undefined && isFinite(n)) ? n : fallback;
}
function isManagerRole() { return window.state && window.state.currentRole === 'manager'; }
function requireManager(actionLabel) {
if (isManagerRole()) return true;
if (typeof window.showSafeAlert === 'function') window.showSafeAlert('🔒 權限不足', '只有管理員可以' + (actionLabel || '進行此操作') + '。', '⚠️');
return false;
}

function migrateEmployees(list) {
if (!Array.isArray(list)) return [];
const seenNames = {};
const result = [];
list.forEach(e => {
if (!e || !normalizeName(e.name)) return;
const name = normalizeName(e.name);
// 重複姓名會令排班/放假以姓名做 key 嘅資料互相覆蓋，只保留第一個並警告
if (seenNames[name]) { console.warn('員工名單有重複姓名「' + name + '」，已忽略後來嘅一筆，請喺員工管理修正。'); return; }
seenNames[name] = true;
result.push(Object.assign({}, e, {
id: String(e.id === undefined || e.id === null ? '' : e.id).trim(),
name,
role: normalizeRole(e.role),
p_shops: migratePShops(e.p_shops),
times: normalizeTimesString(e.times),
password: (e.password === undefined || e.password === null)? '': String(e.password)
}));
});
return result;
}
// 班次時間字串正規化：接受 10、10:30、10：30，剔除無效時間，去重並保留優先次序
function normalizeTimesString(times) {
const seen = {};
const out = [];
String(times || '').split(/[,，、]/).forEach(part => {
const t = part.trim().replace('：', ':');
const m = t.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
if (!m) return;
const h = parseInt(m[1], 10);
const min = m[2] === undefined ? 0 : parseInt(m[2], 10);
if (h > 23 || min > 59) return;
const formatted = h + ':' + (min < 10 ? '0' + min : min);
if (!seen[formatted]) { seen[formatted] = true; out.push(formatted); }
});
return out.join(', ');
}

// 合併一日嘅舊手動微調到三店：收集所有有人嘅格，擴充格數，唔會跌人
function migrateDayOverride(dayReport) {
const migrated = { F79A: [], G2: [], G38A: []};
if (!dayReport || typeof dayReport!== 'object') return padReportSlots(migrated);
const handledKeys = {};
const seenPeople = {};
const pushSlot = (shop, slot) => {
const name = normalizeName(slot && slot.name);
if (!name || seenPeople[name]) return; // 同一人唔可以同時出現喺兩間店/兩格
seenPeople[name] = true;
migrated[shop].push({ name, time: slot.time || '' });
};
ALL_SHOPS.forEach(shop => {
(SHOP_MERGE_SOURCES[shop] || [shop]).forEach(src => {
handledKeys[src] = true;
const slots = Array.isArray(dayReport[src]) ? dayReport[src] : Object.values(dayReport[src] || {});
slots.forEach(slot => pushSlot(shop, slot));
});
});
// 未知舊店名：有人嘅格唔好跌，暫放 G2 並喺 console 提示
Object.keys(dayReport).forEach(key => {
if (handledKeys[key]) return;
const unknownSlots = Array.isArray(dayReport[key]) ? dayReport[key] : Object.values(dayReport[key] || {});
unknownSlots.forEach(slot => {
if (slot && normalizeName(slot.name)) {
console.warn('未知店名「' + key + '」嘅手動微調格已暫放 G2：' + normalizeName(slot.name));
pushSlot('G2', slot);
}
});
});
return padReportSlots(migrated);
}

function migrateOverrides(overrides) {
const result = {};
if (!overrides || typeof overrides!== 'object') return result;
Object.keys(overrides).forEach(dayKey => {
result[dayKey] = migrateDayOverride(overrides[dayKey]);
});
return result;
}

function migrateSettings(settings) {
const merged = Object.assign({}, window.state.settings, settings || {});
// 只取代舊版預設標題；管理員自訂標題保留
if (OLD_DEFAULT_WEB_TITLES.includes(merged.webTitle)) merged.webTitle = DEFAULT_WEB_TITLE;
if (!merged.webTitle) merged.webTitle = DEFAULT_WEB_TITLE;
merged.passEmployee = merged.passEmployee? String(merged.passEmployee): '';
merged.passManager = merged.passManager? String(merged.passManager): '';
merged.lockDay = Math.min(31, Math.max(1, Math.round(settingNumber(merged.lockDay, 26))));
merged.maxFtLeave = Math.max(0, Math.round(settingNumber(merged.maxFtLeave, 4)));
merged.maxPtLeave = Math.max(0, Math.round(settingNumber(merged.maxPtLeave, 10)));
merged.limitLow = Math.max(0, Math.round(settingNumber(merged.limitLow, 12)));
merged.limitHigh = Math.max(0, Math.round(settingNumber(merged.limitHigh, 15)));
if (merged.limitHigh <= merged.limitLow) merged.limitHigh = merged.limitLow + 1;
return merged;
}

function padReportSlots(report) {
ALL_SHOPS.forEach(shop => {
if (!Array.isArray(report[shop])) report[shop] = [];
while (report[shop].length < SHOP_MIN_SLOTS[shop]) {
report[shop].push({ name: '', time: ''});
}
});
return report;
}

function escapeHtml(value) {
return String(value === undefined || value === null? '': value)
.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function currentMonthKey() {
return `${window.state.currentYear}-${window.state.currentMonth < 10? '0' + window.state.currentMonth: window.state.currentMonth}`;
}

// 儲存系統設定（雲端或本地）；首次設定管理員密碼同設定頁共用
window.persistSystemSettings = function() {
if (window.isCloudMode && window.database) {
return window.database.ref(DB_PREFIX + 'settings').set(window.state.settings);
}
try { localStorage.setItem(DB_PREFIX + 'settings', JSON.stringify(window.state.settings));} catch (e) { /* 本地儲存不可用時忽略 */}
return Promise.resolve();
};

// ==================== 3. Firebase 初始化與數據閘 ====================
let empRef, holRef, ovrRef, appRef, noteRef, cfgRef, bookRef;
let cloudLoads = { emp: false, hol: false, ovr: false, note: false, cfg: false};
let listenersMonthKey = null;
let holidaysDraftDirty = false;
window.markHolidaysDraftDirty = function() { holidaysDraftDirty = true; };
window.clearHolidaysDraftDirty = function() { holidaysDraftDirty = false; };
window.isSettingsLoaded = function() { return !!cloudLoads.cfg; };
// V12.3.1 設定載入狀態機：pending / loaded（有設定）/ empty（確認未設定）/ error / timeout
// 以前所有 listener 都無 error callback：讀取被拒（例如 Firebase Rules 未開放 v12test_*）
// 或者網絡失敗時，cloudLoads.cfg 永遠唔會變 true，首次設定就無限卡喺「正在載入設定」。
window.settingsLoadState = 'pending';
window.settingsLoadError = '';
let settingsLoadTimer = null;
function armSettingsLoadTimeout() {
    if (settingsLoadTimer) clearTimeout(settingsLoadTimer);
    settingsLoadTimer = setTimeout(function() {
        if (!cloudLoads.cfg && window.settingsLoadState === 'pending') {
            window.settingsLoadState = 'timeout';
            console.warn('雲端設定載入逾時（8 秒未有回應）');
        }
    }, 8000);
}
function onCloudReadError(label) {
    return function(err) {
        console.error('雲端讀取失敗（' + label + '）：', err && err.message ? err.message : err);
        const ind = document.getElementById('cloud-indicator');
        if (ind) { ind.className = 'cloud-status status-offline'; ind.innerText = '⚠️ 測試版雲端讀取被拒／失敗（' + label + '），請檢查 Firebase Rules 是否開放 v12test_* 路徑'; }
    };
}

function initFirebaseConnection() {
if (typeof firebase!== 'undefined') {
try {
if (!firebase.apps.length) {
firebase.initializeApp({
apiKey: "AIzaSyCsfaqMDLYAxXMW5ivDHAgJEwnFA5MuvqM",
authDomain: "cp-schedule.firebaseapp.com",
databaseURL: "https://cp-schedule-default-rtdb.firebaseio.com/",
projectId: "cp-schedule",
storageBucket: "cp-schedule.firebasestorage.app",
messagingSenderId: "136891249500",
appId: "1:136891249500:web:f3278b3ce642dc8d454799"
});
}
window.database = firebase.database();

window.database.ref(".info/connected").on("value", function(snap) {
const ind = document.getElementById('cloud-indicator');
if (snap.val() === true) {
window.isCloudMode = true;
if (ind) {
ind.className = "cloud-status status-online";
ind.innerText = "🧪 測試版雲端連線成功（測試資料，與正式版分開）";
}
handleDateContextChange();
} else {
window.isCloudMode = false;
if (ind) {
ind.className = "cloud-status status-offline";
ind.innerText = "🧪 測試版離線模式（本地測試資料）";
}
}
});
} catch (e) {
console.error("Firebase 初始化失敗：", e);
loadLocalFallbackContext();
}
} else {
loadLocalFallbackContext();
}
}

function setupFirebaseListeners() {
if (!window.database ||!window.isCloudMode) return;
const monthKey = currentMonthKey();
// 同一個月重複呼叫（例如斷線重連）唔好重複註冊 listener，亦唔好清走現有資料
if (listenersMonthKey === monthKey && empRef) return;
const switchingMonth = listenersMonthKey !== null && listenersMonthKey !== monthKey;
listenersMonthKey = monthKey;
cloudLoads = { emp: false, hol: false, ovr: false, note: false, cfg: false};
if (switchingMonth) {
    // 切換月份：先清走上個月嘅放假/微調/備註/審批，避免新資料未到之前顯示舊月份資料
    window.state.holidays = {};
    window.state.localHolidaysDraft = {};
    window.state.overrides = {};
    window.state.notes = {};
    window.state.pendingApprovals = {};
    window.state.bookings = [];
    holidaysDraftDirty = false;
}
const isStale = () => listenersMonthKey !== monthKey;

if (empRef) empRef.off();
if (holRef) holRef.off();
if (ovrRef) ovrRef.off();
if (appRef) appRef.off();
if (noteRef) noteRef.off();
if (cfgRef) cfgRef.off();
if (bookRef) bookRef.off();

empRef = window.database.ref(DB_PREFIX + 'employees');
empRef.on('value', (snapshot) => {
if (isStale()) return;
if (snapshot.exists()) {
const val = snapshot.val();
const list = Array.isArray(val)? val: Object.values(val || {});
if (list.length > 0) {
window.state.employees = migrateEmployees(list);
} else {
// 雲端有節點但係空：唔好用預設名單覆蓋，避免誤刪後再被寫死資料蓋住
console.warn('雲端員工名單為空，已保留空名單，唔會自動寫入預設名單。');
window.state.employees = [];
}
} else {
window.state.employees = migrateEmployees(JSON.parse(JSON.stringify(defaultEmployeesList)));
window.database.ref(DB_PREFIX + 'employees').set(window.state.employees);
}
cloudLoads.emp = true;
triggerSafeUIRender();
}, onCloudReadError('employees'));

holRef = window.database.ref(`${DB_PREFIX}holidays/${monthKey}`);
holRef.on('value', (snapshot) => {
if (isStale()) return;
window.state.holidays = normalizeHolidays(snapshot.exists()? snapshot.val(): {});
// 有未儲存嘅草稿修改時，唔好俾雲端更新覆蓋草稿
if (!holidaysDraftDirty) {
window.state.localHolidaysDraft = JSON.parse(JSON.stringify(window.state.holidays));
}
cloudLoads.hol = true;
triggerSafeUIRender();
}, onCloudReadError('holidays'));

ovrRef = window.database.ref(`${DB_PREFIX}overrides/${monthKey}`);
ovrRef.on('value', (snapshot) => {
if (isStale()) return;
window.state.overrides = migrateOverrides(snapshot.exists()? snapshot.val(): {});
cloudLoads.ovr = true;
triggerSafeUIRender();
}, onCloudReadError('overrides'));

noteRef = window.database.ref(`${DB_PREFIX}special_notes/${monthKey}`);
noteRef.on('value', (snapshot) => {
if (isStale()) return;
window.state.notes = normalizeNotes(snapshot.exists()? snapshot.val(): {});
cloudLoads.note = true;
triggerSafeUIRender();
}, onCloudReadError('special_notes'));

cfgRef = window.database.ref(DB_PREFIX + 'settings');
armSettingsLoadTimeout();
cfgRef.on('value', (snapshot) => {
if (isStale()) return;
if (settingsLoadTimer) { clearTimeout(settingsLoadTimer); settingsLoadTimer = null; }
if (snapshot.exists()) {
window.state.settings = migrateSettings(snapshot.val());
window.settingsLoadState = 'loaded';
} else {
window.settingsLoadState = 'empty'; // 已確認雲端未有設定，可以安全做首次設定
}
window.settingsLoadError = '';
cloudLoads.cfg = true;
triggerSafeUIRender();
}, (err) => {
if (isStale()) return;
if (settingsLoadTimer) { clearTimeout(settingsLoadTimer); settingsLoadTimer = null; }
window.settingsLoadState = 'error';
window.settingsLoadError = (err && err.message) ? err.message : String(err || 'unknown');
onCloudReadError('settings')(err);
});

bookRef = window.database.ref(`${DB_PREFIX}bookings/${monthKey}`);
bookRef.on('value', (snapshot) => {
if (isStale()) return;
window.state.bookings = window.CPShared ? window.CPShared.flattenBookings(snapshot.exists()? snapshot.val(): {}, monthKey) : [];
renderBookingIndicator();
}, onCloudReadError('bookings'));

appRef = window.database.ref(`${DB_PREFIX}pending_approvals/${monthKey}`);
appRef.on('value', (snapshot) => {
if (isStale()) return;
window.state.pendingApprovals = snapshot.exists()? (snapshot.val() || {}): {};
if (typeof window.renderPendingApprovalsBox === 'function') {
window.renderPendingApprovalsBox();
}
}, onCloudReadError('pending_approvals'));
}

function activeTabId() {
    const tabs = ['tab-schedule', 'tab-my-month', 'tab-analysis', 'tab-employees', 'tab-holidays', 'tab-approval-center', 'tab-settings'];
    for (const id of tabs) {
        const el = document.getElementById(id);
        if (el && el.style && el.style.display && el.style.display !== 'none') return id;
    }
    return 'tab-schedule';
}
function focusInside(elementId) {
    const el = document.getElementById(elementId);
    return !!(el && document.activeElement && el.contains && el.contains(document.activeElement));
}

function triggerSafeUIRender() {
window.state = window.state || {};
window.state.holidays = window.state.holidays || {};
window.state.localHolidaysDraft = window.state.localHolidaysDraft || {};
window.state.employees = window.state.employees || [];

if (typeof initYearMonthDropdowns === 'function') {
initYearMonthDropdowns();
}

const isCloudReady = typeof cloudLoads === 'undefined' ||
(cloudLoads.emp && cloudLoads.hol && cloudLoads.ovr && cloudLoads.note && cloudLoads.cfg);

if (isCloudReady) {
(window.state.employees || []).forEach(e => {
if (e && e.name) {
if (!window.state.holidays[e.name]) window.state.holidays[e.name] = [];
if (!window.state.localHolidaysDraft[e.name]) window.state.localHolidaysDraft[e.name] = [];
}
});

// 只渲染目前顯示緊嘅頁籤（切換頁籤時 switchTab 會再渲染），避免每次雲端更新全頁重繪、
// 亦避免覆蓋管理員打緊嘅員工表/設定表未儲存內容
if (typeof populateStaffDropdown === 'function') populateStaffDropdown();
const tab = activeTabId();
if (tab === 'tab-schedule' && typeof runScheduler === 'function') runScheduler();
else if (tab === 'tab-my-month' && typeof renderIndividualMonthCalendar === 'function') {
    if (!focusInside('my-month-calendar-body')) renderIndividualMonthCalendar();
}
else if (tab === 'tab-analysis' && typeof renderMonthlyAnalysis === 'function') renderMonthlyAnalysis();
else if (tab === 'tab-employees' && typeof renderEmployeeTable === 'function') {
    if (!focusInside('employee-table-body')) renderEmployeeTable();
}
else if (tab === 'tab-holidays' && typeof renderHolidayTable === 'function') renderHolidayTable();
else if (tab === 'tab-approval-center' && typeof window.renderPendingApprovalsBox === 'function') window.renderPendingApprovalsBox();
else if (tab === 'tab-settings') {
    if (!focusInside('tab-settings') && typeof syncSettingsToForm === 'function') syncSettingsToForm();
}
}
}

// ==================== 4. 日期 context 與選單控制 ====================
function calculateAutoDefaultDate() {
const now = new Date();
let year = now.getFullYear();
let month = now.getMonth() + 1;
let day = now.getDate();
let hour = now.getHours();
let isJumped = false;

if (hour >= 20) {
isJumped = true;
const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
year = tomorrow.getFullYear();
month = tomorrow.getMonth() + 1;
day = tomorrow.getDate();
}
window.state.currentYear = year;
window.state.currentMonth = month;
window.state.currentDay = day;

const hintBanner = document.getElementById('time-switch-hint');
if (hintBanner) {
if (isJumped) {
hintBanner.innerHTML = `🕗 系統提示：已過夜間 20:00，已自動預載排班表`;
hintBanner.style.color = "#ea580c";
} else {
hintBanner.innerHTML = `🌞 系統提示：目前為日間時段，正顯示排班表（今晚 20:00 自動切換）`;
hintBanner.style.color = "#059669";
}
}
}

function initYearMonthDropdowns() {
const yrSel = document.getElementById('schedule-year-select');
const moSel = document.getElementById('schedule-month-select');
if (!yrSel ||!moSel) return;

const curYear = new Date().getFullYear();
const startYear = Math.min(2026, curYear - 1);
const endYear = Math.max(2028, curYear + 2);
const yearOptions = [];
for (let y = startYear; y <= endYear; y++) yearOptions.push(`<option value="${y}">${y} 年</option>`);
const monthOptions = [];
for (let m = 1; m <= 12; m++) monthOptions.push(`<option value="${m}">${m} 月</option>`);
// 內容無變就唔重建，避免雲端更新時打斷使用者揀緊日期
if (yrSel.innerHTML !== yearOptions.join('')) yrSel.innerHTML = yearOptions.join('');
if (moSel.innerHTML !== monthOptions.join('')) moSel.innerHTML = monthOptions.join('');

if (document.activeElement !== yrSel) yrSel.value = window.state.currentYear;
if (document.activeElement !== moSel) moSel.value = window.state.currentMonth;
syncDayDropdown();
}

function syncDayDropdown() {
const daySel = document.getElementById('schedule-day-select');
if (!daySel) return;

let totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
// 切換月份後日子可能超出該月日數（例 1月31日 -> 2月），夾返去月尾
if (window.state.currentDay > totalDays) window.state.currentDay = totalDays;
if (window.state.currentDay < 1) window.state.currentDay = 1;
const dayOptions = [];
for (let d = 1; d <= totalDays; d++) {
dayOptions.push(`<option value="${d}">${d} 日 (星期${window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d)})</option>`);
}
if (daySel.innerHTML !== dayOptions.join('')) daySel.innerHTML = dayOptions.join('');
if (document.activeElement !== daySel) daySel.value = window.state.currentDay;
daySel.onchange = function() {
window.state.currentDay = parseInt(this.value);
runScheduler();
};
}

let lastContextMonthKey = null;
function handleDateContextChange() {
const yrSel = document.getElementById('schedule-year-select');
const moSel = document.getElementById('schedule-month-select');
if (yrSel && moSel && yrSel.value && moSel.value) {
window.state.currentYear = parseInt(yrSel.value);
window.state.currentMonth = parseInt(moSel.value);
}

const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
if (window.state.currentDay > totalDays) window.state.currentDay = totalDays;
const contextKey = currentMonthKey();
if (lastContextMonthKey !== null && lastContextMonthKey !== contextKey) {
    holidaysDraftDirty = false; // 換月份唔好將上個月未儲存草稿帶過去
}
lastContextMonthKey = contextKey;
if (window.database && window.isCloudMode) {
setupFirebaseListeners();
} else {
loadLocalFallbackContext(true); // 保留使用者揀咗嘅日期，唔好俾自動日期覆蓋
}
syncDayDropdown();

const holTitle = document.getElementById('holiday-title-text');
if (holTitle) {
holTitle.innerText = `${window.state.currentYear}年${window.state.currentMonth}月份放假表 (管理層審閱大表)`;
}
}

function populateStaffDropdown() {
    const sel = document.getElementById('my-month-staff-select');
    if (!sel) return;
    const optionsHtml = (window.state.employees || []).map(e =>
        `<option value="${escapeHtml(e.name)}">${escapeHtml(e.name)} [${escapeHtml(e.role)}]</option>`).join('');
    if (sel.innerHTML === optionsHtml) return;
    const currentSelected = sel.value;
    sel.innerHTML = optionsHtml;
    const loggedIn = window.loggedInEmployeeName;
    if (window.state.currentRole === 'employee' && loggedIn &&
        (window.state.employees || []).some(e => e.name === loggedIn)) {
        sel.value = loggedIn;
    } else if (currentSelected && window.state.employees.some(e => e.name === currentSelected)) {
        sel.value = currentSelected;
    }
}

// ==================== 5. 核心三店排班演算法 ====================
// 按常規比例 3 : 6 : 6（最大餘數法）計算當日師傅目標
// 例：15 -> 3/6/6，14 -> 3/6/5，12 -> 2/5/5，16 -> 3/7/6
function computeTechTargets(totalTechs) {
    const weights = SHOP_TECH_TARGETS;
    const weightSum = ALL_SHOPS.reduce((sum, s) => sum + weights[s], 0);
    const quotas = ALL_SHOPS.map(shop => {
        const exact = totalTechs * weights[shop] / weightSum;
        return { shop, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    const targets = {};
    quotas.forEach(q => { targets[q.shop] = q.floor; });
    let remainder = totalTechs - quotas.reduce((sum, q) => sum + q.floor, 0);
    // 餘數按小數部分由大至小分配；同分時按 F79A、G2、G38A 次序
    const order = quotas.slice().sort((a, b) =>
        (b.frac - a.frac) || (ALL_SHOPS.indexOf(a.shop) - ALL_SHOPS.indexOf(b.shop)));
    for (let i = 0; remainder > 0; i = (i + 1) % order.length) {
        targets[order[i].shop]++;
        remainder--;
    }
    return targets;
}

const parsedTimesCache = new WeakMap();
function parseEmployeeTimes(emp) {
    if (emp && typeof emp === 'object') {
        const cached = parsedTimesCache.get(emp);
        if (cached && cached.raw === emp.times) return cached.parsed;
        const normalized = normalizeTimesString(emp.times);
        const parsed = normalized ? normalized.split(',').map(t => t.trim()) : [];
        parsedTimesCache.set(emp, { raw: emp.times, parsed });
        return parsed;
    }
    const normalized = normalizeTimesString(emp && emp.times);
    return normalized ? normalized.split(',').map(t => t.trim()) : [];
}

function timeToMinutes(t) {
    const parts = String(t).split(':');
    return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

// 班次類別：早班 < 12:00，中班 12:xx，晚班 >= 13:00
function shiftCategoryOf(time) {
    const mins = timeToMinutes(time);
    if (mins < 12 * 60) return '早班';
    if (mins < 13 * 60) return '中班';
    return '晚班';
}

// 某員工入某班次類別嘅最佳登記時間同成本。
// times 清單係優先次序（第一個最想返），成本以排名計：第一選擇成本最低。
// 無啱類別嘅登記時間 = 大額罰分（但仍只用登記時間，絕不作時間）。
const timeChoiceCache = new WeakMap();
function timeChoiceForCategory(emp, desiredCategory, shop, isSun) {
    if (emp && typeof emp === 'object') {
        let perEmp = timeChoiceCache.get(emp);
        if (!perEmp) { perEmp = {}; timeChoiceCache.set(emp, perEmp); }
        const key = shop + '|' + desiredCategory + '|' + (isSun ? 'sun' : 'wk') + '|' + emp.times;
        if (perEmp[key]) return perEmp[key];
        const result = timeChoiceForCategoryUncached(emp, desiredCategory, shop, isSun);
        perEmp[key] = result;
        return result;
    }
    return timeChoiceForCategoryUncached(emp, desiredCategory, shop, isSun);
}
function timeChoiceForCategoryUncached(emp, desiredCategory, shop, isSun) {
    const times = parseEmployeeTimes(emp);
    if (times.length === 0) return { time: '', rank: -1, ok: false, cost: 20000 };
    const fitsCategory = (t) => {
        if (shop === 'F79A' && desiredCategory === '早班') {
            return timeToMinutes(t) <= (isSun ? 11 * 60 : 12 * 60);
        }
        return shiftCategoryOf(t) === desiredCategory;
    };
    let best = null;
    times.forEach((t, rank) => {
        if (!fitsCategory(t)) return;
        let cost = rank * 100;
        // F79A 早/晚班有指定時間（平日 12:00/13:00、週日 11:00/13:00），啱指定時間再減分
        if (shop === 'F79A') {
            const exact = desiredCategory === '早班' ? (isSun ? '11:00' : '12:00')
                : desiredCategory === '晚班' ? '13:00' : null;
            if (exact && t === exact) cost -= 10;
        }
        if (!best || cost < best.cost) best = { time: t, rank, ok: true, cost };
    });
    if (best) return best;
    return { time: times[0], rank: 0, ok: false, cost: 10000 };
}

// 保留舊介面（其他地方/測試可能用到）：嚴格只用登記時間
function pickEmployeeTime(emp, desiredCategory, shop, isSun, warnings) {
    const choice = timeChoiceForCategory(emp, desiredCategory, shop, isSun);
    if (!choice.time) {
        warnings.push(`${emp.name} 未有登記上班時間，請喺員工管理補返。`);
        return { time: '', category: desiredCategory, ok: false };
    }
    if (!choice.ok) {
        warnings.push(`${emp.name} 喺 ${shop} 無${desiredCategory}登記時間（其優先時間為 ${parseEmployeeTimes(emp).join('、')}），已用其第一選擇 ${choice.time}，請管理員確認。`);
    }
    return { time: choice.time, category: desiredCategory, ok: choice.ok };
}

// 每店師傅班次結構：F79A 1 早 + 其餘晚；G2/G38A 1 早 + 中/晚分半，週日 1 早 + 其餘中
function shopShiftCategories(shop, techCount, isSun) {
    if (techCount <= 0) return [];
    if (shop === 'F79A') return ['早班'].concat(Array(techCount - 1).fill('晚班'));
    if (isSun) return ['早班'].concat(Array(techCount - 1).fill('中班'));
    const rest = techCount - 1;
    const mid = Math.ceil(rest / 2);
    return ['早班'].concat(Array(mid).fill('中班'), Array(rest - mid).fill('晚班'));
}

// 最小成本配對（Hungarian，n 細所以 O(n^3) 冇問題）：
// 將師傅配去班次位，總成本最低 = 盡量人人得到自己優先時間。
// 例：A 優先 10:00、B 優先 12:00，配對結果必定 A 早班 10:00、B 中班 12:00，
// 同員工名單次序無關（舊版按名單次序逐個派，先到先得，係今次修復嘅主 bug）。
function minCostAssignment(costMatrix) {
    const n = costMatrix.length;
    if (n === 0) return [];
    const m = costMatrix[0].length;
    // potentials u/v，p[j] = 配畀欄 j 嘅行，way 記錄路徑（標準 Hungarian 寫法）
    const u = new Array(n + 1).fill(0);
    const v = new Array(m + 1).fill(0);
    const p = new Array(m + 1).fill(0);
    const way = new Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
        p[0] = i;
        let j0 = 0;
        const minv = new Array(m + 1).fill(Infinity);
        const used = new Array(m + 1).fill(false);
        do {
            used[j0] = true;
            const i0 = p[j0];
            let delta = Infinity, j1 = -1;
            for (let j = 1; j <= m; j++) {
                if (used[j]) continue;
                const cur = costMatrix[i0 - 1][j - 1] - u[i0] - v[j];
                if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
                if (minv[j] < delta) { delta = minv[j]; j1 = j; }
            }
            for (let j = 0; j <= m; j++) {
                if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
                else minv[j] -= delta;
            }
            j0 = j1;
        } while (p[j0] !== 0);
        do {
            const j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
        } while (j0);
    }
    const assignment = new Array(n).fill(-1);
    for (let j = 1; j <= m; j++) {
        if (p[j] > 0) assignment[p[j] - 1] = j - 1;
    }
    return assignment;
}

// 一間店師傅班次配對嘅總時間成本（畀店舖互換優化評估用，唔出警告）
function shopTimeCost(techs, shop, isSun) {
    if (!techs.length) return 0;
    const categories = shopShiftCategories(shop, techs.length, isSun);
    const matrix = techs.map(emp => categories.map(cat => timeChoiceForCategory(emp, cat, shop, isSun).cost));
    const assignment = minCostAssignment(matrix);
    return assignment.reduce((sum, col, row) => sum + (col >= 0 ? matrix[row][col] : 20000), 0);
}

// 將一間店嘅師傅按最佳配對排班次，傳回 slots（早→中→晚顯示）並收集真係避唔到嘅警告
function assignShopTechShifts(techs, shop, isSun, warnings) {
    if (!techs.length) return [];
    const categories = shopShiftCategories(shop, techs.length, isSun);
    const choices = techs.map(emp => categories.map(cat => timeChoiceForCategory(emp, cat, shop, isSun)));
    // 微小 tie-break：成本相同時保持員工名單原本次序，結果穩定唔會日日跳
    const matrix = choices.map((row, i) => row.map((c, j) => c.cost * 10000 + i * 100 + j));
    const assignment = minCostAssignment(matrix);
    const slots = techs.map((emp, i) => {
        const col = assignment[i];
        const cat = categories[col];
        const choice = choices[i][col];
        if (!choice.time) {
            warnings.push(`${emp.name} 未有登記上班時間，請喺員工管理補返。`);
        } else if (!choice.ok) {
            warnings.push(`${emp.name} 喺 ${shop} 無${cat}登記時間（其優先時間為 ${parseEmployeeTimes(emp).join('、')}），已用其第一選擇 ${choice.time}，請管理員確認。`);
        }
        return { name: emp.name, time: `${cat} (${choice.time})`, role: emp.role, _catOrder: ['早班', '中班', '晚班'].indexOf(cat), _idx: i };
    });
    slots.sort((a, b) => (a._catOrder - b._catOrder) || (a._idx - b._idx));
    slots.forEach(s => { delete s._catOrder; delete s._idx; });
    return slots;
}

// 排班結果快取：分析表/個人月曆/放假表同一日會重複計好多次，快取後只計一次。
// 以輸入指紋做 key，員工/放假/月份一變自動失效，唔會出舊結果。
let scheduleCache = { fingerprint: '', byDay: {} };
let scheduleComputeCount = 0;
window.getScheduleComputeCount = function() { return scheduleComputeCount; };

function calculateDaySchedule(dayNumber) {
    const fingerprint = JSON.stringify([
        window.state.currentYear, window.state.currentMonth,
        (window.state.employees || []).map(e => [e.name, e.role, e.p_shops, e.times]),
        window.state.holidays || {}
    ]);
    if (scheduleCache.fingerprint !== fingerprint) {
        scheduleCache = { fingerprint, byDay: {} };
    }
    if (scheduleCache.byDay[dayNumber]) {
        return JSON.parse(JSON.stringify(scheduleCache.byDay[dayNumber]));
    }
    scheduleComputeCount++;
    const result = calculateDayScheduleUncached(dayNumber);
    scheduleCache.byDay[dayNumber] = JSON.parse(JSON.stringify(result));
    return result;
}

function calculateDayScheduleUncached(dayNumber) {
    const warnings = [];
    const isSun = new Date(window.state.currentYear, window.state.currentMonth - 1, dayNumber).getDay() === 0;
    const holidays = normalizeHolidays(window.state.holidays);

    const seenNames = {};
    const activeStaff = (window.state.employees || []).filter(e => {
        if (!e || !normalizeName(e.name)) return false;
        const name = normalizeName(e.name);
        if (seenNames[name]) return false; // 重複姓名只排一次
        seenNames[name] = true;
        return !(holidays[name] || []).includes(dayNumber);
    }).map(e => Object.assign({}, e, { name: normalizeName(e.name), role: normalizeRole(e.role) }));
    const technicians = activeStaff.filter(e => e.role !== '學徒');
    const apprentices = activeStaff.filter(e => e.role === '學徒');
    const M = technicians.length;
    const targets = computeTechTargets(M);

    // --- 師傅分配：最少選擇（可去店最少）嘅人先派，按其優先次序入未滿目標嘅店 ---
    const assignment = {}; // name -> shop
    const techCounts = { F79A: 0, G2: 0, G38A: 0 };
    const sortedTechs = technicians
        .map((emp, idx) => ({ emp, idx, shops: eligibleShops(emp) }))
        .sort((a, b) => (a.shops.length - b.shops.length) || (a.idx - b.idx));

    technicians.forEach(emp => {
        if (!migratePShops(emp.p_shops)) {
            warnings.push(`${emp.name} 未有登記可去店舖，已暫派 G2，請喺員工管理補返。`);
        }
    });

    const overflowTechs = [];
    sortedTechs.forEach(({ emp, shops }) => {
        const targetShop = shops.find(shop => techCounts[shop] < targets[shop]);
        if (targetShop) {
            assignment[emp.name] = targetShop;
            techCounts[targetShop]++;
        } else {
            overflowTechs.push({ emp, shops });
        }
    });
    // 目標填唔到（可去店舖限制）：派去其最高優先店舖，唔跌人，並出警告
    overflowTechs.forEach(({ emp, shops }) => {
        const shop = shops[0];
        assignment[emp.name] = shop;
        techCounts[shop]++;
        warnings.push(`${emp.name} 因可去店舖限制，超出 ${shop} 目標人數（目標 ${targets[shop]} 師傅），請管理員確認。`);
    });

    // --- 店舖互換優化：喺唔違反可去店舖限制下，交換兩店師傅令班次時間更啱優先次序 ---
    // 例：一間店無人有早班時間、另一間有兩個人第一選擇都係早班，交換後兩邊都啱。
    // 店舖優先次序罰分（每跌一級 500）高過時間排名一級（100），所以唔會為咗時間犧牲店舖優先；
    // 只有避唔到嘅班次類別唔啱（10000）或者店舖優先相同時，先會交換。
    const shopsByName = {};
    technicians.forEach(emp => { shopsByName[emp.name] = eligibleShops(emp); });
    const rankPenaltyFor = (emp, shop) => {
        const shops = shopsByName[emp.name];
        const rank = shops.indexOf(shop);
        return (rank < 0 ? shops.length : rank) * 500;
    };
    const groupedTechs = { F79A: [], G2: [], G38A: [] };
    technicians.forEach(emp => groupedTechs[assignment[emp.name]].push(emp));
    const objectiveCache = new Map();
    const shopObjective = (shop, list) => {
        const key = shop + '|' + list.map(emp => emp.name).join(',');
        if (objectiveCache.has(key)) return objectiveCache.get(key);
        const value = shopTimeCost(list, shop, isSun) + list.reduce((sum, emp) => sum + rankPenaltyFor(emp, shop), 0);
        objectiveCache.set(key, value);
        return value;
    };
    const currentShopObjective = {};
    ALL_SHOPS.forEach(shop => { currentShopObjective[shop] = shopObjective(shop, groupedTechs[shop]); });

    let improved = true;
    let guard = 0;
    while (improved && guard++ < 50) {
        improved = false;
        let bestSwap = null;
        let bestGain = 0;
        for (let i = 0; i < technicians.length; i++) {
            for (let j = i + 1; j < technicians.length; j++) {
                const a = technicians[i], b = technicians[j];
                const shopA = assignment[a.name], shopB = assignment[b.name];
                if (shopA === shopB) continue;
                if (!shopsByName[a.name].includes(shopB) || !shopsByName[b.name].includes(shopA)) continue;
                const newListA = groupedTechs[shopA].map(emp => emp === a ? b : emp);
                const newListB = groupedTechs[shopB].map(emp => emp === b ? a : emp);
                const gain = (currentShopObjective[shopA] + currentShopObjective[shopB])
                    - (shopObjective(shopA, newListA) + shopObjective(shopB, newListB));
                if (gain > bestGain) {
                    bestGain = gain;
                    bestSwap = { a, b, shopA, shopB, newListA, newListB };
                }
            }
        }
        if (bestSwap) {
            const { a, b, shopA, shopB, newListA, newListB } = bestSwap;
            assignment[a.name] = shopB;
            assignment[b.name] = shopA;
            groupedTechs[shopA] = newListA;
            groupedTechs[shopB] = newListB;
            currentShopObjective[shopA] = shopObjective(shopA, newListA);
            currentShopObjective[shopB] = shopObjective(shopB, newListB);
            improved = true;
        }
    }
    // 互換唔改變每店人數，但重新數一次確保同 assignment 一致
    ALL_SHOPS.forEach(shop => { techCounts[shop] = 0; });
    technicians.forEach(emp => { techCounts[assignment[emp.name]]++; });
    ALL_SHOPS.forEach(shop => {
        if (techCounts[shop] < targets[shop]) {
            warnings.push(`${shop} 師傅人數 ${techCounts[shop]}，低於目標 ${targets[shop]}（可去該店嘅師傅不足）。`);
        }
    });

    // --- 學徒分配：常規 G2、G38A 各 1；多出嘅分去 G2/G38A；F79A 只喺唯一可去店時先派 ---
    const apprenticeCounts = { F79A: 0, G2: 0, G38A: 0 };
    const sortedApps = apprentices
        .map((emp, idx) => ({ emp, idx, shops: eligibleShops(emp) }))
        .sort((a, b) => (a.shops.length - b.shops.length) || (a.idx - b.idx));
    sortedApps.forEach(({ emp, shops }) => {
        if (!migratePShops(emp.p_shops)) {
            warnings.push(`學徒 ${emp.name} 未有登記可去店舖，已暫派 G2，請喺員工管理補返。`);
        }
        const nonF79 = shops.filter(s => s !== 'F79A');
        let shop;
        if (nonF79.length === 0) {
            shop = 'F79A';
            warnings.push(`學徒 ${emp.name} 只可去 F79A，已派往 F79A（常規學徒應喺 G2 / G38A）。`);
        } else {
            shop = nonF79.find(s => apprenticeCounts[s] < SHOP_APPRENTICE_TARGETS[s]);
            if (!shop) {
                shop = nonF79.slice().sort((a, b) =>
                    (apprenticeCounts[a] - apprenticeCounts[b]) ||
                    (shops.indexOf(a) - shops.indexOf(b)))[0];
            }
        }
        assignment[emp.name] = shop;
        apprenticeCounts[shop]++;
    });

    // --- 組裝每店名單同班次時間（師傅用最佳配對，學徒用自己第一選擇時間，唔佔師傅早班位） ---
    const shopTechs = { F79A: [], G2: [], G38A: [] };
    const shopApps = { F79A: [], G2: [], G38A: [] };
    activeStaff.forEach(emp => {
        const shop = assignment[emp.name] || 'G2';
        if (emp.role === '學徒') shopApps[shop].push(emp);
        else shopTechs[shop].push(emp);
    });

    const report = { F79A: [], G2: [], G38A: [] };
    ALL_SHOPS.forEach(shop => {
        const slots = assignShopTechShifts(shopTechs[shop], shop, isSun, warnings);
        shopApps[shop].forEach(emp => {
            const times = parseEmployeeTimes(emp);
            if (times.length === 0) {
                warnings.push(`學徒 ${emp.name} 未有登記上班時間，請喺員工管理補返。`);
                slots.push({ name: emp.name, time: '學徒 ()', role: emp.role });
            } else {
                slots.push({ name: emp.name, time: `${shiftCategoryOf(times[0])} (${times[0]})`, role: emp.role });
            }
        });
        report[shop] = slots;
    });

    padReportSlots(report);
    return {
        report,
        manicuristCount: M,
        apprenticeCount: apprentices.length,
        totalCount: activeStaff.length,
        targets,
        shopCounts: {
            F79A: { mani: techCounts.F79A, app: apprenticeCounts.F79A },
            G2: { mani: techCounts.G2, app: apprenticeCounts.G2 },
            G38A: { mani: techCounts.G38A, app: apprenticeCounts.G38A }
        },
        warnings
    };
}

// 取得某日最終排班（手動微調優先，並自動遷移舊五店微調）
function getDayReport(dayNumber) {
    const dayKey = `day_${dayNumber}`;
    if (window.state.overrides && window.state.overrides[dayKey]) {
        return migrateDayOverride(window.state.overrides[dayKey]);
    }
    return calculateDaySchedule(dayNumber).report;
}

// 數一個 report 嘅師傅/學徒人數（分開計，學徒唔會谷大師傅數）
function countReport(report) {
    const perShop = {};
    let totalMani = 0, totalApp = 0;
    const countedGlobally = {};
    ALL_SHOPS.forEach(shop => {
        let mani = 0, app = 0;
        const countedInShop = {};
        (report[shop] || []).forEach(slot => {
            const name = normalizeName(slot && slot.name);
            if (!name || countedInShop[name] || countedGlobally[name]) return; // 重複格唔重複計人
            countedInShop[name] = true;
            countedGlobally[name] = true;
            const staff = (window.state.employees || []).find(e => normalizeName(e.name) === name);
            if (staff && normalizeRole(staff.role) === '學徒') app++;
            else mani++;
        });
        perShop[shop] = { mani, app };
        totalMani += mani;
        totalApp += app;
    });
    return { perShop, totalMani, totalApp };
}

// 檢查手動微調有無矛盾：重複派人、派咗放假嘅人、已刪除員工
function validateReportConsistency(report, dayNumber) {
    const warnings = [];
    const holidays = normalizeHolidays(window.state.holidays);
    const seen = {};
    ALL_SHOPS.forEach(shop => {
        (report[shop] || []).forEach(slot => {
            const name = normalizeName(slot && slot.name);
            if (!name) return;
            if (seen[name]) warnings.push(`${name} 喺手動微調入面重複出現（${seen[name]} 同 ${shop}），人數只計一次，請修正。`);
            else seen[name] = shop;
            const staff = (window.state.employees || []).find(e => normalizeName(e.name) === name);
            if (!staff) warnings.push(`${name} 喺 ${shop} 手動微調入面，但員工名單已無此人，請修正或還原自動排班。`);
            else if ((holidays[name] || []).includes(dayNumber)) warnings.push(`${name} 當日放假，但手動微調仍派佢去 ${shop}，請確認。`);
        });
    });
    return warnings;
}

function runScheduler() {
    const holidays = normalizeHolidays(window.state.holidays);
    const leavesToday = [];
    (window.state.employees || []).forEach(emp => {
        if ((holidays[normalizeName(emp.name)] || []).includes(window.state.currentDay)) {
            leavesToday.push(emp.name);
        }
    });
    const dateLabel = `${window.state.currentMonth}月 ${window.state.currentDay} 日 (星期${window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, window.state.currentDay)})`;

    const dayKey = `day_${window.state.currentDay}`;
    let report, warnings = [];
    let modeNote = '';
    if (window.state.overrides[dayKey]) {
        report = migrateDayOverride(window.state.overrides[dayKey]);
        warnings = validateReportConsistency(report, window.state.currentDay);
        modeNote = ' (⚠️手動微調模式)';
    } else {
        const result = calculateDaySchedule(window.state.currentDay);
        report = result.report;
        warnings = result.warnings;
    }
    // 標題人數以實際顯示格位為準，同監控牌/分析表/個人月曆一致
    const counts = countReport(report);

    const txtEl = document.getElementById('total-working-text');
    if (txtEl) {
        txtEl.innerHTML = `${dateLabel} 核心美甲師：<b>${counts.totalMani}</b> 人 ｜ 學徒：<b>${counts.totalApp}</b> 人 ｜ 總上班：<b>${counts.totalMani + counts.totalApp}</b> 人${modeNote}`;
    }
    const leaveEl = document.getElementById('today-leave-names-box');
    if (leaveEl) {
        leaveEl.innerHTML = `今日放假：${leavesToday.length > 0 ? escapeHtml(leavesToday.join(', ')) : '無'}`;
    }

    refreshBadgesOnly(report, warnings);
    renderInteractiveReport(report);
    renderBookingIndicator();
}


// 🔗 V12.3：排班頁即時顯示當日預約（唯讀），同後台/顧客預約頁同一份 v12test_bookings
function renderBookingIndicator() {
    const el = document.getElementById('booking-indicator');
    if (!el || !window.CPShared) return;
    const date = `${window.state.currentYear}-${String(window.state.currentMonth).padStart(2,'0')}-${String(window.state.currentDay).padStart(2,'0')}`;
    const grouped = window.CPShared.summarizeBookingsByShop(window.state.bookings || [], date);
    el.innerHTML = `<div style="font-weight:900;color:#9d174d;margin-bottom:8px">💅 ${date} 預約一覽（撳「管理」可改期／取消）</div>` +
      ALL_SHOPS.map(shop => {
        const list = grouped[shop] || [];
        return `<div style="margin:6px 0"><b>${shop}（${list.length}）</b>：` +
          (list.length ? list.map(b => `${escapeHtml(b.start)} ${escapeHtml(b.staffName)}・${escapeHtml(b.customer)}${b.statusNormalized==='held'?'（預留中）':''}`).join('；') : '暫時無預約') + '</div>';
      }).join('') +
      ((grouped.unknown && grouped.unknown.length) ? `<div style="color:#92400e;font-weight:bold">⚠️ ${grouped.unknown.length} 個舊預約無分店資料，請去管理頁處理。</div>` : '');
}
window.renderBookingIndicator = renderBookingIndicator;

function refreshBadgesOnly(reportData, warnings) {
    const counts = countReport(reportData);
    renderMonitorBadges(counts.perShop, warnings || []);
}

function renderMonitorBadges(shopCounts, warnings) {
    const monitorPanel = document.getElementById('monitor-panel');
    if (monitorPanel) {
        monitorPanel.innerHTML = '';
        ALL_SHOPS.forEach(shop => {
            const mani = (shopCounts[shop] || {}).mani || 0;
            const app = (shopCounts[shop] || {}).app || 0;
            const target = SHOP_TECH_TARGETS[shop];
            const appTarget = SHOP_APPRENTICE_TARGETS[shop];
            let badgeClass = 'bg-ok';
            let txt = '常規人手';
            if (mani < target) { badgeClass = 'bg-warn'; txt = `缺 ${target - mani} 師傅`; }
            else if (mani > target) { badgeClass = 'bg-low'; txt = `多 ${mani - target} 師傅`; }
            if (shop === 'F79A' && app > 0) { badgeClass = 'bg-warn'; txt += '・有學徒'; }
            monitorPanel.innerHTML += `<div class="badge ${badgeClass}"><div style="font-weight:bold;">${shop}</div><div style="font-size:16px; font-weight:900; margin:2px 0;">${mani} 師傅 + ${app} 學徒</div><div style="font-size:10px; opacity:0.8;">常規 ${target} 師傅${appTarget ? ' + ' + appTarget + ' 學徒' : ''}・${txt}</div></div>`;
        });
    }
    const warnBox = document.getElementById('schedule-warnings');
    if (warnBox) {
        if (warnings && warnings.length) {
            warnBox.style.display = 'block';
            warnBox.innerHTML = '⚠️ 排班警告：<br>' + warnings.map(w => '・' + escapeHtml(w)).join('<br>');
        } else {
            warnBox.style.display = 'none';
            warnBox.innerHTML = '';
        }
    }
}

function renderInteractiveReport(report) {
    const reportContainer = document.getElementById('shops-report-container');
    if (!reportContainer) return;
    reportContainer.innerHTML = '';

    let nameOptionsHtml = `<option value="">-- 空缺 --</option>`;
    (window.state.employees || []).forEach(e => {
        nameOptionsHtml += `<option value="${escapeHtml(e.name)}">${escapeHtml(e.name)}</option>`;
    });

    const counts = countReport(report);
    ALL_SHOPS.forEach(shop => {
        const slotCount = Math.max(SHOP_MIN_SLOTS[shop], (report[shop] || []).length);
        let slotsHtml = '';
        for (let i = 0; i < slotCount; i++) {
            const slot = (report[shop] && report[shop][i]) ? report[shop][i] : { name: '', time: '' };
            let currentSelectHtml = nameOptionsHtml.replace(
                `value="${escapeHtml(slot.name)}"`, `value="${escapeHtml(slot.name)}" selected`);
            if (slot.name && !(window.state.employees || []).some(e => e.name === slot.name)) {
                // 已刪除員工仍喺微調格入面：顯示出嚟等管理員處理，唔好扮空格
                currentSelectHtml += `<option value="${escapeHtml(slot.name)}" selected>${escapeHtml(slot.name)}（已刪除）</option>`;
            }
            const isDisabled = (window.state.currentRole !== 'manager') ? 'disabled style="opacity:0.8; background:#f3f4f6;"' : '';
            const staff = (window.state.employees || []).find(e => e.name === slot.name);
            const isApprentice = staff && staff.role === '學徒';

            let noteTextHtml = '';
            if (slot.name && window.state.notes[slot.name] && window.state.notes[slot.name][`day_${window.state.currentDay}`]) {
                const matchedNote = window.state.notes[slot.name][`day_${window.state.currentDay}`];
                noteTextHtml = `<div class="slot-note-text" title="${escapeHtml(matchedNote)}">📝 ${escapeHtml(matchedNote)}</div>`;
            }

            let tClean = slot.time || '';
            if (tClean.includes('(')) {
                const matches = tClean.match(/\(([^)]+)\)/);
                if (matches && matches[1]) tClean = matches[1];
            }

            slotsHtml += `<div class="slot-box${isApprentice ? ' apprentice' : ''}"><select class="manual-name-select" ${isDisabled} onchange="handleManualSlotChange('${shop}', ${i}, 'name', this.value)">${currentSelectHtml}</select><input type="text" class="manual-time-input" ${isDisabled} value="${escapeHtml(tClean)}" placeholder="無班次" onchange="handleManualSlotChange('${shop}', ${i}, 'time', this.value)">${isApprentice ? '<div class="slot-role-tag">學徒</div>' : ''}${noteTextHtml}</div>`;
        }
        const mani = counts.perShop[shop].mani;
        const app = counts.perShop[shop].app;
        reportContainer.innerHTML += `<div class="shop-box"><div class="shop-header" style="background: ${SHOP_HEADER_COLORS[shop]};"><span>${shop} 店鋪</span><span>${mani} 師傅 + ${app} 學徒（常規 ${SHOP_TECH_TARGETS[shop]} 師傅${SHOP_APPRENTICE_TARGETS[shop] ? ' + ' + SHOP_APPRENTICE_TARGETS[shop] + ' 學徒' : ''}）</span></div><div class="grid-slots">${slotsHtml}</div></div>`;
    });
}

function handleManualSlotChange(shop, index, field, value) {
    if (!requireManager('手動微調排班')) { runScheduler(); return; }
    if (!ALL_SHOPS.includes(shop) || !Number.isInteger(index) || index < 0) return;
    const dayKey = `day_${window.state.currentDay}`;
    if (!window.state.overrides[dayKey]) {
        window.state.overrides[dayKey] = JSON.parse(JSON.stringify(calculateDaySchedule(window.state.currentDay).report));
    } else {
        window.state.overrides[dayKey] = migrateDayOverride(window.state.overrides[dayKey]);
    }
    const dayReport = window.state.overrides[dayKey];
    while (dayReport[shop].length <= index) {
        dayReport[shop].push({ name: '', time: '' });
    }
    if (field === 'name') {
        const name = normalizeName(value);
        if (name) {
            // 同一人唔可以同時出現喺兩格：由舊格搬過嚟，舊格清空
            ALL_SHOPS.forEach(otherShop => {
                dayReport[otherShop].forEach((slot, slotIdx) => {
                    if (normalizeName(slot.name) === name && !(otherShop === shop && slotIdx === index)) {
                        slot.name = '';
                        slot.time = '';
                    }
                });
            });
            dayReport[shop][index].name = name;
            if (!dayReport[shop][index].time) {
                const emp = (window.state.employees || []).find(e => e.name === name);
                const times = emp ? parseEmployeeTimes(emp) : [];
                dayReport[shop][index].time = times.length ? `${shiftCategoryOf(times[0])} (${times[0]})` : '';
            }
        } else {
            dayReport[shop][index].name = '';
            dayReport[shop][index].time = '';
        }
    } else if (field === 'time') {
        dayReport[shop][index].time = String(value || '').trim();
    } else {
        return;
    }
    const monthKey = currentMonthKey();
    if (window.isCloudMode && window.database) {
        window.database.ref(`${DB_PREFIX}overrides/${monthKey}/${dayKey}`).set(dayReport);
    } else {
        try { localStorage.setItem(`${DB_PREFIX}overrides_${monthKey}`, JSON.stringify(window.state.overrides)); } catch (e) { /* 忽略 */ }
    }
    refreshBadgesOnly(dayReport, validateReportConsistency(dayReport, window.state.currentDay));
}

function resetCurrentDayToAuto() {
    if (!requireManager('還原自動排班')) return;
    const monthKey = currentMonthKey();
    const dayKey = `day_${window.state.currentDay}`;
    if (window.state.overrides[dayKey]) delete window.state.overrides[dayKey];
    if (window.isCloudMode && window.database) {
        window.database.ref(`${DB_PREFIX}overrides/${monthKey}/${dayKey}`).remove();
    } else {
        try { localStorage.setItem(`${DB_PREFIX}overrides_${monthKey}`, JSON.stringify(window.state.overrides)); } catch (e) { /* 忽略 */ }
    }
    runScheduler();
    if (activeTabId() === 'tab-analysis') renderMonthlyAnalysis();
}

// ==================== 6. 渲染表格 UI (個人月曆、放假表、人手分析) ====================
function renderIndividualMonthCalendar() {
    const tbody = document.getElementById('my-month-calendar-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    const staffSelect = document.getElementById('my-month-staff-select');
    const staffName = staffSelect ? staffSelect.value : null;
    if (!staffName) return;

    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
    const realToday = new Date();
    const realDayNum = realToday.getDate();
    const realMonthNum = realToday.getMonth() + 1;
    const realYearNum = realToday.getFullYear();
    const isManager = (window.state.currentRole === 'manager');

    for (let d = 1; d <= totalDays; d++) {
        const isWknd = window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d) === '日' ? 'background:#fef2f2; font-weight:bold; color:var(--danger);' : '';
        let assignedShop = '<span style="color:#9ca3af;">-</span>';
        let assignedTime = '<span style="color:#9ca3af;">-</span>';

        const isPastDay = (window.state.currentYear < realYearNum ||
                        (window.state.currentYear === realYearNum && window.state.currentMonth < realMonthNum) ||
                        (window.state.currentYear === realYearNum && window.state.currentMonth === realMonthNum && d < realDayNum));

        const dayReport = getDayReport(d);
        const activeManiCount = countReport(dayReport).totalMani;

        const isHolidayDraft = normalizeDayList(window.state.localHolidaysDraft[staffName]).includes(d);
        if (isHolidayDraft) {
            assignedShop = '<span style="color:var(--danger); font-weight:bold;">放假要求 🏖️</span>';
            assignedTime = '<span style="color:var(--danger); font-size:11px;">(待存/放假)</span>';
        } else {
            ALL_SHOPS.forEach(s => {
                (dayReport[s] || []).forEach(slot => {
                    if (slot.name && slot.name.replace(/\s+/g, '') === staffName.replace(/\s+/g, '')) {
                        assignedShop = `<b style="color:var(--primary);">${s} 店</b>`;
                        let tClean = slot.time || '';
                        if (tClean.includes('(')) {
                            const m = tClean.match(/\(([^)]+)\)/);
                            if (m && m[1]) tClean = m[1];
                        }
                        assignedTime = `<span style="font-weight:bold; color:#1e3a8a;">${escapeHtml(tClean)}</span>`;
                    }
                });
            });
        }

        const currentNote = (window.state.notes && window.state.notes[staffName] && window.state.notes[staffName][`day_${d}`]) ? window.state.notes[staffName][`day_${d}`] : '';
        let btnHtml = "";
        let inputDisabledHtml = "";

        if (isPastDay && !isManager) {
            const lockedActive = isHolidayDraft ? 'active' : '';
            btnHtml = `<button class="holiday-btn locked ${lockedActive}" disabled>已鎖</button>`;
            inputDisabledHtml = `disabled style="background:#f3f4f6; color:#9ca3af; cursor:not-allowed;"`;
        } else {
            const activeClass = isHolidayDraft ? 'active' : '';
            btnHtml = `<button class="holiday-btn holiday-toggle-btn ${activeClass}" data-staff="${escapeHtml(staffName)}" data-day="${d}">放假</button>`;
        }

        let maniBadgeStyle = "background:#cef7e5; color:#03543f;";
        if (activeManiCount <= settingNumber(window.state.settings.limitLow, 12)) maniBadgeStyle = "background:#fde8e8; color:#9b1c1c; font-weight:bold;";

        tbody.innerHTML += `<tr><td style="text-align:center; font-weight:bold; ${isPastDay ? 'color:#9ca3af;' : ''}">${isPastDay ? '🔒 ' : ''}${d} 日</td><td style="text-align:center; ${isWknd}">${window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d)}</td><td style="text-align:center;"><span style="padding:2px 6px; border-radius:6px; font-size:11px; ${maniBadgeStyle}">${activeManiCount} 師</span></td><td style="text-align:center;">${assignedShop}</td><td style="text-align:center;">${assignedTime}</td><td style="text-align:center;">${btnHtml}</td><td><input type="text" class="calendar-special-note-input" data-day="${d}" data-staff="${escapeHtml(staffName)}" ${inputDisabledHtml} value="${escapeHtml(currentNote)}" placeholder="鍵入特殊備註..."></td></tr>`;
    }
    tbody.querySelectorAll('.holiday-toggle-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            if (typeof window.toggleLocalHolidayDraft === 'function') {
                window.toggleLocalHolidayDraft(this.getAttribute('data-staff'), parseInt(this.getAttribute('data-day'), 10), this);
            }
        });
    });
}

// 一鍵反選假期：過去日子同已手動微調日子唔郁（管理員除外過去日子）；員工只可以反選自己
function invertIndividualEmployeeHolidays() {
    const staffSelect = document.getElementById('my-month-staff-select');
    const staffName = staffSelect ? staffSelect.value : null;
    if (!staffName) return;
    if (window.state.currentRole === 'employee' && window.loggedInEmployeeName &&
        staffName !== window.loggedInEmployeeName) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('🔒 權限不足', '員工只可以修改自己嘅放假申請。', '⚠️');
        return;
    }
    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
    const now = new Date();
    const isManager = (window.state.currentRole === 'manager');
    const current = normalizeDayList(window.state.localHolidaysDraft[staffName]);
    const inverted = [];
    for (let d = 1; d <= totalDays; d++) {
        const isPastDay = (window.state.currentYear < now.getFullYear() ||
            (window.state.currentYear === now.getFullYear() && window.state.currentMonth < now.getMonth() + 1) ||
            (window.state.currentYear === now.getFullYear() && window.state.currentMonth === now.getMonth() + 1 && d < now.getDate()));
        const hasOverride = !!(window.state.overrides && window.state.overrides[`day_${d}`]);
        if ((isPastDay && !isManager) || hasOverride) {
            if (current.includes(d)) inverted.push(d);
        } else if (!current.includes(d)) {
            inverted.push(d);
        }
    }
    window.state.localHolidaysDraft[staffName] = inverted;
    holidaysDraftDirty = true;
    renderIndividualMonthCalendar();
    if (typeof window.showToastMessage === 'function') window.showToastMessage('🔄 已反選假期，記得撳儲存提交。');
}

function renderHolidayTable() {
    const headerRow = document.getElementById('holiday-table-header-row');
    const tbody = document.getElementById('holiday-table-body');
    if (!headerRow || !tbody) return;

    headerRow.innerHTML = '';
    tbody.innerHTML = '';
    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
    headerRow.innerHTML += `<th class="sticky-col">員工放假總覽 📊</th>`;

    for (let d = 1; d <= totalDays; d++) {
        const counts = countReport(getDayReport(d));
        headerRow.innerHTML += `<th style="text-align:center; min-width:42px; background:#f8fafc; padding:6px 4px;"><span style="font-size:9px; color:var(--primary); display:block; font-weight:900;">${counts.totalMani}師</span><span style="font-size:9px; color:#0d9488; display:block; font-weight:900; margin-bottom:2px;">${counts.totalApp}徒</span><b style="font-size:12px; color:#111827;">${d}</b><br><span style="font-size:9px; font-weight:normal; color:#6b7280;">${window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d)}</span></th>`;
    }

    (window.state.employees || []).forEach(emp => {
        let dotsHtml = '';
        const userHols = normalizeDayList((window.state.holidays || {})[emp.name]).filter(d => d <= totalDays);
        for (let d = 1; d <= totalDays; d++) {
            const isActive = userHols.includes(d) ? 'active' : '';
            const dotText = userHols.includes(d) ? '假' : '-';
            dotsHtml += `<td><span class="holiday-display-dot ${isActive}">${dotText}</span></td>`;
        }
        tbody.innerHTML += `<tr><td class="sticky-col"><span class="count-badge">${userHols.length}天</span><b style="font-size:13px;">${escapeHtml(emp.name)}</b></td>${dotsHtml}</tr>`;
    });
}

// 經理強制儲存放假表（舊版按鈕無對應函數，補返）：將草稿發佈做正式放假表
function saveHolidayData() {
    if (window.state.currentRole !== 'manager') {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('🔒 權限不足', '只有管理員可以強制儲存並發佈放假表。', '⚠️');
        return;
    }
    const draft = normalizeHolidays(window.state.localHolidaysDraft || {});
    const totalLeaveDays = Object.values(draft).reduce((sum, days) => sum + (Array.isArray(days) ? days.length : 0), 0);
    if (totalLeaveDays === 0 && !confirm('放假表草稿係空嘅，確定要發佈空放假表，覆蓋現有資料？')) return;
    window.state.holidays = JSON.parse(JSON.stringify(draft));
    window.state.localHolidaysDraft = JSON.parse(JSON.stringify(draft));
    holidaysDraftDirty = false;
    const monthKey = currentMonthKey();
    if (window.isCloudMode && window.database) {
        window.database.ref(`${DB_PREFIX}holidays/${monthKey}`).set(window.state.holidays);
        if (typeof window.showToastMessage === 'function') window.showToastMessage('🏖️ 放假表已發佈至雲端！');
    } else {
        try { localStorage.setItem(`${DB_PREFIX}holidays_${monthKey}`, JSON.stringify(window.state.holidays)); } catch (e) { /* 忽略 */ }
        if (typeof window.showToastMessage === 'function') window.showToastMessage('💾 放假表已儲存至本地！');
    }
    triggerSafeUIRender();
}

function renderMonthlyAnalysis() {
    const tbody = document.getElementById('analysis-table-body');
    const lowBody = document.getElementById('low-staff-table-body');
    const highBody = document.getElementById('high-staff-table-body');
    if (!tbody) return;

    tbody.innerHTML = '';
    if (lowBody) lowBody.innerHTML = '';
    if (highBody) highBody.innerHTML = '';

    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
    let lowStaffHtml = "";
    let highStaffHtml = "";

    for (let d = 1; d <= totalDays; d++) {
        const counts = countReport(getDayReport(d));
        const totalWorkingMani = counts.totalMani;
        const totalWorkingApprentices = counts.totalApp;
        let alertBgClass = "bg-alert-red";
        if (totalWorkingMani > settingNumber(window.state.settings.limitLow, 12)) alertBgClass = "bg-alert-lightgreen";
        if (totalWorkingMani >= settingNumber(window.state.settings.limitHigh, 15)) alertBgClass = "bg-alert-darkgreen";

        const isWknd = window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d) === '日' ? 'background:#fef2f2; font-weight:bold; color:var(--danger);' : '';
        const shopCells = ALL_SHOPS.map(shop => {
            const c = counts.perShop[shop];
            const below = c.mani < SHOP_TECH_TARGETS[shop] ? ' style="background:#fef2f2; color:#9b1c1c; font-weight:bold;"' : '';
            return `<td class="col-shops normal-cell"${below}>${c.mani}師${c.app ? ' +' + c.app + '徒' : ''}</td>`;
        }).join('');
        const rowHtml = `<tr><td style="text-align:center; font-weight:bold; width:65px;">${d} 日</td><td style="text-align:center; ${isWknd} width:55px;">${window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d)}</td><td class="col-mani ${alertBgClass}" style="width:100px;">${totalWorkingMani} 師</td><td class="col-app" style="text-align:center; background:#f0fdf4; font-weight:bold; color:#0d9488; width:100px;">${totalWorkingApprentices} 徒</td>${shopCells}</tr>`;

        tbody.innerHTML += rowHtml;
        if (totalWorkingMani <= settingNumber(window.state.settings.limitLow, 12)) lowStaffHtml += rowHtml;
        if (totalWorkingMani >= settingNumber(window.state.settings.limitHigh, 15)) highStaffHtml += rowHtml;
    }

    if (lowBody) lowBody.innerHTML = lowStaffHtml || "<tr><td style='text-align:center; padding:10px; color:#9ca3af;'>🙌 本月無美甲師 <= 告急線的日子</td></tr>";
    if (highBody) highBody.innerHTML = highStaffHtml || "<tr><td style='text-align:center; padding:10px; color:#9ca3af;'>📊 本月無美甲師 >= 充沛線的日子</td></tr>";

    renderStaffMonthSummaryTable();
}

// 分析表欄位篩選（舊版按鈕無對應函數，補返）
function applyColumnFilter(mode) {
    const show = {
        mani: mode === 'all' || mode === 'mani',
        app: mode === 'all' || mode === 'app',
        shops: mode === 'all' || mode === 'shops'
    };
    document.querySelectorAll('.col-mani').forEach(el => { el.style.display = show.mani ? '' : 'none'; });
    document.querySelectorAll('.col-app').forEach(el => { el.style.display = show.app ? '' : 'none'; });
    document.querySelectorAll('.col-shops').forEach(el => { el.style.display = show.shops ? '' : 'none'; });
    ['all', 'mani', 'app', 'shops'].forEach(m => {
        const btn = document.getElementById('filter-' + m);
        if (btn) btn.classList.toggle('active', m === mode);
    });
}

function renderStaffMonthSummaryTable() {
    const summaryBody = document.getElementById('staff-month-summary-body');
    if (!summaryBody) return;
    summaryBody.innerHTML = '';

    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);

    (window.state.employees || []).forEach(emp => {
        const leaveDays = normalizeDayList((window.state.holidays || {})[emp.name]).filter(d => d <= totalDays).length;
        const workDays = Math.max(0, totalDays - leaveDays);
        summaryBody.innerHTML += `<tr><td style="padding:6px 10px; font-weight:bold;">${escapeHtml(emp.name)}</td><td style="text-align:center; padding:6px 10px;"><span class="count-badge">${escapeHtml(emp.role)}</span></td><td style="text-align:center; padding:6px 10px; font-weight:bold; color:var(--success);">${workDays} 天</td><td style="text-align:center; padding:6px 10px; font-weight:bold; color:var(--danger);">${leaveDays} 天</td></tr>`;
    });
}

// ==================== 7. 員工管理與帳號密碼控制台 ====================
function renderEmployeeTable() {
    const tbody = document.getElementById('employee-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    const isReadonly = (window.state.currentRole !== 'manager') ? 'disabled' : '';

    (window.state.employees || []).forEach((emp) => {
        const currentRole = emp.role || 'Full-time';
        tbody.innerHTML += `<tr>
            <td style="text-align:center;"><input type="text" class="emp-id-input" ${isReadonly} value="${escapeHtml(emp.id || '')}" style="width:60px; text-align:center;"></td>
            <td><input type="text" class="emp-name-input" ${isReadonly} value="${escapeHtml(emp.name)}"></td>
            <td><select class="emp-type-select" ${isReadonly}><option value="Full-time" ${currentRole === 'Full-time' ? 'selected' : ''}>Full-time</option><option value="Part-time" ${currentRole === 'Part-time' ? 'selected' : ''}>Part-time</option><option value="學徒" ${currentRole === '學徒' ? 'selected' : ''}>學徒</option></select></td>
            <td><input type="text" class="emp-shops-input" ${isReadonly} value="${escapeHtml(migratePShops(emp.p_shops))}" placeholder="例：G2, G38A, F79A"></td>
            <td><input type="text" class="emp-times-input" ${isReadonly} value="${escapeHtml(emp.times || '')}"></td>
            <td style="text-align:center;"><input type="text" class="emp-pass-input" ${isReadonly} value="${escapeHtml(emp.password || '')}" placeholder="未設定" style="width:100px; text-align:center;"></td>
            <td><button class="btn btn-del" ${isReadonly} onclick="this.closest('tr').remove()">刪除</button></td>
        </tr>`;
    });
}

function addEmployeeRow() {
    if (window.state.currentRole !== 'manager') return;
    const tbody = document.getElementById('employee-table-body');
    if (!tbody) return;

    const existingIds = (window.state.employees || []).map(e => parseInt(e.id, 10)).filter(n => !isNaN(n));
    tbody.querySelectorAll('.emp-id-input').forEach(inp => {
        const n = parseInt(inp.value, 10);
        if (!isNaN(n)) existingIds.push(n);
    });
    const nextId = existingIds.length ? Math.max.apply(null, existingIds) + 1 : 101;
    tbody.innerHTML += `<tr>
        <td style="text-align:center;"><input type="text" class="emp-id-input" value="${nextId}" style="width:60px; text-align:center;"></td>
        <td><input type="text" class="emp-name-input" placeholder="新姓名"></td>
        <td><select class="emp-type-select"><option value="Full-time" selected>Full-time</option><option value="Part-time">Part-time</option><option value="學徒">學徒</option></select></td>
        <td><input type="text" class="emp-shops-input" value="G2, G38A, F79A"></td>
        <td><input type="text" class="emp-times-input" value="11:00, 12:00, 13:00"></td>
        <td style="text-align:center;"><input type="text" class="emp-pass-input" value="" placeholder="請設定密碼" style="width:100px; text-align:center;"></td>
        <td><button class="btn btn-del" onclick="this.closest('tr').remove()">刪除</button></td>
    </tr>`;
}

// 員工改名/刪除時，將以姓名做 key 嘅資料一齊搬/清，唔好留低幽靈資料
function migrateEmployeeIdentity(oldEmployees, newEmployees) {
    const newById = {};
    newEmployees.forEach(e => { if (e.id) newById[e.id] = e; });
    const newNames = {};
    newEmployees.forEach(e => { newNames[e.name] = true; });
    let changed = false;
    (oldEmployees || []).forEach(oldEmp => {
        const renamedTo = oldEmp.id && newById[oldEmp.id] && newById[oldEmp.id].name !== oldEmp.name
            ? newById[oldEmp.id].name : null;
        const deleted = !renamedTo && !newNames[oldEmp.name];
        if (!renamedTo && !deleted) return;
        changed = true;
        const moveKey = (obj) => {
            if (!obj || !(oldEmp.name in obj)) return;
            if (renamedTo && !(renamedTo in obj)) obj[renamedTo] = obj[oldEmp.name];
            delete obj[oldEmp.name];
        };
        moveKey(window.state.holidays);
        moveKey(window.state.localHolidaysDraft);
        moveKey(window.state.notes);
        Object.keys(window.state.overrides || {}).forEach(dayKey => {
            const report = window.state.overrides[dayKey];
            ALL_SHOPS.forEach(shop => {
                (report[shop] || []).forEach(slot => {
                    if (normalizeName(slot.name) === oldEmp.name) {
                        slot.name = renamedTo || '';
                        if (!renamedTo) slot.time = '';
                    }
                });
            });
        });
        Object.keys(window.state.pendingApprovals || {}).forEach(key => {
            const item = window.state.pendingApprovals[key];
            if (item && normalizeName(item.name) === oldEmp.name) {
                if (renamedTo) item.name = renamedTo;
                else delete window.state.pendingApprovals[key];
            }
        });
        if (window.loggedInEmployeeName === oldEmp.name) {
            window.loggedInEmployeeName = renamedTo || '';
        }
    });
    return changed;
}

function persistMonthData() {
    const monthKey = currentMonthKey();
    if (window.isCloudMode && window.database) {
        window.database.ref(`${DB_PREFIX}holidays/${monthKey}`).set(window.state.holidays);
        window.database.ref(`${DB_PREFIX}special_notes/${monthKey}`).set(window.state.notes);
        window.database.ref(`${DB_PREFIX}overrides/${monthKey}`).set(window.state.overrides);
        window.database.ref(`${DB_PREFIX}pending_approvals/${monthKey}`).set(window.state.pendingApprovals);
    } else {
        try {
            localStorage.setItem(`${DB_PREFIX}holidays_${monthKey}`, JSON.stringify(window.state.holidays));
            localStorage.setItem(`${DB_PREFIX}notes_${monthKey}`, JSON.stringify(window.state.notes));
            localStorage.setItem(`${DB_PREFIX}overrides_${monthKey}`, JSON.stringify(window.state.overrides));
            localStorage.setItem(`${DB_PREFIX}pending_approvals_${monthKey}`, JSON.stringify(window.state.pendingApprovals));
        } catch (e) { /* 忽略 */ }
    }
}

function saveEmployeeData() {
    if (!requireManager('儲存員工名單')) return;
    const rows = document.querySelectorAll('#employee-table-body tr');
    const newEmps = [];
    const problems = [];
    const seenNames = {};
    const seenIds = {};
    rows.forEach((row, rowIdx) => {
        const id = row.querySelector('.emp-id-input').value.trim();
        const name = normalizeName(row.querySelector('.emp-name-input').value);
        if (!name) { problems.push(`第 ${rowIdx + 1} 行未填姓名`); return; }
        if (seenNames[name]) problems.push(`姓名重複：${name}`);
        seenNames[name] = true;
        if (!id) problems.push(`${name} 未填員工編號`);
        else if (seenIds[id]) problems.push(`員工編號重複：${id}（${name}）`);
        seenIds[id] = true;
        const role = normalizeRole(row.querySelector('.emp-type-select').value);
        const shopsInput = row.querySelector('.emp-shops-input').value;
        const unknownShops = String(shopsInput || '').split(/[,，、]/).map(x => x.trim()).filter(Boolean)
            .filter(x => !migrateShopName(x));
        if (unknownShops.length) problems.push(`${name} 嘅可支援店舖有無法識別嘅店名：${unknownShops.join('、')}`);
        const p_shops = migratePShops(shopsInput);
        if (!p_shops) problems.push(`${name} 未有有效嘅可支援店舖（例：G2, G38A, F79A）`);
        const timesInput = row.querySelector('.emp-times-input').value;
        const times = normalizeTimesString(timesInput);
        if (!times) problems.push(`${name} 未有有效嘅上班時間（例：11:00, 12:00, 13:00，按優先次序）`);
        const password = row.querySelector('.emp-pass-input').value.trim();
        newEmps.push({ id, name, role, p_shops, times, password });
    });

    if (problems.length) {
        if (typeof window.showSafeAlert === 'function') {
            window.showSafeAlert('⚠️ 員工資料有問題，未儲存', problems.join('\n'), '🛡️');
        }
        return;
    }
    if (newEmps.length === 0) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 已攔截空名單', '員工名單係空嘅，唔會儲存，避免誤刪全體員工資料。', '🛡️');
        return;
    }

    const identityChanged = migrateEmployeeIdentity(window.state.employees, newEmps);
    window.state.employees = newEmps;
    if (window.isCloudMode && window.database) {
        window.database.ref(DB_PREFIX + 'employees').set(window.state.employees);
        if (typeof window.showToastMessage === 'function') window.showToastMessage('👥 員工名單與權限變更成功！');
    } else {
        try { localStorage.setItem(DB_PREFIX + 'employees', JSON.stringify(window.state.employees)); } catch (e) { /* 忽略 */ }
        if (typeof window.showToastMessage === 'function') window.showToastMessage('💾 本地儲存成功！');
    }
    if (identityChanged) persistMonthData();
    // 即時刷新所有相關畫面，唔使等雲端回傳/重新載入
    populateStaffDropdown();
    triggerSafeUIRender();
}

// 產生隨機數字密碼（畀管理員派畀員工，唔再用工號做密碼）
function generateRandomPassword() {
    let pwd = '';
    const cryptoObj = (typeof window !== 'undefined' && window.crypto) ? window.crypto : null;
    if (cryptoObj && cryptoObj.getRandomValues) {
        const buf = new Uint32Array(1);
        cryptoObj.getRandomValues(buf);
        pwd = String(100000 + (buf[0] % 900000));
    } else {
        pwd = String(100000 + Math.floor(Math.random() * 900000));
    }
    return pwd;
}

// 微調設定頁面的帳密控制台
window.renderSettingsAccountsList = function(empList) {
    const tbody = document.getElementById('settings-accounts-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    (empList || []).forEach(emp => {
        tbody.innerHTML += `<tr>
            <td style="padding:10px; font-weight:bold;">${escapeHtml(emp.name)}</td>
            <td style="padding:10px; text-align:center;"><input type="text" class="cfg-acc-id" data-name="${escapeHtml(emp.name)}" value="${escapeHtml(emp.id || '')}" style="width:80px; text-align:center; font-weight:bold;"></td>
            <td style="padding:10px; text-align:center;"><input type="text" class="cfg-acc-pass" data-name="${escapeHtml(emp.name)}" value="${escapeHtml(emp.password || '')}" placeholder="未設定" style="width:100px; text-align:center; font-weight:bold; color:var(--primary);"></td>
            <td style="padding:10px; text-align:center;"><button class="btn" style="padding:2px 8px; font-size:11px; background:#64748b; color:white;" onclick="this.closest('tr').querySelector('.cfg-acc-pass').value = generateRandomPassword()">隨機產生</button></td>
        </tr>`;
    });
};

function triggerRegenerateAllPasswords() {
    if (!requireManager('重設員工密碼')) return;
    if (confirm("是否要將全體員工密碼隨機重設？重設後請記低新密碼派畀員工，再撳「儲存員工帳密變更」。")) {
        const rows = document.querySelectorAll('#settings-accounts-tbody tr');
        rows.forEach(r => {
            const passInput = r.querySelector('.cfg-acc-pass');
            if (passInput) passInput.value = generateRandomPassword();
        });
    }
}

function saveEmployeesAccountsFromSettings() {
    if (!requireManager('儲存員工帳密')) return;
    const rows = document.querySelectorAll('#settings-accounts-tbody tr');
    const seenIds = {};
    const problems = [];
    const updates = [];
    rows.forEach(r => {
        const idInp = r.querySelector('.cfg-acc-id');
        const passInp = r.querySelector('.cfg-acc-pass');
        if (!idInp || !passInp) return;
        const name = idInp.getAttribute('data-name');
        const id = idInp.value.trim();
        if (!id) problems.push(`${name} 未填登入帳號`);
        else if (seenIds[id]) problems.push(`登入帳號重複：${id}`);
        seenIds[id] = true;
        updates.push({ name, id, password: passInp.value.trim() });
    });
    if (problems.length) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 帳密資料有問題，未儲存', problems.join('\n'), '🛡️');
        return;
    }
    updates.forEach(u => {
        const targetEmp = (window.state.employees || []).find(e => e.name === u.name);
        if (targetEmp) { targetEmp.id = u.id; targetEmp.password = u.password; }
    });
    if (window.isCloudMode && window.database) {
        window.database.ref(DB_PREFIX + 'employees').set(window.state.employees);
        if (typeof window.showToastMessage === 'function') window.showToastMessage("💾 全員帳號與密碼已成功發佈至雲端！");
    } else {
        try { localStorage.setItem(DB_PREFIX + 'employees', JSON.stringify(window.state.employees)); } catch (e) { /* 忽略 */ }
        if (typeof window.showToastMessage === 'function') window.showToastMessage("💾 已成功儲存至本地");
    }
    renderEmployeeTable();
}

function syncSettingsToForm() {
    const s = window.state.settings || {};
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

    setVal('cfg-web-title', s.webTitle || DEFAULT_WEB_TITLE);
    setVal('cfg-lock-day', settingNumber(s.lockDay, 26));
    setVal('cfg-max-ft-leave', settingNumber(s.maxFtLeave, 4));
    setVal('cfg-max-pt-leave', settingNumber(s.maxPtLeave, 10));
    setVal('cfg-limit-low', settingNumber(s.limitLow, 12));
    setVal('cfg-limit-high', settingNumber(s.limitHigh, 15));
    setVal('cfg-pass-manager', s.passManager || '');
    setVal('cfg-pass-employee', s.passEmployee || '');

    const titleEl = document.getElementById('web-title-tag');
    if (titleEl) titleEl.innerText = s.webTitle || DEFAULT_WEB_TITLE;
    const mainTitleEl = document.getElementById('page-main-title');
    if (mainTitleEl) mainTitleEl.innerText = s.webTitle || DEFAULT_WEB_TITLE;
}

function saveGlobalSystemSettings() {
    if (!requireManager('儲存系統設定')) return;
    const getVal = (id) => { const el = document.getElementById(id); return el ? el.value : null; };
    const num = (id, fallback) => settingNumber(getVal(id), fallback);

    const lockDay = Math.round(num('cfg-lock-day', 26));
    const maxFtLeave = Math.round(num('cfg-max-ft-leave', 4));
    const maxPtLeave = Math.round(num('cfg-max-pt-leave', 10));
    const limitLow = Math.round(num('cfg-limit-low', 12));
    const limitHigh = Math.round(num('cfg-limit-high', 15));
    const problems = [];
    if (lockDay < 1 || lockDay > 31) problems.push('月底請假鎖定日期要喺 1–31 號之間');
    if (maxFtLeave < 0 || maxPtLeave < 0) problems.push('每月放假上限唔可以係負數');
    if (limitLow < 0 || limitHigh < 0) problems.push('人手告急/充沛線唔可以係負數');
    if (limitHigh <= limitLow) problems.push('充沛線要大過告急線');
    const mgrPass = getVal('cfg-pass-manager');
    const empPass = getVal('cfg-pass-employee');
    if (mgrPass !== null && mgrPass.trim() && mgrPass.trim().length < 6) problems.push('管理員密碼最少 6 位');
    if (problems.length) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 設定有問題，未儲存', problems.join('\n'), '🛡️');
        return;
    }
    if (mgrPass !== null && !mgrPass.trim() && window.state.settings.passManager &&
        !confirm('你清空咗管理員密碼，下次登入會變返首次設定模式（任何人可用 admin 設定新密碼）。確定？')) {
        return;
    }

    window.state.settings.webTitle = (getVal('cfg-web-title') || '').trim() || DEFAULT_WEB_TITLE;
    window.state.settings.lockDay = lockDay;
    window.state.settings.maxFtLeave = maxFtLeave;
    window.state.settings.maxPtLeave = maxPtLeave;
    window.state.settings.limitLow = limitLow;
    window.state.settings.limitHigh = limitHigh;
    if (mgrPass !== null) window.state.settings.passManager = mgrPass.trim();
    if (empPass !== null) window.state.settings.passEmployee = empPass.trim();

    window.persistSystemSettings();
    if (typeof window.showToastMessage === 'function') {
        window.showToastMessage(window.isCloudMode ? "⚙️ 系統核心參數已順利覆蓋並更新！" : "💾 本地微調設定已儲存");
    }
    syncSettingsToForm();
    triggerSafeUIRender();
}

// ==================== 8. 本地降級模式與時空膠囊備份 ====================
function safeLocalParse(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

function loadLocalFallbackContext(preserveDate) {
    if (!preserveDate) calculateAutoDefaultDate();
    const monthKey = currentMonthKey();

    const localEmps = safeLocalParse(DB_PREFIX + 'employees', null);
    window.state.employees = (Array.isArray(localEmps) && localEmps.length)
        ? migrateEmployees(localEmps)
        : migrateEmployees(JSON.parse(JSON.stringify(defaultEmployeesList)));
    window.state.overrides = migrateOverrides(safeLocalParse(`${DB_PREFIX}overrides_${monthKey}`, {}));
    window.state.holidays = normalizeHolidays(safeLocalParse(`${DB_PREFIX}holidays_${monthKey}`, {}));
    window.state.notes = normalizeNotes(safeLocalParse(`${DB_PREFIX}notes_${monthKey}`, {}));
    window.state.pendingApprovals = safeLocalParse(`${DB_PREFIX}pending_approvals_${monthKey}`, {}) || {};
    window.state.settings = migrateSettings(safeLocalParse(DB_PREFIX + 'settings', null));
    if (!holidaysDraftDirty) {
        window.state.localHolidaysDraft = JSON.parse(JSON.stringify(window.state.holidays));
    }

    cloudLoads = { emp: true, hol: true, ovr: true, note: true, cfg: true };
    triggerSafeUIRender();
}

function downloadTimeCapsuleBackup() {
    if (!requireManager('下載備份')) return;
    const monthKey = currentMonthKey();
    const backupPackage = {
        backupVersion: 'V12.3-三店測試版',
        backupMonth: monthKey,
        v8_employees: window.state.employees,
        v8_holidays: window.state.holidays,
        v8_overrides: window.state.overrides,
        v8_special_notes: window.state.notes,
        v8_pending_approvals: window.state.pendingApprovals,
        v8_settings: window.state.settings
    };
    const blob = new Blob([JSON.stringify(backupPackage, null, 2)], { type: 'text/plain' });
    const anchor = document.createElement('a');
    anchor.download = `Crystal_Pavilion_Backup_[${monthKey}].txt`;
    anchor.href = window.URL.createObjectURL(blob);
    anchor.click();
    setTimeout(() => window.URL.revokeObjectURL(anchor.href), 1000);
}

function triggerBackupUploadClick() {
    if (!requireManager('導入備份')) return;
    const el = document.getElementById('time-capsule-file-injector');
    if (el) el.click();
}

function restoreFromTimeCapsule(event) {
    if (!requireManager('導入備份還原')) { event.target.value = ''; return; }
    const file = event.target.files[0];
    event.target.value = ''; // 清空，等同一檔案可以再次導入
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const pkg = JSON.parse(e.target.result);
            if (!pkg.v8_employees || !pkg.v8_holidays) {
                if (typeof window.showSafeAlert === 'function') window.showSafeAlert('❌ 備份檔格式不符', '無法解析備份檔案內容。', '⚠️');
                return;
            }
            const restoredEmployees = migrateEmployees(
                Array.isArray(pkg.v8_employees) ? pkg.v8_employees : Object.values(pkg.v8_employees || {}));
            if (restoredEmployees.length === 0) {
                if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 已攔截空備份', '備份檔入面無員工資料，唔會覆蓋現有資料。', '🛡️');
                return;
            }
            // 舊五店備份自動遷移到三店；所有資料先正規化
            const restoredOverrides = migrateOverrides(pkg.v8_overrides || {});
            const restoredHolidays = normalizeHolidays(pkg.v8_holidays);
            const restoredNotes = normalizeNotes(pkg.v8_special_notes || {});
            const restoredSettings = pkg.v8_settings ? migrateSettings(pkg.v8_settings) : null;
            const monthKeyNow = currentMonthKey();
            const monthWarning = (pkg.backupMonth && pkg.backupMonth !== monthKeyNow)
                ? `\n⚠️ 注意：呢份備份係 ${pkg.backupMonth} 嘅資料，而家顯示緊 ${monthKeyNow}，放假/微調/備註會寫入 ${monthKeyNow}。`
                : '';

            if (confirm('確定要從備份檔案全盤覆蓋現有數據？（舊五店備份會自動遷移到三店）' + monthWarning)) {
                const monthKey = currentMonthKey();
                if (window.isCloudMode && window.database) {
                    window.database.ref(DB_PREFIX + 'employees').set(restoredEmployees);
                    window.database.ref(`${DB_PREFIX}holidays/${monthKey}`).set(restoredHolidays);
                    window.database.ref(`${DB_PREFIX}overrides/${monthKey}`).set(restoredOverrides);
                    window.database.ref(`${DB_PREFIX}special_notes/${monthKey}`).set(restoredNotes);
                    if (pkg.v8_pending_approvals) window.database.ref(`${DB_PREFIX}pending_approvals/${monthKey}`).set(pkg.v8_pending_approvals);
                    if (restoredSettings) window.database.ref(DB_PREFIX + 'settings').set(restoredSettings);
                    if (typeof window.showToastMessage === 'function') window.showToastMessage('🟢 數據時空膠囊已全盤覆蓋雲端！');
                } else {
                    window.state.employees = restoredEmployees;
                    window.state.holidays = restoredHolidays;
                    window.state.localHolidaysDraft = JSON.parse(JSON.stringify(window.state.holidays));
                    window.state.overrides = restoredOverrides;
                    window.state.notes = restoredNotes;
                    if (pkg.v8_pending_approvals) window.state.pendingApprovals = pkg.v8_pending_approvals;
                    if (restoredSettings) window.state.settings = restoredSettings;
                    try {
                        localStorage.setItem(DB_PREFIX + 'employees', JSON.stringify(window.state.employees));
                        localStorage.setItem(`${DB_PREFIX}holidays_${monthKey}`, JSON.stringify(window.state.holidays));
                        localStorage.setItem(`${DB_PREFIX}overrides_${monthKey}`, JSON.stringify(window.state.overrides));
                        localStorage.setItem(`${DB_PREFIX}notes_${monthKey}`, JSON.stringify(window.state.notes));
                        localStorage.setItem(DB_PREFIX + 'settings', JSON.stringify(window.state.settings));
                    } catch (err) { /* 忽略 */ }
                    try { localStorage.setItem(`${DB_PREFIX}pending_approvals_${monthKey}`, JSON.stringify(window.state.pendingApprovals || {})); } catch (err) { /* 忽略 */ }
                    holidaysDraftDirty = false;
                    if (typeof window.showToastMessage === 'function') window.showToastMessage('🟢 備份已還原至本地！');
                    populateStaffDropdown();
                    triggerSafeUIRender();
                }
            }
        } catch (err) {
            if (typeof window.showSafeAlert === 'function') window.showSafeAlert('❌ 讀取失敗', '讀取備份檔案發生錯誤。', '⚠️');
        }
    };
    reader.readAsText(file);
}

// 頁面加載啟動引擎
window.onload = function() {
    calculateAutoDefaultDate();
    initYearMonthDropdowns();
    initFirebaseConnection();
};
