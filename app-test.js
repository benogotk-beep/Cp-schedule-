/**
* 🔮 水晶閣排班 V12.4.17 測試版 - 核心邏輯引擎 (app-test.js)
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
webTitle: "水晶閣排班 V12.4.17 測試版",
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
window.toggleHelp=function(id,btn){var el=document.getElementById(id);if(!el)return;var open=el.style.display!=='none'&&!el.hidden;el.hidden=open;el.style.display=open?'none':'block';if(btn)btn.setAttribute('aria-expanded',String(!open));try{localStorage.setItem('v12test_help_'+id,!open?'1':'0');}catch(e){}};
window.restoreHelpStates=function(){document.querySelectorAll('.help-text[id]').forEach(function(el){try{if(localStorage.getItem('v12test_help_'+el.id)==='1'){el.hidden=false;el.style.display='block';var b=document.querySelector('[aria-controls="'+el.id+'"]');if(b)b.setAttribute('aria-expanded','true');}}catch(e){}});};
document.addEventListener('DOMContentLoaded',function(){window.restoreHelpStates();});
const DB_PREFIX = 'v12test_';
window.DB_PREFIX = DB_PREFIX;
// ============================================================

// 三間店與常規人手
const ALL_SHOPS = ['F79A', 'G2', 'G38A'];
const SHOP_TECH_TARGETS = { F79A: 3, G2: 6, G38A: 6}; // 常規師傅人數（合共 15）
const SHOP_APPRENTICE_TARGETS = { F79A: 0, G2: 1, G38A: 1}; // 常規學徒人數
const SHOP_MIN_SLOTS = { F79A: 4, G2: 8, G38A: 8}; // 每店最少顯示格數（常規 + 1 後備格畀手動微調）
const SHOP_HEADER_COLORS = { F79A: '#4f46e5', G2: '#0d9488', G38A: '#d97706'};
const DEFAULT_WEB_TITLE = "水晶閣排班 V12.4.17 測試版";
const OLD_DEFAULT_WEB_TITLES = ["分店智能排班系統 V11.5-Ultimate Pro", "分店智能排班系統 V12.0-三店版", "分店智能排班系統 V12.1-三店版", "分店智能排班系統 V12.1-三店測試版", "分店智能排班系統 V12.3-三店測試版", "分店智能排班系統 V12.3.1-三店測試版", "分店智能排班系統 V12.3.2-三店測試版", "分店智能排班系統 V12.4.1-三店測試版", "分店智能排班系統 V12.4.2-三店測試版", "分店智能排班系統 V12.4.3-三店測試版", "分店智能排班系統 V12.4.4-三店測試版", "分店智能排班系統 V12.4.5-三店測試版", "分店智能排班系統 V12.4.6-三店測試版", "分店智能排班系統 V12.4.7-三店測試版", "分店智能排班系統 V12.4.8-三店測試版", "分店智能排班系統 V12.4.9-三店測試版", "分店智能排班系統 V12.4.10-三店測試版", "分店智能排班系統 V12.4.11-三店測試版", "水晶閣排班 V12.4.11 測試版"];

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
{ id: "101", name: "阿平", role: "Full-time", p_shops: "G2, G38A, F79A", times: "12:00, 13:00", skills: "nail, lash", password: ""},
{ id: "102", name: "RUBY", role: "Part-time", p_shops: "G2, G38A", times: "11:00, 18:00", skills: "nail", password: ""},
{ id: "103", name: "如意", role: "Full-time", p_shops: "F79A, G38A", times: "12:00", skills: "nail", password: ""},
{ id: "104", name: "影", role: "Full-time", p_shops: "F79A, G38A", times: "13:00, 14:00", skills: "nail", password: ""},
{ id: "105", name: "慧嫻", role: "Full-time", p_shops: "F79A, G38A", times: "13:00", skills: "nail, lash, brows", password: ""},
{ id: "106", name: "二妹", role: "Full-time", p_shops: "G2, G38A", times: "12:00, 11:00, 13:00", skills: "nail", password: ""},
{ id: "107", name: "TT", role: "Part-time", p_shops: "G38A", times: "10:30, 11:00", skills: "nail", password: ""},
{ id: "108", name: "Cici", role: "Full-time", p_shops: "G38A", times: "11:00, 12:00, 10:30", skills: "nail", password: ""},
{ id: "109", name: "珍", role: "Full-time", p_shops: "G2, G38A", times: "11:00, 12:00, 13:00", skills: "nail", password: ""},
{ id: "110", name: "Jackie", role: "Part-time", p_shops: "G38A", times: "13:00, 14:00", skills: "nail", password: ""},
{ id: "111", name: "澄澄", role: "Full-time", p_shops: "G2, G38A", times: "11:00", skills: "nail", password: ""},
{ id: "112", name: "ALICE", role: "Full-time", p_shops: "G2, G38A", times: "12:00, 13:00", skills: "nail", password: ""},
{ id: "113", name: "阿璇", role: "Full-time", p_shops: "G2, G38A, F79A", times: "13:00, 12:00", skills: "nail", password: ""},
{ id: "114", name: "Mandy婷", role: "Full-time", p_shops: "G2, G38A, F79A", times: "12:00, 11:00, 13:00", skills: "nail", password: ""},
{ id: "115", name: "妙妙", role: "Part-time", p_shops: "G2, F79A, G38A", times: "13:00, 12:00", skills: "nail, lash", password: ""},
{ id: "116", name: "葉子", role: "Full-time", p_shops: "G2, G38A", times: "12:00, 13:00", skills: "nail", password: ""},
{ id: "117", name: "Lucia", role: "Full-time", p_shops: "G2, G38A, F79A", times: "13:00, 12:00", skills: "nail", password: ""},
{ id: "118", name: "AMY", role: "Full-time", p_shops: "G2, G38A", times: "13:00, 12:00", skills: "nail, lash", password: ""},
{ id: "119", name: "小茹", role: "學徒", p_shops: "G2, G38A, F79A", times: "13:00", skills: "nail", password: ""},
{ id: "120", name: "文君", role: "學徒", p_shops: "G2, G38A", times: "11:00, 12:00, 13:00", skills: "nail, brows", password: ""}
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
String(pShops || '').split(/[,，、;；\s]+/).forEach(part => {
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
if (['老闆','紋眉專員','接待'].includes(r)) return r;
if (r === '學徒' || /^apprentice$/i.test(r)) return '學徒';
if (/^part[-\s]?time$/i.test(r) || r === '兼職') return 'Part-time';
return 'Full-time';
}
// 放假日正規化（V12.4.5 同 shared-test.js 一致）：普通放假 = 數字（28），
// 放假只做預約 = "28B"（照計放假、唔入常規排班，只返嚟做指定預約）。
// 舊版 parseInt("28B")=28 當普通放假，唔會崩潰；同日兩種並存時普通放假優先。
function holidayEntryDay(entry) {
if (entry && typeof entry === 'object') { const n = parseInt(entry.day, 10); return (n >= 1 && n <= 31) ? n : 0; }
const n = parseInt(entry, 10);
return (n >= 1 && n <= 31) ? n : 0;
}
function isBookingOnlyEntry(entry) {
if (entry && typeof entry === 'object') return !!(entry.bookingOnly || entry.type === 'booking_only' || entry.leaveType === 'booking_only');
return /^\d{1,2}B$/i.test(String(entry == null ? '' : entry).trim());
}
function normalizeDayList(days) {
let arr = [];
if (Array.isArray(days)) arr = days;
else if (days && typeof days === 'object') arr = Object.values(days);
const byDay = {};
arr.forEach(d => {
const n = holidayEntryDay(d);
if (!n) return;
const bookingOnly = isBookingOnlyEntry(d);
if (byDay[n] === undefined) byDay[n] = bookingOnly;
else if (!bookingOnly) byDay[n] = false;
});
return Object.keys(byDay).map(Number).sort((a, b) => a - b).map(n => byDay[n] ? (n + 'B') : n);
}
function holidayStatusForDay(entries, day) {
const list = normalizeDayList(entries);
const n = parseInt(day, 10);
if (list.includes(n)) return 'leave';
if (list.includes(n + 'B')) return 'booking_only';
return null;
}
function isLeaveDay(entries, day) { return holidayStatusForDay(entries, day) !== null; }
function setHolidayDayStatus(entries, day, status) {
const n = parseInt(day, 10);
const rest = normalizeDayList(entries).filter(e => holidayEntryDay(e) !== n);
if (status === 'leave') rest.push(n);
else if (status === 'booking_only') rest.push(n + 'B');
return normalizeDayList(rest);
}
function cycleHolidayDayStatus(entries, day) {
const cur = holidayStatusForDay(entries, day);
const next = cur === null ? 'leave' : (cur === 'leave' ? 'booking_only' : null);
return { entries: setHolidayDayStatus(entries, day, next), status: next };
}
window.holidayEntryDay = holidayEntryDay;
window.holidayStatusForDay = holidayStatusForDay;
window.setHolidayDayStatus = setHolidayDayStatus;
window.cycleHolidayDayStatus = cycleHolidayDayStatus;
window.normalizeDayList = normalizeDayList;
function normalizeHolidays(holidays) {
const out = {};
if (!holidays || typeof holidays !== 'object') return out;
Object.keys(holidays).forEach(name => {
const key = normalizeName(name);
if (key === '_declarations') return;
if (key) out[key] = normalizeDayList(holidays[name]);
});
const decl = normalizeLeaveDeclarations(holidays._declarations);
if (Object.keys(decl).length) out._declarations = decl;
return out;
}
// V12.4.20 假期申報狀態（同 shared.js 一致）：_declarations 存喺 holidays/<month>。
function normalizeLeaveDeclarations(raw){
const out={};
if(!raw||typeof raw!=='object')return out;
Object.keys(raw).forEach(name=>{
const key=normalizeName(name); if(!key||key.charAt(0)==='_')return;
const v=raw[name]; const status=(v&&typeof v==='object')?String(v.status||''):String(v||'');
if(status==='declared'||status==='no_leave')out[key]={status,updatedAt:(v&&v.updatedAt)||null,by:(v&&v.by)||''};
});
return out;
}
function isNoScheduleEmp(emp){
return !!(emp&&(emp.noSchedule||(window.CPShared&&window.CPShared.isNoScheduleEmployee(emp))));
}
function leaveDeclarationStatus(emp,holidaysInput,pendingInput){
if(!emp||isNoScheduleEmp(emp))return 'excluded';
const name=normalizeName(emp.name); const holidays=normalizeHolidays(holidaysInput);
const explicit=(holidays._declarations||{})[name];
if(explicit)return explicit.status;
if(normalizeDayList(holidays[name]).length)return 'declared';
const pend=pendingInput?(Array.isArray(pendingInput)?pendingInput:Object.values(pendingInput)):[];
if(pend.some(x=>x&&normalizeName(x.name)===name))return 'declared';
return 'undeclared';
}
function effectiveHolidays(employees,holidaysInput,year,month,pendingInput){
const out=normalizeHolidays(holidaysInput);
const totalDays=new Date(year,month,0).getDate();
(employees||[]).forEach(emp=>{
if(!emp||isNoScheduleEmp(emp))return;
const name=normalizeName(emp.name); if(!name)return;
if(leaveDeclarationStatus(emp,out,pendingInput)!=='undeclared')return;
if(normalizeRole(emp.role)==='Part-time')out[name]=Array.from({length:totalDays},(_,i)=>i+1);
else if(!out[name])out[name]=[];
});
return out;
}
function undeclaredLeaveEmployees(employees,holidaysInput,pendingInput){
return (employees||[]).filter(emp=>emp&&!isNoScheduleEmp(emp)&&leaveDeclarationStatus(emp,holidaysInput,pendingInput)==='undeclared')
.map(emp=>({name:normalizeName(emp.name),role:normalizeRole(emp.role),defaultStatus:normalizeRole(emp.role)==='Part-time'?'全月預設休息':'全月預設返工'}));
}
window.normalizeLeaveDeclarations=normalizeLeaveDeclarations;
window.leaveDeclarationStatus=leaveDeclarationStatus;
window.effectiveHolidays=effectiveHolidays;
window.undeclaredLeaveEmployees=undeclaredLeaveEmployees;
window.__noLeaveIntent=window.__noLeaveIntent||{};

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
const skillDefaults = { '阿平':'nail, lash', '慧嫻':'nail, lash, brows', '妙妙':'nail, lash', 'AMY':'nail, lash', '文君':'nail, brows', '阿靈':'nail, lash, brows', '小月':'brows', '巧':'nail, lash, brows' };
const skills = (window.CPShared && window.CPShared.formatSkills)
? window.CPShared.formatSkills(Object.assign({}, e, { name }))
: (String(e.skills || '').trim() || skillDefaults[name] || 'nail');
const specialInfo = window.CPShared && window.CPShared.specialStaffInfo ? window.CPShared.specialStaffInfo(name) : null;
result.push(Object.assign({}, e, {
id: String(e.id === undefined || e.id === null ? '' : e.id).trim(),
name,
role: normalizeRole(e.role && e.role !== 'Full-time' ? e.role : (specialInfo ? specialInfo.role : e.role)),
p_shops: migratePShops(e.p_shops) || (specialInfo ? 'G38A' : ''),
times: normalizeTimesString(e.times),
skills,
noSchedule: !!(e.noSchedule || specialInfo),
specialRole: String(e.specialRole || (specialInfo ? specialInfo.specialRole : '')).trim(),
password: (e.password === undefined || e.password === null)? '': String(e.password)
}));
});
return result;
}
// 班次時間字串正規化：接受 10、10:30、10：30，剔除無效時間，去重並保留優先次序
function invalidTimeParts(times) {
return String(times || '').split(/[,，、;；]/).map(x => x.trim()).filter(Boolean).filter(part => {
const t = part.replace(/：/g, ':');
const m = t.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
if (!m) return true;
return parseInt(m[1], 10) > 23 || (m[2] !== undefined && parseInt(m[2], 10) > 59);
});
}
window.invalidTimeParts = invalidTimeParts;
function normalizeTimesString(times) {
const seen = {};
const out = [];
String(times || '').split(/[,，、;；]/).forEach(part => {
const t = part.trim().replace(/：/g, ':');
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

// ==================== 寫入層：outbox + 確認後先報成功（嚴重-3/5、M10） ====================
// 有 Firebase SDK（window.database）就一律經 ref 寫入（離線時 SDK 本身會排隊），
// 同時將寫入存入 localStorage outbox：重開頁/重連後重播，唔會俾雲端舊值靜靜覆蓋。
// push 用 client 產生嘅 key 做 set，重播唔會重複建立。
// cloudWrite 回傳 Promise：resolve {confirmed:true} = 雲端已確認；
// {queued:true} = 離線排隊中（未確認，唔可以報成功）；reject = 寫入被拒。
window.__localOnlyMode = false; // 無 Firebase SDK 先係真本地模式
window.__sessionCloudVerified = false; // 本次 session 有無經雲端設定驗證
window.__cloudDataLoaded = false;
window.cloudLoadErrors = {};
const OUTBOX_KEY = DB_PREFIX + 'outbox';
function loadOutbox() {
try { const v = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); return Array.isArray(v) ? v : []; }
catch (e) { return []; }
}
function saveOutbox(list) {
try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list)); } catch (e) { /* 忽略 */ }
updateSyncIndicator();
}
window.outboxCount = function() { return loadOutbox().length; };
window.outboxHasPathPrefix = function(prefix) {
return loadOutbox().some(e => e.path === prefix || e.path.indexOf(prefix + '/') === 0 || prefix.indexOf(e.path + '/') === 0);
};
function updateSyncIndicator() {
const n = loadOutbox().length;
const ind = document.getElementById('cloud-indicator');
if (!ind) return;
if (n > 0 && !window.isCloudMode) {
ind.className = 'cloud-status status-offline';
ind.innerText = '⚠️ 離線模式：有 ' + n + ' 項修改未同步到雲端（已存本機排隊，重連後自動上傳，唔好清除瀏覽器資料）';
} else if (n > 0) {
ind.className = 'cloud-status status-offline';
ind.innerText = '⏳ 正在同步 ' + n + ' 項修改到雲端…';
}
}
window.updateSyncIndicator = updateSyncIndicator;
window.__cancelOutboxEntry = function(id) { saveOutbox(loadOutbox().filter(e => e.id !== id)); };
function fireOutboxEntry(entry) {
const ref = window.database.ref(entry.path);
if (entry.op === 'remove') return ref.remove();
if (entry.op === 'update') return ref.update(entry.value);
return ref.set(entry.value);
}
let outboxFlushing = false;
window.flushOutbox = function() {
if (!window.database || !window.isCloudMode || outboxFlushing) return Promise.resolve();
const list = loadOutbox();
if (!list.length) { updateSyncIndicator(); return Promise.resolve(); }
outboxFlushing = true;
let chain = Promise.resolve();
list.forEach(entry => {
chain = chain.then(() => fireOutboxEntry(entry).then(() => {
saveOutbox(loadOutbox().filter(e => e.id !== entry.id));
}).catch(err => {
console.error('outbox 重播失敗（' + entry.path + '）：', err && err.message ? err.message : err);
if (typeof window.showSafeAlert === 'function') {
window.showSafeAlert('⚠️ 有修改未能同步', '一項離線修改上傳雲端時被拒（' + ((err && err.message) || err) + '），已保留喺本機排隊，下次連線會再試。請檢查 Firebase Rules。', '⚠️');
}
}));
});
return chain.then(() => { outboxFlushing = false; updateSyncIndicator(); });
};
window.reportWriteError = function(label, err) {
console.error('雲端寫入失敗（' + label + '）：', err && err.message ? err.message : err);
if (typeof window.showSafeAlert === 'function') {
window.showSafeAlert('❌ 寫入雲端失敗', label + '未能寫入雲端：' + ((err && err.message) || err) + '。畫面已還原，唔好當已儲存。最常見原因係 Firebase Rules 未開放 v12test_* 寫入，請檢查後再試。', '⚠️');
}
};
// opts: {localKey, localValue} 本機鏡像；{requireOnline:true} 離線時唔發出寫入直接 reject
window.cloudWrite = function(path, op, value, opts) {
opts = opts || {};
if (opts.localKey) {
try { localStorage.setItem(opts.localKey, JSON.stringify(opts.localValue)); } catch (e) { /* 忽略 */ }
}
if (!window.database) return Promise.resolve({ confirmed: true, local: true });
if (opts.requireOnline && !window.isCloudMode) {
const err = new Error('目前未連接雲端，未能確認寫入');
err.code = 'OFFLINE_UNCONFIRMED';
return Promise.reject(err);
}
let finalPath = path;
let finalOp = op;
if (op === 'push') {
const key = window.database.ref(path).push().key;
finalPath = path + '/' + key;
finalOp = 'set';
}
const entry = { id: Date.now() + '_' + Math.random().toString(36).slice(2, 9), path: finalPath, op: finalOp, value: value === undefined ? null : value, ts: Date.now() };
saveOutbox(loadOutbox().concat([entry]));
const online = !!window.isCloudMode;
const promise = fireOutboxEntry(entry).then(() => {
// 離線發出嘅寫入：entry 由重連 flush 負責清除，唔好俾 SDK 佇列嘅確認提早清走未同步標記
if (online) saveOutbox(loadOutbox().filter(e => e.id !== entry.id));
return { confirmed: true, entryId: entry.id, key: finalPath.split('/').pop() };
}).catch(err => {
if (online) saveOutbox(loadOutbox().filter(e => e.id !== entry.id));
throw err;
});
if (!online) {
// 離線：寫入已入 SDK 佇列 + outbox，但未確認；唔好等 promise（重連先 resolve）
promise.catch(() => {});
return Promise.resolve({ queued: true, entryId: entry.id, key: finalPath.split('/').pop() });
}
return promise;
};
window.cloudWriteMany = function(writes) {
// writes: [{path, op, value, opts, label}]；全部確認先 resolve，任一失敗 reject 並附 failures
return Promise.allSettled(writes.map(w => window.cloudWrite(w.path, w.op, w.value, w.opts))).then(results => {
const failures = [];
let queued = false;
results.forEach((r, i) => {
if (r.status === 'rejected') failures.push({ label: writes[i].label || writes[i].path, error: r.reason });
else if (r.value && r.value.queued) queued = true;
});
if (failures.length) {
const err = new Error(failures.map(f => f.label + '：' + ((f.error && f.error.message) || f.error)).join('\n'));
err.failures = failures;
throw err;
}
return { confirmed: !queued, queued };
});
};
if (typeof window.addEventListener === 'function') {
window.addEventListener('beforeunload', function(e) {
if (loadOutbox().length > 0) { e.preventDefault(); e.returnValue = ''; }
});
}

// 儲存系統設定（雲端或本地）；首次設定管理員密碼同設定頁共用
window.persistSystemSettings = function() {
return window.cloudWrite(DB_PREFIX + 'settings', 'set', window.state.settings,
{ localKey: DB_PREFIX + 'settings', localValue: window.state.settings });
};
// 中-15：強制首次設定只寫 passManager 單欄，唔覆寫其他設定
window.persistManagerPasswordOnly = function(pwd) {
if (window.database) {
return window.cloudWrite(DB_PREFIX + 'settings', 'update', { passManager: pwd }, { requireOnline: true });
}
const local = safeLocalParse(DB_PREFIX + 'settings', {}) || {};
local.passManager = pwd;
try { localStorage.setItem(DB_PREFIX + 'settings', JSON.stringify(local)); } catch (e) { /* 忽略 */ }
return Promise.resolve({ confirmed: true, local: true });
};

// ==================== 3. Firebase 初始化與數據閘 ====================
let empRef, holRef, ovrRef, appRef, noteRef, cfgRef, bookRef;
let cloudLoads = { emp: false, hol: false, ovr: false, note: false, cfg: false};
let listenersMonthKey = null;
let holidaysDraftDirty = false;
let dirtyHolidayEmployees = {};
let holidaysDraftBase = {}; // 草稿基準（上次雲端已批准表），強制儲存只寫 diff
function syncDirtyFlag() { holidaysDraftDirty = Object.keys(dirtyHolidayEmployees).length > 0; }
window.markHolidaysDraftDirty = function(name) {
if (name) dirtyHolidayEmployees[name] = true;
else (window.state.employees || []).forEach(e => { dirtyHolidayEmployees[e.name] = true; });
syncDirtyFlag();
};
window.clearHolidaysDraftDirty = function(name) {
if (name) delete dirtyHolidayEmployees[name];
else dirtyHolidayEmployees = {};
syncDirtyFlag();
};
window.isHolidaysDraftDirty = function(name) {
return name ? !!dirtyHolidayEmployees[name] : holidaysDraftDirty;
};
window.dirtyHolidayEmployeeNames = function() { return Object.keys(dirtyHolidayEmployees); };
window.holidaysDraftBaseFor = function(name) { return holidaysDraftBase[name] ? holidaysDraftBase[name].slice() : null; };
window.__clearAllDrafts = function() {
dirtyHolidayEmployees = {};
syncDirtyFlag();
window.state.localHolidaysDraft = JSON.parse(JSON.stringify(window.state.holidays || {}));
holidaysDraftBase = JSON.parse(JSON.stringify(window.state.holidays || {}));
window.__noteDrafts = {};
};
window.isSettingsLoaded = function() { return !!cloudLoads.cfg; };
// V12.4.2 設定載入狀態機：pending / loaded（有設定）/ empty（確認未設定）/ error / timeout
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
const cloudLoadFlagByLabel = { employees: 'emp', holidays: 'hol', overrides: 'ovr', special_notes: 'note', settings: 'cfg' };
function onCloudReadError(label) {
    return function(err) {
        console.error('雲端讀取失敗（' + label + '）：', err && err.message ? err.message : err);
        window.cloudLoadErrors[label] = (err && err.message) ? err.message : String(err || 'unknown');
        // 嚴重-5：讀取被拒時 render gate 降級——標記該節點已處理，照渲染已有資料+警告，
        // 唔好永久停自動重繪。
        const flag = cloudLoadFlagByLabel[label];
        if (flag) cloudLoads[flag] = true;
        if (label === 'bookings') { window.__bookingsLoadError = window.cloudLoadErrors[label]; renderBookingIndicator(); }
        const ind = document.getElementById('cloud-indicator');
        if (ind) { ind.className = 'cloud-status status-offline'; ind.innerText = '⚠️ 測試版雲端讀取被拒／失敗（' + label + '），請檢查 Firebase Rules 是否開放 v12test_* 路徑'; }
        triggerSafeUIRender();
    };
}

// ===== V12.4.4 放假變更預約衝突提示 =====
// changes=[{name,date}] 新增放假日。預約未載入先載入；載入失敗攔截，唔靜靜放行。
window.__bookingsCache = window.__bookingsCache || {};
window.ensureBookingsForMonths = function(monthKeys) {
    const keys = [...new Set((monthKeys || []).filter(Boolean))];
    const jobs = keys.map(mk => {
        if (mk === currentMonthKey() && window.__bookingsLoadedMonth === mk) return Promise.resolve(window.state.bookings || []);
        if (window.__bookingsCache[mk]) return Promise.resolve(window.__bookingsCache[mk]);
        if (!window.database || !window.isCloudMode) {
            // 本地模式：只有當月 state.bookings 可信；其他月份無資料來源，視為載入失敗攔截
            if (mk === currentMonthKey()) return Promise.resolve(window.state.bookings || []);
            return Promise.reject(new Error('離線／本地模式讀唔到 ' + mk + ' 預約資料'));
        }
        return window.database.ref(DB_PREFIX + 'bookings/' + mk).once('value').then(snap => {
            const flat = window.CPShared ? window.CPShared.flattenBookings(snap.exists() ? snap.val() : {}, mk) : [];
            window.__bookingsCache[mk] = flat;
            if (mk === currentMonthKey()) { window.state.bookings = flat; window.__bookingsLoadedMonth = mk; }
            return flat;
        });
    });
    return Promise.all(jobs).then(lists => lists.flat());
};
// V12.4.5 三選一 modal（原生 confirm 得兩個掣，唔夠用）：
// 取消修改 / 照常放假（預約需另行安排）/ 放假只做預約（返嚟做完預約就走，照計放假）
window.showLeaveChoiceModal = function(head, intro, conflictText) {
    return new Promise(resolve => {
        if (!document.body) { resolve(confirm(head + '\n\n' + intro + '\n\n' + conflictText) ? 'leave' : 'cancel'); return; }
        const old = document.getElementById('leave-choice-modal');
        if (old) old.remove();
        const overlay = document.createElement('div');
        overlay.id = 'leave-choice-modal';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
        const btn = (choice, label, bg, color) =>
            '<button type="button" data-leave-choice="' + choice + '" style="display:block;width:100%;min-height:52px;margin-top:10px;padding:12px;border-radius:12px;border:0;background:' + bg + ';color:' + color + ';font-size:15px;font-weight:900;cursor:pointer;text-align:left;">' + label + '</button>';
        overlay.innerHTML = '<div style="background:#fff;border-radius:16px;max-width:520px;width:100%;max-height:88vh;overflow:auto;padding:20px;box-sizing:border-box;box-shadow:0 20px 50px rgba(0,0,0,.35);">' +
            '<div style="font-size:17px;font-weight:900;color:#9b1c1c;margin-bottom:8px;">' + escapeHtml(head) + '</div>' +
            '<div style="font-size:14px;color:#334155;margin-bottom:10px;">' + escapeHtml(intro) + '</div>' +
            '<div style="font-size:13px;color:#1e293b;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:10px;white-space:pre-line;">' + escapeHtml(conflictText) + '</div>' +
            btn('booking_only', '🟠 放假只做預約（返嚟做完預約就走，當日照計放假）', '#ea580c', '#fff') +
            btn('leave', '🏖️ 照常放假（預約需另行安排客人）', '#dc2626', '#fff') +
            btn('cancel', '↩️ 取消修改（放假維持不變）', '#e5e7eb', '#111827') +
            '</div>';
        document.body.appendChild(overlay);
        const done = choice => { overlay.remove(); document.removeEventListener('keydown', onKey); resolve(choice); };
        const onKey = e => { if (e.key === 'Escape') done('cancel'); };
        document.addEventListener('keydown', onKey);
        overlay.addEventListener('click', e => {
            const b = e.target.closest ? e.target.closest('[data-leave-choice]') : null;
            if (b) done(b.getAttribute('data-leave-choice'));
            else if (e.target === overlay) done('cancel');
        });
        const first = overlay.querySelector('[data-leave-choice="booking_only"]');
        if (first && first.focus) first.focus();
    });
};
// 回傳 Promise<{choice:'cancel'|'leave'|'booking_only', conflicts:[...]}>
// 無衝突直接 choice='leave'（照原計劃儲存）；載入失敗 choice='cancel' 已攔截。
window.confirmLeaveBookingConflicts = function(changes, opts) {
    opts = opts || {};
    const list = (changes || []).filter(c => c && c.name && c.date);
    if (!list.length) return Promise.resolve({ choice: 'leave', conflicts: [] });
    if (!window.CPShared || !window.CPShared.leaveBookingConflicts) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 未能檢查預約', '共用核心未載入，為免改放假撞預約而無提示，今次未儲存。請重新整理頁面再試。', '⚠️');
        return Promise.resolve({ choice: 'cancel', conflicts: [] });
    }
    const months = list.map(c => String(c.date).slice(0, 7));
    const bookingsPromise = opts.bookings ? Promise.resolve(opts.bookings) : window.ensureBookingsForMonths(months);
    return bookingsPromise.then(bookings => {
        const conflicts = window.CPShared.leaveBookingConflicts(bookings, list);
        if (!conflicts.length) return { choice: 'leave', conflicts: [] };
        const head = opts.title || '⚠️ 放假日有指定預約';
        const intro = opts.intro || '以下員工放假當日已經有指定預約。揀「放假只做預約」：員工當日照計放假，只喺預約時間返嚟做完就走，唔入常規排班；揀「照常放假」：預約唔會自動取消或改派，要另行安排客人。';
        return window.showLeaveChoiceModal(head, intro, window.CPShared.formatLeaveBookingConflicts(conflicts, 10))
            .then(choice => ({ choice, conflicts }));
    }).catch(err => {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 未能檢查預約衝突', '預約資料載入失敗（' + ((err && err.message) || err) + '），為免改放假撞預約而無提示，今次未儲存。請檢查網絡／Firebase Rules 後再試。', '⚠️');
        return { choice: 'cancel', conflicts: [] };
    });
};
// 由 {name:[entries]} 新舊表計「新增普通放假」changes（monthKey 指定月份）。
// 新增「放假只做預約」唔使警告（預約照做）；由只做預約升級做普通放假要警告。
window.leaveAddedChanges = function(before, after, monthKey) {
    const changes = [];
    Object.keys(after || {}).forEach(name => {
        normalizeDayList(after[name]).forEach(entry => {
            const d = holidayEntryDay(entry);
            if (holidayStatusForDay(after[name], d) === 'leave' &&
                holidayStatusForDay((before || {})[name], d) !== 'leave') {
                changes.push({ name, date: monthKey + '-' + String(d).padStart(2, '0') });
            }
        });
    });
    return changes;
};
// 用戶揀「放假只做預約」時，將 holidays 物件入面衝突嗰啲 name+日 改做 booking_only。
// holidaysObj 係單月 {name:[entries]}；conflicts 日期要同 monthKey 一致先改。
window.applyBookingOnlyChoice = function(holidaysObj, conflicts, monthKey) {
    (conflicts || []).forEach(c => {
        if (monthKey && String(c.date).slice(0, 7) !== monthKey) return;
        const day = parseInt(String(c.date).slice(8, 10), 10);
        holidaysObj[c.name] = setHolidayDayStatus(holidaysObj[c.name], day, 'booking_only');
    });
    return holidaysObj;
};

window.isCloudDataReady = function() {
    if (window.__localOnlyMode || !window.database) return true;
    return !!(cloudLoads.emp && cloudLoads.cfg);
};
window.__markSettingsLoaded = function() {
    cloudLoads.cfg = true;
    window.settingsLoadState = 'loaded';
    window.settingsLoadError = '';
    delete window.cloudLoadErrors.settings;
};
window.__reregisterListeners = function() { setupFirebaseListeners(true); };

function initFirebaseConnection() {
// M1：超時計時器喺 init 就 arm，唔等連線成功；離線都唔會永遠 pending
armSettingsLoadTimeout();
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
// 嚴重-3：重連先重播 outbox，離線修改唔會俾雲端舊值覆蓋消失
window.flushOutbox();
if (typeof window.__validateSessionAgainstData === 'function') window.__validateSessionAgainstData('connected');
} else {
window.isCloudMode = false;
if (ind) {
ind.className = "cloud-status status-offline";
ind.innerText = "🧪 測試版離線模式（本地測試資料）";
}
updateSyncIndicator();
}
}, function(err) {
console.error('.info/connected 監聽失敗：', err && err.message ? err.message : err);
});
} catch (e) {
console.error("Firebase 初始化失敗：", e);
window.__localOnlyMode = true;
window.settingsLoadState = 'local';
loadLocalFallbackContext();
}
} else {
window.__localOnlyMode = true;
window.settingsLoadState = 'local';
loadLocalFallbackContext();
}
}

function setupFirebaseListeners(force) {
if (!window.database ||!window.isCloudMode) return;
const monthKey = currentMonthKey();
// 同一個月重複呼叫（例如斷線重連）唔好重複註冊 listener，亦唔好清走現有資料
if (!force && listenersMonthKey === monthKey && empRef) return;
const switchingMonth = listenersMonthKey !== null && listenersMonthKey !== monthKey;
listenersMonthKey = monthKey;
// settings 係全域節點，切月唔重置 cfg 狀態機（M1 附帶問題）
cloudLoads = { emp: false, hol: false, ovr: false, note: false, cfg: cloudLoads.cfg };
if (switchingMonth) {
    // 切換月份：先清走上個月嘅放假/微調/備註/審批，避免新資料未到之前顯示舊月份資料
    window.state.holidays = {};
    window.state.localHolidaysDraft = {};
    holidaysDraftBase = {};
    window.state.overrides = {};
    window.state.notes = {};
    window.state.pendingApprovals = {};
    window.state.bookings = [];
    dirtyHolidayEmployees = {};
    syncDirtyFlag();
    renderBookingIndicator();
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
if (window.outboxHasPathPrefix(DB_PREFIX + 'employees')) { cloudLoads.emp = true; return; }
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
window.cloudWrite(DB_PREFIX + 'employees', 'set', window.state.employees).catch(err => window.reportWriteError('預設員工名單種子', err));
}
cloudLoads.emp = true;
window.__cloudDataLoaded = true;
triggerSafeUIRender();
if (typeof window.__validateSessionAgainstData === 'function') window.__validateSessionAgainstData('employees');
}, onCloudReadError('employees'));

holRef = window.database.ref(`${DB_PREFIX}holidays/${monthKey}`);
holRef.on('value', (snapshot) => {
if (isStale()) return;
const cloudHolidays = normalizeHolidays(snapshot.exists()? snapshot.val(): {});
window.state.holidays = cloudHolidays;
// V12.4.10 並發保護：有未儲存草稿嘅員工保留舊基準，儲存時用 diff 合併最新雲端，
// 唔會將期間管理員新批嘅假期誤判做員工取消。
const nextBase = JSON.parse(JSON.stringify(cloudHolidays));
Object.keys(dirtyHolidayEmployees).forEach(name => {
if (holidaysDraftBase[name] !== undefined) nextBase[name] = holidaysDraftBase[name];
});
holidaysDraftBase = nextBase;
// 中-14：dirty 保護逐員工——未改嘅員工跟雲端更新，改咗嘅保留草稿
const mergedDraft = JSON.parse(JSON.stringify(cloudHolidays));
Object.keys(dirtyHolidayEmployees).forEach(name => {
if (window.state.localHolidaysDraft && window.state.localHolidaysDraft[name]) {
mergedDraft[name] = window.state.localHolidaysDraft[name].slice();
}
});
window.state.localHolidaysDraft = mergedDraft;
cloudLoads.hol = true;
triggerSafeUIRender();
}, onCloudReadError('holidays'));

ovrRef = window.database.ref(`${DB_PREFIX}overrides/${monthKey}`);
ovrRef.on('value', (snapshot) => {
if (isStale()) return;
if (window.outboxHasPathPrefix(DB_PREFIX + 'overrides/' + monthKey)) { cloudLoads.ovr = true; return; }
window.state.overrides = migrateOverrides(snapshot.exists()? snapshot.val(): {});
cloudLoads.ovr = true;
triggerSafeUIRender();
}, onCloudReadError('overrides'));

noteRef = window.database.ref(`${DB_PREFIX}special_notes/${monthKey}`);
noteRef.on('value', (snapshot) => {
if (isStale()) return;
if (window.outboxHasPathPrefix(DB_PREFIX + 'special_notes/' + monthKey)) { cloudLoads.note = true; return; }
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
window.__cloudDataLoaded = true;
delete window.cloudLoadErrors.settings;
triggerSafeUIRender();
if (typeof window.__validateSessionAgainstData === 'function') window.__validateSessionAgainstData('settings');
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
window.__bookingsLoadedMonth = monthKey; window.__bookingsCache = window.__bookingsCache || {}; window.__bookingsCache[monthKey] = window.state.bookings;
window.__bookingsLoadError = '';
if (typeof activeTabId === 'function' && activeTabId() === 'tab-schedule' && typeof runScheduler === 'function') runScheduler();
else renderBookingIndicator();
}, onCloudReadError('bookings'));

appRef = window.database.ref(`${DB_PREFIX}pending_approvals/${monthKey}`);
appRef.on('value', (snapshot) => {
if (isStale()) return;
if (window.outboxHasPathPrefix(DB_PREFIX + 'pending_approvals/' + monthKey)) return;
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
// V12.4.20 分析頁/放假表年月選擇同主日期同步
[['analysis-year-select','analysis-month-select'],['holiday-year-select','holiday-month-select'],['my-month-year-select','my-month-month-select']].forEach(pair=>{
const y=document.getElementById(pair[0]), m=document.getElementById(pair[1]);
if(y&&y.innerHTML!==yearOptions.join(''))y.innerHTML=yearOptions.join('');
if(m&&m.innerHTML!==monthOptions.join(''))m.innerHTML=monthOptions.join('');
if(y&&document.activeElement!==y)y.value=window.state.currentYear;
if(m&&document.activeElement!==m)m.value=window.state.currentMonth;
});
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
const monthChanged = lastContextMonthKey !== null && lastContextMonthKey !== contextKey;
if (monthChanged) {
    // 中-14：有未儲存草稿/備註時切月要確認，唔好靜靜丟棄
    const noteDirty = Object.keys(window.__noteDrafts || {}).length > 0;
    if ((holidaysDraftDirty || noteDirty) &&
        !confirm('你有未儲存嘅放假草稿／備註（' + (window.dirtyHolidayEmployeeNames().join('、') || '備註') + '），切換月份會放棄呢啲修改。確定切換？')) {
        const parts = lastContextMonthKey.split('-');
        window.state.currentYear = parseInt(parts[0], 10);
        window.state.currentMonth = parseInt(parts[1], 10);
        if (yrSel) yrSel.value = window.state.currentYear;
        if (moSel) moSel.value = window.state.currentMonth;
        const myYr = document.getElementById('my-month-year-select');
        const myMo = document.getElementById('my-month-month-select');
        if (myYr) myYr.value = window.state.currentYear;
        if (myMo) myMo.value = window.state.currentMonth;
        syncDayDropdown();
        return;
    }
    dirtyHolidayEmployees = {};
    syncDirtyFlag();
    window.__noteDrafts = {};
    // 中-14/低-6：切月即顯示載入狀態，清走舊月份排班同預約一覽，唔停留舊畫面
    const loadTxt = document.getElementById('total-working-text');
    if (loadTxt) loadTxt.innerText = '⏳ 載入緊 ' + window.state.currentYear + '年' + window.state.currentMonth + '月排班資料…';
    const reportBox = document.getElementById('shops-report-container');
    if (reportBox) reportBox.innerHTML = '<div class="card" style="text-align:center;color:#64748b;font-weight:bold;">⏳ 載入緊新月份資料…</div>';
    window.state.bookings = [];
    renderBookingIndicator();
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
holTitle.innerText = `${window.state.currentYear}年${window.state.currentMonth}月放假表`;
}
}

// V12.4.20 分析/放假表年月選擇 -> 主日期 context（載入該月資料）
window.syncMonthSelectorToMain = function(prefix) {
const y=document.getElementById(prefix+'-year-select'), m=document.getElementById(prefix+'-month-select');
const mainYr=document.getElementById('schedule-year-select'), mainMo=document.getElementById('schedule-month-select');
if(!y||!m||!mainYr||!mainMo)return;
mainYr.value=y.value; mainMo.value=m.value;
handleDateContextChange();
initYearMonthDropdowns();
};
function populateStaffDropdown() {
    const sel = document.getElementById('my-month-staff-select');
    if (!sel) return;
    const optionsHtml = (window.state.employees || []).map(e =>
        `<option value="${escapeHtml(e.name)}">${escapeHtml(e.name)} [${escapeHtml(e.role)}]</option>`).join('');
    if (sel.innerHTML === optionsHtml) return;
    const currentSelected = sel.value;
    sel.innerHTML = optionsHtml;
    const loggedIn = window.loggedInEmployeeName;
    if (window.state.currentRole === 'employee') {
        // 嚴重-2：員工身份鎖定自己；無身份一律停用選單（唯讀/封鎖）
        if (loggedIn && (window.state.employees || []).some(e => e.name === loggedIn)) {
            sel.value = loggedIn;
        }
        sel.disabled = true;
        sel.style.pointerEvents = 'none';
        sel.style.opacity = '0.75';
    } else {
        sel.disabled = false;
        sel.style.pointerEvents = '';
        sel.style.opacity = '';
        if (currentSelected && window.state.employees.some(e => e.name === currentSelected)) {
            sel.value = currentSelected;
        }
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

// V12.4.4 預約感知排班（同 shared-test.js 完全一致）：指定師傅預約係硬約束，
// 師傅去預約嗰間店、上班唔遲過第一個預約；待安排唔影響排班。
function bookingConstraintsForDay(bookingsInput, dateStr) {
    const list = Array.isArray(bookingsInput) ? bookingsInput : [];
    const map = {};
    list.forEach(b => {
        if (!b || b.date !== dateStr) return;
        const st = b.statusNormalized || String(b.status || '').toLowerCase();
        if (/cancel|取消|expired|complete|完成|no[-_ ]?show|爽約/.test(st)) return;
        const name = normalizeName(b.staffName);
        if (!name || name === '待安排' || b.unassigned) return;
        const start = extractSlotTime(b.start || b.time);
        if (!start) return;
        const shop = migrateShopName(b.shop);
        const con = map[name] || (map[name] = { name, shops: [], firstStart: start, bookings: [] });
        if (shop && !con.shops.includes(shop)) con.shops.push(shop);
        if (timeToMinutes(start) < timeToMinutes(con.firstStart)) con.firstStart = start;
        con.bookings.push({ start, end: extractSlotTime(b.end) || start, shop, serviceIds:b.serviceIds||[], assignmentMode:b.assignmentMode||'' });
    });
    Object.values(map).forEach(con => con.bookings.sort((a,b)=>timeToMinutes(a.start)-timeToMinutes(b.start)));
    return map;
}
function bookingConstraintPenalty(emp, shop, con) {
    // V12.4.7 基地店唔使等於服務店（同商場自由走動），只守上班時間約束
    if (!con) return 0;
    let penalty = 0;
    if (con.firstStart && !parseEmployeeTimes(emp).some(t => timeToMinutes(t) <= timeToMinutes(con.firstStart))) penalty += 20000000;
    return penalty;
}
function currentDateStr(dayNumber) {
    return window.state.currentYear + '-' + String(window.state.currentMonth).padStart(2,'0') + '-' + String(dayNumber).padStart(2,'0');
}
function bookingConflictWarningsForDay(report, dayNumber) {
    const warnings = [];
    const holidays = effectiveHolidays(window.state.employees, window.state.holidays, window.state.currentYear, window.state.currentMonth, window.state.pendingApprovals);
    const cons = bookingConstraintsForDay(window.state.bookings || [], currentDateStr(dayNumber));
    const slotByName = {};
    ALL_SHOPS.forEach(shop => (report && report[shop] || []).forEach(slot => {
        const name = normalizeName(slot && slot.name);
        if (name && !slotByName[name]) slotByName[name] = { shop, start: extractSlotTime(slot.time) };
    }));
    Object.values(cons).forEach(con => {
        const emp = (window.state.employees || []).find(e => normalizeName(e.name) === con.name);
        const leaveStatus = holidayStatusForDay(holidays[con.name], dayNumber);
        if (!emp) { warnings.push(`⚠️ ${con.name} 有 ${con.firstStart} 指定預約，但員工名單無此人，請確認。`); return; }
        con.bookings.forEach(b=>{ if(window.CPShared&&window.CPShared.skillAssignmentWarnings) window.CPShared.skillAssignmentWarnings(emp,b.serviceIds,null,{assignmentMode:'manual'}).forEach(w=>warnings.push(`⚠️ ${b.start} 預約技能提示：${w}`)); });
        if (emp.noSchedule || (window.CPShared&&window.CPShared.isNoScheduleEmployee(emp))) {
            if (slotByName[con.name]) warnings.push(`⚠️ ${con.name} 係不排班特殊員工，但手動微調派咗佢入常規排班（${slotByName[con.name].shop}），請移走；指定預約本身照常。`);
            return;
        }
        if (leaveStatus === 'booking_only') {
            // 跨店走動正常，移動間隔由 shared 統一查（下面）
            if (slotByName[con.name]) warnings.push(`⚠️ ${con.name} 當日放假只做預約，但手動微調派咗佢入常規排班（${slotByName[con.name].shop}），請移走或改返普通返工。`);
            return;
        }
        if (leaveStatus === 'leave') warnings.push(`⚠️ ${con.name} 當日放假，但有 ${con.firstStart} 指定預約（${con.shops.join('/')||'未定店'}），請改期或改派師傅，或改做「放假只做預約」。`);
        const times = parseEmployeeTimes(emp);
        if (times.length && !times.some(t => timeToMinutes(t) <= timeToMinutes(con.firstStart))) {
            warnings.push(`⚠️ ${con.name} 最早登記上班時間 ${times.slice().sort((a,b)=>timeToMinutes(a)-timeToMinutes(b))[0]}，遲過 ${con.firstStart} 預約，排班無法配合，請改預約時間或補登記時間。`);
        }
        const slot = slotByName[con.name];
        if (!slot) {
            if (!leaveStatus) warnings.push(`⚠️ ${con.name} 有 ${con.firstStart} 指定預約（${con.shops.join('/')||'未定店'}），但當日排班無此人，請還原自動排班或修正微調。`);
            return;
        }
        con.bookings.forEach(b => {
            // 基地≠服務店正常，唔警告
            if (slot.start && timeToMinutes(slot.start) > timeToMinutes(b.start)) warnings.push(`⚠️ 預約衝突：${con.name} ${b.start} 有預約（${b.shop||slot.shop}），但排班 ${slot.start} 先返工，客人到咗師傅未到；請將上班時間改早至 ${b.start} 或之前（登記時間內），或撳一鍵修正。`);
        });
    });
    if(window.CPShared&&window.CPShared.movementGapWarnings)window.CPShared.movementGapWarnings(window.state.bookings||[],currentDateStr(dayNumber),window.state.bookingSettings).forEach(w=>warnings.push(w));
    if(window.CPShared&&window.CPShared.customerOverlapWarnings)window.CPShared.customerOverlapWarnings(window.state.bookings||[],currentDateStr(dayNumber)).forEach(w=>warnings.push(w));
    return warnings;
}

function assignShopTechShifts(techs, shop, isSun, warnings, constraints) {
    if (!techs.length) return [];
    const categories = shopShiftCategories(shop, techs.length, isSun);
    const choices = techs.map(emp => categories.map(cat => timeChoiceForCategory(emp, cat, shop, isSun)));
    // 微小 tie-break：成本相同時保持員工名單原本次序，結果穩定唔會日日跳
    const matrix = choices.map((row, i) => row.map((c, j) => {
        const con = constraints && constraints[techs[i].name];
        const late = con && c.time && timeToMinutes(c.time) > timeToMinutes(con.firstStart) ? 5000000 : 0;
        return (c.cost + late) * 10000 + i * 100 + j;
    }));
    const assignment = minCostAssignment(matrix);
    const slots = techs.map((emp, i) => {
        const col = assignment[i];
        const cat = categories[col];
        let choice = choices[i][col];
        let catLabel = cat;
        const con = constraints && constraints[emp.name];
        if (con && choice.time && timeToMinutes(choice.time) > timeToMinutes(con.firstStart)) {
            const okTimes = parseEmployeeTimes(emp).filter(t => timeToMinutes(t) <= timeToMinutes(con.firstStart));
            if (okTimes.length) { choice = { time: okTimes[0], rank: parseEmployeeTimes(emp).indexOf(okTimes[0]), ok: true, cost: 0 }; catLabel = shiftCategoryOf(okTimes[0]); }
        }
        if (!choice.time) {
            warnings.push(`${emp.name} 未有登記上班時間，請喺員工管理補返。`);
        } else if (!choice.ok) {
            warnings.push(`${emp.name} 喺 ${shop} 無${cat}登記時間（其優先時間為 ${parseEmployeeTimes(emp).join('、')}），已用其第一選擇 ${choice.time}，請管理員確認。`);
        }
        return { name: emp.name, time: `${catLabel} (${choice.time})`, role: emp.role, _catOrder: ['早班', '中班', '晚班'].indexOf(catLabel), _idx: i };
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
        (window.state.employees || []).map(e => [e.name, e.role, e.p_shops, e.times, !!e.noSchedule]),
        window.state.holidays || {},
        (window.state.bookings || []).map(b => [b.date, b.staffName, b.shop, b.start, b.statusNormalized || b.status])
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

function calculateDayScheduleUncached(dayNumber, holidaysOverride) {
    const warnings = [];
    const isSun = new Date(window.state.currentYear, window.state.currentMonth - 1, dayNumber).getDay() === 0;
    const holidays = effectiveHolidays(window.state.employees, holidaysOverride || window.state.holidays, window.state.currentYear, window.state.currentMonth, window.state.pendingApprovals);

    const seenNames = {};
    const activeStaff = (window.state.employees || []).filter(e => {
        if (!e || !normalizeName(e.name)) return false;
        const name = normalizeName(e.name);
        if (seenNames[name]) return false; // 重複姓名只排一次
        seenNames[name] = true;
        if (e.noSchedule || (window.CPShared&&window.CPShared.isNoScheduleEmployee(e))) return false; // 特殊員工唔排班/唔計人數
        return !isLeaveDay(holidays[name], dayNumber); // 普通放假同只做預約都唔入常規排班
    }).map(e => Object.assign({}, e, { name: normalizeName(e.name), role: normalizeRole(e.role) }));
    const technicians = activeStaff.filter(e => e.role !== '學徒');
    const apprentices = activeStaff.filter(e => e.role === '學徒');
    const constraints = bookingConstraintsForDay(window.state.bookings || [], currentDateStr(dayNumber));
    const M = technicians.length;
    const targets = computeTechTargets(M);

    // --- 師傅分配：最小成本配對（中-5，取代貪心）---
    // 成本模型同 shared-test.js computeSchedule 完全一致（兩邊排班先唔會唔同）：
    // 每店「目標人數」個目標位（連該店班次類別）+ M 個溢出位；
    // 成本 = 溢出重罰 1,000,000 + 店舖優先每跌一級 500 + 班次時間成本 + 名單次序 tie-break。
    // 有可行解時必定達 3:6:6 目標；無可行解時偏差最少，警告先出。
    const assignment = {}; // name -> shop
    const techCounts = { F79A: 0, G2: 0, G38A: 0 };
    technicians.forEach(emp => {
        if (!migratePShops(emp.p_shops)) {
            warnings.push(`${emp.name} 未有登記可去店舖，已暫派 G2，請喺員工管理補返。`);
        }
    });
    const shopsByName = {};
    technicians.forEach(emp => { shopsByName[emp.name] = eligibleShops(emp); });
    if (technicians.length) {
        const M = technicians.length;
        const slots = [];
        ALL_SHOPS.forEach(shop => {
            shopShiftCategories(shop, targets[shop], isSun).forEach(cat => slots.push({ shop, cat, overflow: false }));
            for (let k = 0; k < M; k++) slots.push({ shop, cat: null, overflow: true });
        });
        const matrix = technicians.map((emp, idx) => slots.map(slot => {
            const rank = shopsByName[emp.name].indexOf(slot.shop);
            if (rank < 0) return 100000000 + idx * 0.001;
            const timeCost = slot.cat
                ? timeChoiceForCategory(emp, slot.cat, slot.shop, isSun).cost
                : Math.min.apply(null, ['早班', '中班', '晚班'].map(c => timeChoiceForCategory(emp, c, slot.shop, isSun).cost));
            return (slot.overflow ? 1000000 : 0) + bookingConstraintPenalty(emp, slot.shop, constraints[emp.name]) + rank * 500 + timeCost + idx * 0.001;
        }));
        const cols = minCostAssignment(matrix);
        technicians.forEach((emp, idx) => {
            assignment[emp.name] = slots[cols[idx]].shop;
            techCounts[assignment[emp.name]]++;
        });
    }
    const deviation = ALL_SHOPS.reduce((sum, shop) => sum + Math.abs(techCounts[shop] - targets[shop]), 0);
    if (deviation > 0) {
        const nonFirst = technicians
            .filter(emp => eligibleShops(emp)[0] !== assignment[emp.name])
            .map(emp => `${emp.name}→${assignment[emp.name]}（首選 ${eligibleShops(emp)[0]}）`);
        ALL_SHOPS.forEach(shop => {
            if (techCounts[shop] !== targets[shop]) {
                warnings.push(`${shop} 師傅人數 ${techCounts[shop]}，${techCounts[shop] < targets[shop] ? '低於' : '超出'}目標 ${targets[shop]}（可去店舖限制下無可行分配達到目標，已揀偏差最少嘅分配）。`);
            }
        });
        if (nonFirst.length) warnings.push(`以下師傅去非首選店舖：${nonFirst.join('、')}。`);
    }

    // --- 店舖互換優化：喺唔違反可去店舖限制下，交換兩店師傅令班次時間更啱優先次序 ---
    // 例：一間店無人有早班時間、另一間有兩個人第一選擇都係早班，交換後兩邊都啱。
    // 店舖優先次序罰分（每跌一級 500）高過時間排名一級（100），所以唔會為咗時間犧牲店舖優先；
    // 只有避唔到嘅班次類別唔啱（10000）或者店舖優先相同時，先會交換。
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
        const value = shopTimeCost(list, shop, isSun) + list.reduce((sum, emp) => sum + rankPenaltyFor(emp, shop) + bookingConstraintPenalty(emp, shop, constraints[emp.name]), 0);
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

    Object.values(constraints).forEach(con => {
        const empAll = (window.state.employees || []).find(e => normalizeName(e.name) === con.name);
        const leaveStatus = holidayStatusForDay(holidays[con.name], dayNumber);
        if (!empAll) { warnings.push(`⚠️ ${con.name} 有 ${con.firstStart} 指定預約，但員工名單無此人，請確認。`); return; }
        con.bookings.forEach(b=>{ if(window.CPShared&&window.CPShared.skillAssignmentWarnings) window.CPShared.skillAssignmentWarnings(empAll,b.serviceIds,null,{assignmentMode:'manual'}).forEach(w=>warnings.push(`⚠️ ${b.start} 預約技能提示：${w}`)); });
        if (empAll.noSchedule || (window.CPShared&&window.CPShared.isNoScheduleEmployee(empAll))) return;
        if (leaveStatus === 'booking_only') {
            // 跨店走動正常，移動間隔由 shared 統一查（下面）
            return;
        }
        if (leaveStatus === 'leave') warnings.push(`⚠️ ${con.name} 當日放假，但有 ${con.firstStart} 指定預約（${con.shops.join('/')||'未定店'}），請改期或改派師傅，或改做「放假只做預約」。`);
        const times = parseEmployeeTimes(empAll);
        if (times.length && !times.some(t => timeToMinutes(t) <= timeToMinutes(con.firstStart))) {
            warnings.push(`⚠️ ${con.name} 最早登記上班時間 ${times.slice().sort((a,b)=>timeToMinutes(a)-timeToMinutes(b))[0]}，遲過 ${con.firstStart} 預約，排班無法配合，請改預約時間或補登記時間。`);
        }
    });

    if(window.CPShared&&window.CPShared.movementGapWarnings)window.CPShared.movementGapWarnings(window.state.bookings||[],currentDateStr(dayNumber),window.state.bookingSettings).forEach(w=>warnings.push(w));
    if(window.CPShared&&window.CPShared.customerOverlapWarnings)window.CPShared.customerOverlapWarnings(window.state.bookings||[],currentDateStr(dayNumber)).forEach(w=>warnings.push(w));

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
        const slots = assignShopTechShifts(shopTechs[shop], shop, isSun, warnings, constraints);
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
    let totalMani = 0, totalApp = 0, totalGhost = 0;
    const countedGlobally = {};
    ALL_SHOPS.forEach(shop => {
        let mani = 0, app = 0, ghost = 0;
        const countedInShop = {};
        (report[shop] || []).forEach(slot => {
            const name = normalizeName(slot && slot.name);
            if (!name || countedInShop[name] || countedGlobally[name]) return; // 重複格唔重複計人
            countedInShop[name] = true;
            countedGlobally[name] = true;
            const staff = (window.state.employees || []).find(e => normalizeName(e.name) === name);
            if (!staff) ghost++; // 低-2：已刪除員工唔計師傅/學徒（警告由 validateReportConsistency 出）
            else if (staff.noSchedule) { /* 特殊員工唔計常規人數 */ }
            else if (normalizeRole(staff.role) === '學徒') app++;
            else mani++;
        });
        perShop[shop] = { mani, app, ghost };
        totalMani += mani;
        totalApp += app;
        totalGhost += ghost;
    });
    return { perShop, totalMani, totalApp, totalGhost };
}

// 檢查手動微調有無矛盾：重複派人、派咗放假嘅人、已刪除員工
function extractSlotTime(value) {
    const m = String(value || '').match(/(\d{1,2}):(\d{2})/);
    if (!m) return '';
    const h = parseInt(m[1], 10), min = parseInt(m[2], 10);
    if (h > 23 || min > 59) return '';
    return h + ':' + (min < 10 ? '0' + min : min);
}
window.extractSlotTime = extractSlotTime;

// 檢查手動微調有無矛盾：重複、放假、已刪除、唔合資格店舖、學徒喺 F79A、
// 時間格式/未登記時間/無時間（中-6；管理員可覆寫，但警告留痕顯示）
function validateReportConsistency(report, dayNumber) {
    const warnings = [];
    const holidays = effectiveHolidays(window.state.employees, window.state.holidays, window.state.currentYear, window.state.currentMonth, window.state.pendingApprovals);
    const seen = {};
    ALL_SHOPS.forEach(shop => {
        (report[shop] || []).forEach(slot => {
            const name = normalizeName(slot && slot.name);
            if (!name) return;
            if (seen[name]) warnings.push(`${name} 喺手動微調入面重複出現（${seen[name]} 同 ${shop}），人數只計一次，請修正。`);
            else seen[name] = shop;
            const staff = (window.state.employees || []).find(e => normalizeName(e.name) === name);
            if (!staff) {
                warnings.push(`${name} 喺 ${shop} 手動微調入面，但員工名單已無此人，請修正或還原自動排班。`);
                return;
            }
            if (staff.noSchedule) { warnings.push(`${name} 係不排班特殊員工，但手動微調派咗佢入常規排班（${shop}），請移走；指定預約本身照常。`); return; }
            if (holidayStatusForDay(holidays[name], dayNumber) === 'leave') warnings.push(`${name} 當日放假，但手動微調仍派佢去 ${shop}，請確認。`);
            else if (holidayStatusForDay(holidays[name], dayNumber) === 'booking_only') warnings.push(`${name} 當日放假只做預約，但手動微調派咗佢入常規排班（${shop}），請移走或改返普通返工。`);
            if (!eligibleShops(staff).includes(shop)) {
                warnings.push(`${name} 唔合資格去 ${shop}（可去店舖：${eligibleShops(staff).join('、')}），手動微調已覆寫，請確認。`);
            }
            if (normalizeRole(staff.role) === '學徒' && shop === 'F79A') {
                warnings.push(`學徒 ${name} 喺 F79A（常規學徒應喺 G2 / G38A），請確認。`);
            }
            const rawTime = String(slot.time || '').trim();
            const t = extractSlotTime(rawTime);
            if (!rawTime) warnings.push(`${name} 喺 ${shop} 未有班次時間，請補返。`);
            else if (!t) warnings.push(`${name} 喺 ${shop} 嘅時間「${rawTime}」格式唔啱（例：11:00），請修正。`);
            else if (!parseEmployeeTimes(staff).includes(t)) {
                warnings.push(`${name} 喺 ${shop} 嘅時間 ${t} 唔係其登記時間（${parseEmployeeTimes(staff).join('、') || '未登記'}），手動微調已覆寫，請確認。`);
            }
        });
    });
    return warnings.concat(bookingConflictWarningsForDay(report, dayNumber));
}

function runScheduler() {
    const holidays = effectiveHolidays(window.state.employees, window.state.holidays, window.state.currentYear, window.state.currentMonth, window.state.pendingApprovals);
    const leavesToday = [];
    const bookingOnlyToday = [];
    (window.state.employees || []).filter(emp => !emp.noSchedule).forEach(emp => {
        const st = holidayStatusForDay(holidays[normalizeName(emp.name)], window.state.currentDay);
        if (st === 'leave') leavesToday.push(emp.name);
        else if (st === 'booking_only') bookingOnlyToday.push(emp.name);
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
        txtEl.innerHTML = `${dateLabel} 師傅：<b>${counts.totalMani}</b> 人 ｜ 學徒：<b>${counts.totalApp}</b> 人 ｜ 總上班：<b>${counts.totalMani + counts.totalApp}</b> 人${modeNote}`;
    }
    const leaveEl = document.getElementById('today-leave-names-box');
    if (leaveEl) {
        const windows = (window.CPShared && window.CPShared.bookingOnlyWindows)
            ? window.CPShared.bookingOnlyWindows(window.state.bookings || [], window.state.holidays, currentDateStr(window.state.currentDay)) : [];
        const winByName = {};
        windows.forEach(w => { winByName[w.name] = w; });
        const boText = bookingOnlyToday.map(name => winByName[name]
            ? name + '（' + winByName[name].label + '）'
            : name + '（今日無預約）').join(', ');
        leaveEl.innerHTML = `今日放假：${leavesToday.length > 0 ? escapeHtml(leavesToday.join(', ')) : '無'}` +
            (bookingOnlyToday.length ? `<br><span style="color:#c2410c;">🟠 放假只做預約（照計放假，唔入常規排班）：${escapeHtml(boText)}</span>` : '');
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
    el.innerHTML = `<div style="font-weight:900;color:#9d174d;margin-bottom:8px">💅 ${date} 預約</div>` +
      (window.__bookingsLoadError ? `<div style="color:#9b1c1c;font-weight:bold;margin-bottom:6px">⚠️ 預約資料讀取失敗（${escapeHtml(window.__bookingsLoadError)}），以下可能唔係最新。</div>` : '') +
      ALL_SHOPS.map(shop => {
        const list = grouped[shop] || [];
        return `<div style="margin:6px 0"><b>${shop}（${list.length}）</b>：` +
          (list.length ? list.map(b => `${escapeHtml(b.start)} ${escapeHtml(b.staffName)}・${escapeHtml(b.customer)}${b.statusNormalized==='held'?'（預留中）':''}`).join('；') : '暫時無預約') + '</div>';
      }).join('') +
      ((grouped.unknown && grouped.unknown.length) ? `<div style="color:#92400e;font-weight:bold">⚠️ ${grouped.unknown.length} 個舊預約無分店資料，請去管理頁處理。</div>` : '') +
      bookingOnlyHtml(date) +
      bookingConflictHtml();
}
window.renderBookingIndicator = renderBookingIndicator;
// 🟠 放假只做預約專區：邊個、邊間店、幾點至幾點（做完走，唔入常規名單）
function bookingOnlyHtml(date) {
    if (!window.CPShared) return '';
    const windows = window.CPShared.bookingOnlyWindows ? window.CPShared.bookingOnlyWindows(window.state.bookings || [], window.state.holidays, date) : [];
    const special = window.CPShared.specialBookingWindows ? window.CPShared.specialBookingWindows(window.state.bookings || [], window.state.employees, date) : [];
    let html = '';
    if (special.length) html += '<div style="margin-top:8px;background:#fdf2f8;border:1px solid #f9a8d4;border-radius:10px;padding:8px 10px;">' +
        '<b style="color:#9d174d;">⭐ 指定預約</b>' +
        special.map(w => '<div style="margin-top:4px;">' + escapeHtml(w.name) + (w.specialRole ? '（' + escapeHtml(w.specialRole) + '）' : '') + '：' + escapeHtml(w.label) + '</div>').join('') + '</div>';
    if (windows.length) html += '<div style="margin-top:8px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:8px 10px;">' +
        '<b style="color:#c2410c;">🟠 放假只做預約</b>' +
        windows.map(w => '<div style="margin-top:4px;">' + escapeHtml(w.name) + '：' + escapeHtml(w.label) +
            '（' + w.bookings.map(b => escapeHtml(b.start) + '–' + escapeHtml(b.end || b.start)).join('、') + '）</div>').join('') +
        '</div>';
    return html;
}
window.bookingOnlyHtml = bookingOnlyHtml;

function bookingConflictHtml() {
    const dayKey = `day_${window.state.currentDay}`;
    const hasOverride = !!(window.state.overrides && window.state.overrides[dayKey]);
    const report = hasOverride ? migrateDayOverride(window.state.overrides[dayKey]) : calculateDaySchedule(window.state.currentDay).report;
    const conflicts = bookingConflictWarningsForDay(report, window.state.currentDay);
    if (!conflicts.length) return '';
    let html = '<div style="margin-top:8px;color:#9b1c1c;font-weight:bold">' + conflicts.map(escapeHtml).join('<br>') + '</div>';
    if (hasOverride) {
        html += '<button type="button" onclick="fixBookingConflictsInOverride()" style="margin-top:8px;padding:10px 14px;border-radius:10px;border:0;background:#9d174d;color:#fff;font-weight:900;cursor:pointer">🛠️ 一鍵修正微調（上班時間配合預約）</button>';
    }
    return html;
}
// 一鍵修正：保留微調其他安排同基地店（跨店走動正常），只將
// 上班時間改到唔遲過第一個預約嘅最高優先登記時間。管理員撳先執行，唔靜靜改。
function fixBookingConflictsInOverride() {
    if (!requireManager('一鍵修正預約衝突')) return;
    const dayKey = `day_${window.state.currentDay}`;
    if (!window.state.overrides[dayKey]) return;
    const previousOverride = JSON.parse(JSON.stringify(window.state.overrides[dayKey]));
    const report = migrateDayOverride(JSON.parse(JSON.stringify(window.state.overrides[dayKey])));
    const cons = bookingConstraintsForDay(window.state.bookings || [], currentDateStr(window.state.currentDay));
    Object.values(cons).forEach(con => {
        // V12.4.7 只修正上班時間，基地店唔使搬去服務店
        if (isLeaveDay(effectiveHolidays(window.state.employees, window.state.holidays, window.state.currentYear, window.state.currentMonth, window.state.pendingApprovals)[con.name], window.state.currentDay)) return; // 放假/只做預約唔拉入常規名單
        const emp = (window.state.employees || []).find(e => normalizeName(e.name) === con.name);
        if (!emp || emp.noSchedule) return; // 特殊員工唔拉入常規名單
        const times = parseEmployeeTimes(emp);
        const okTimes = times.filter(t => timeToMinutes(t) <= timeToMinutes(con.firstStart));
        const chosen = okTimes.length ? okTimes[0] : (times.slice().sort((a,b)=>timeToMinutes(a)-timeToMinutes(b))[0] || con.firstStart);
        let found = null;
        ALL_SHOPS.forEach(shop => (report[shop] || []).forEach(slot => {
            if (normalizeName(slot.name) === con.name && !found) found = { shop, slot };
        }));
        if (!found) {
            const baseShop = eligibleShops(emp)[0] || 'G2';
            const empty = (report[baseShop] || []).find(slot => !normalizeName(slot.name));
            if (empty) { empty.name = con.name; found = { shop: baseShop, slot: empty }; }
            else { const slot = { name: con.name, time: '' }; report[baseShop].push(slot); found = { shop: baseShop, slot }; }
        }
        found.slot.time = `${shiftCategoryOf(chosen)} (${chosen})`;
    });
    window.state.overrides[dayKey] = report;
    runScheduler();
    const monthKey = currentMonthKey();
    window.cloudWrite(`${DB_PREFIX}overrides/${monthKey}/${dayKey}`, 'set', report,
        { localKey: `${DB_PREFIX}overrides_${monthKey}`, localValue: window.state.overrides })
    .then(result => {
        if (result.queued && typeof window.showToastMessage === 'function') window.showToastMessage('⚠️ 離線：修正已存本機排隊同步');
        else if (typeof window.showToastMessage === 'function') window.showToastMessage('🛠️ 已按預約修正微調');
        runScheduler();
    }).catch(err => {
        window.state.overrides[dayKey] = previousOverride;
        window.reportWriteError('一鍵修正預約衝突', err);
        runScheduler();
    });
}
window.fixBookingConflictsInOverride = fixBookingConflictsInOverride;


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
    (window.state.employees || []).filter(e => !e.noSchedule).forEach(e => {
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
            if (slot.name && !(window.state.employees || []).some(e => e.name === slot.name && !e.noSchedule)) {
                const slotEmp=(window.state.employees || []).find(e => e.name === slot.name);
                currentSelectHtml += `<option value="${escapeHtml(slot.name)}" selected>${escapeHtml(slot.name)}${slotEmp&&slotEmp.noSchedule?'（不排班特殊員工，請移走）':'（已刪除）'}</option>`;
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
        reportContainer.innerHTML += `<div class="shop-box"><div class="shop-header" style="background: ${SHOP_HEADER_COLORS[shop]};"><span>${shop}</span><span>${mani} 師傅 + ${app} 學徒（常規 ${SHOP_TECH_TARGETS[shop]} 師傅${SHOP_APPRENTICE_TARGETS[shop] ? ' + ' + SHOP_APPRENTICE_TARGETS[shop] + ' 學徒' : ''}）</span></div><div class="grid-slots">${slotsHtml}</div></div>`;
    });
}

function handleManualSlotChange(shop, index, field, value) {
    if (!requireManager('手動微調排班')) { runScheduler(); return; }
    if (!ALL_SHOPS.includes(shop) || !Number.isInteger(index) || index < 0) return;
    const dayKey = `day_${window.state.currentDay}`;
    const hadOverride = !!window.state.overrides[dayKey];
    const previousOverride = hadOverride ? JSON.parse(JSON.stringify(window.state.overrides[dayKey])) : null;
    const currentReport = hadOverride
        ? migrateDayOverride(JSON.parse(JSON.stringify(window.state.overrides[dayKey])))
        : calculateDaySchedule(window.state.currentDay).report;
    const currentSlot = (currentReport[shop] && currentReport[shop][index]) || { name: '', time: '' };
    // 低-7：無改動唔建立 override，嗰日繼續跟自動排班
    if (field === 'name' && normalizeName(value) === normalizeName(currentSlot.name)) { runScheduler(); return; }
    if (field === 'time' && String(value || '').trim() === extractSlotTime(currentSlot.time)) { runScheduler(); return; }
    if (field === 'time') {
        const raw = String(value || '').trim();
        if (raw && !extractSlotTime(raw)) {
            if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 時間格式唔啱', '「' + raw + '」唔係有效時間（例：11:00），未儲存。', '⚠️');
            runScheduler();
            return;
        }
        const slotName = normalizeName(currentSlot.name);
        const emp = (window.state.employees || []).find(e => normalizeName(e.name) === slotName);
        if (raw && emp && !parseEmployeeTimes(emp).includes(extractSlotTime(raw)) &&
            !confirm(slotName + ' 未有登記 ' + extractSlotTime(raw) + '（登記時間：' + (parseEmployeeTimes(emp).join('、') || '未登記') + '）。確定覆寫用呢個時間？')) {
            runScheduler();
            return;
        }
    }
    if (!hadOverride) {
        window.state.overrides[dayKey] = JSON.parse(JSON.stringify(currentReport));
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
            const oldTime = extractSlotTime(dayReport[shop][index].time);
            dayReport[shop][index].name = name;
            // 中-6：換人預設用新員工首選登記時間，唔再靜靜保留舊人時間；
            // 舊時間係新員工登記時間之一先問管理員保留與否
            const emp = (window.state.employees || []).find(e => e.name === name);
            const times = emp ? parseEmployeeTimes(emp) : [];
            let chosen = times.length ? times[0] : '';
            if (oldTime && times.includes(oldTime) && oldTime !== chosen &&
                confirm('保留原格時間 ' + oldTime + ' 畀 ' + name + '？\n撳「取消」會用其首選登記時間 ' + chosen + '。')) {
                chosen = oldTime;
            }
            dayReport[shop][index].time = chosen ? `${shiftCategoryOf(chosen)} (${chosen})` : '';
        } else {
            dayReport[shop][index].name = '';
            dayReport[shop][index].time = '';
        }
    } else if (field === 'time') {
        const raw = String(value || '').trim();
        dayReport[shop][index].time = raw ? `${shiftCategoryOf(extractSlotTime(raw))} (${extractSlotTime(raw)})` : '';
    } else {
        return;
    }
    const monthKey = currentMonthKey();
    refreshBadgesOnly(dayReport, validateReportConsistency(dayReport, window.state.currentDay));
    window.cloudWrite(`${DB_PREFIX}overrides/${monthKey}/${dayKey}`, 'set', dayReport,
        { localKey: `${DB_PREFIX}overrides_${monthKey}`, localValue: window.state.overrides })
    .then(result => {
        if (result.queued && typeof window.showToastMessage === 'function') {
            window.showToastMessage('⚠️ 離線：微調已存本機排隊同步，未確認上傳雲端');
        }
        runScheduler();
    }).catch(err => {
        // 嚴重-5：寫入被拒還原畫面，唔報成功
        if (previousOverride) window.state.overrides[dayKey] = previousOverride;
        else delete window.state.overrides[dayKey];
        window.reportWriteError('手動微調', err);
        runScheduler();
    });
}

function resetCurrentDayToAuto() {
    if (!requireManager('還原自動排班')) return;
    const monthKey = currentMonthKey();
    const dayKey = `day_${window.state.currentDay}`;
    if (!window.state.overrides[dayKey]) {
        if (typeof window.showToastMessage === 'function') window.showToastMessage('ℹ️ 當日已經係自動排班，無微調要還原。');
        return;
    }
    if (!confirm('確定還原 ' + window.state.currentMonth + '月' + window.state.currentDay + '日做自動排班？當日手動微調會被刪除。')) return;
    const previousOverride = JSON.parse(JSON.stringify(window.state.overrides[dayKey]));
    delete window.state.overrides[dayKey];
    runScheduler();
    window.cloudWrite(`${DB_PREFIX}overrides/${monthKey}/${dayKey}`, 'remove', null,
        { localKey: `${DB_PREFIX}overrides_${monthKey}`, localValue: window.state.overrides })
    .then(result => {
        if (result.queued && typeof window.showToastMessage === 'function') {
            window.showToastMessage('⚠️ 離線：還原已存本機排隊同步，未確認上傳雲端');
        } else if (typeof window.showToastMessage === 'function') {
            window.showToastMessage('🔄 已還原自動排班');
        }
        if (activeTabId() === 'tab-analysis') renderMonthlyAnalysis();
    }).catch(err => {
        window.state.overrides[dayKey] = previousOverride;
        window.reportWriteError('還原自動排班', err);
        runScheduler();
    });
}

// ==================== 6. 渲染表格 UI (個人月曆、放假表、人手分析) ====================
window.__noteDrafts = window.__noteDrafts || {};
function renderIndividualMonthCalendar() {
    const tbody = document.getElementById('my-month-calendar-body');
    if (!tbody) return;
    // 低-7：重繪前保存未儲存備註輸入，切頁籤/雲端更新唔會消失
    tbody.querySelectorAll('.calendar-special-note-input').forEach(inp => {
        const key = inp.getAttribute('data-staff') + '|' + inp.getAttribute('data-day');
        const saved = (window.state.notes[inp.getAttribute('data-staff')] || {})['day_' + inp.getAttribute('data-day')] || '';
        if (inp.value !== saved) window.__noteDrafts[key] = inp.value;
    });
    tbody.innerHTML = '';

    const staffSelect = document.getElementById('my-month-staff-select');
    let staffName = staffSelect ? staffSelect.value : null;
    if (window.state.currentRole === 'employee') {
        // 嚴重-2：員工只睇/改自己；無身份封鎖
        if (!window.loggedInEmployeeName) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:#9b1c1c;font-weight:bold;">🔒 未能確認員工身份，請用員工編號重新登入。</td></tr>';
            return;
        }
        staffName = window.loggedInEmployeeName;
        if (staffSelect && staffSelect.value !== staffName) staffSelect.value = staffName;
    }
    if (!staffName) return;
    const empInfo = (window.state.employees || []).find(e => e && e.name === staffName);
    const declStatus = leaveDeclarationStatus(empInfo, window.state.holidays, window.state.pendingApprovals);
    const intentKey = staffName + '|' + window.state.currentYear + '-' + window.state.currentMonth;
    const noLeaveIntent = !!(window.__noLeaveIntent && window.__noLeaveIntent[intentKey]);
    const statusBox = document.getElementById('leave-declaration-status');
    if (statusBox) {
        const roleTxt = empInfo ? normalizeRole(empInfo.role) : '';
        statusBox.innerHTML = declStatus === 'excluded' ? '⭐ 不排班特殊員工，唔使申報假期。'
            : noLeaveIntent ? '✅ 已揀「不放假」：全月返工，撳下面儲存後正式記錄。'
            : declStatus === 'no_leave' ? '✅ 本月已申報：全月不放假。'
            : declStatus === 'declared' ? '✅ 本月已申報假期（有待審申請亦計已申報）。'
            : '⚠️ 本月未申報假期：' + (roleTxt === 'Part-time' ? 'Part-time 預設全月休息，撳日子揀返工日，再儲存申報。' : 'Full-time／學徒預設全月返工；如全月不放假請撳「不放假」再儲存。');
        statusBox.style.background = declStatus === 'undeclared' && !noLeaveIntent ? '#fef3c7' : '#ecfdf5';
        statusBox.style.color = declStatus === 'undeclared' && !noLeaveIntent ? '#92400e' : '#065f46';
    }
    const ptUndeclared = declStatus === 'undeclared' && empInfo && normalizeRole(empInfo.role) === 'Part-time' && !noLeaveIntent;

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

        const rawDraftStatus = holidayStatusForDay(window.state.localHolidaysDraft[staffName], d);
        const draftStatus = (ptUndeclared && !window.isHolidaysDraftDirty(staffName)) ? 'leave' : rawDraftStatus;
        const approvedStatus = holidayStatusForDay(window.state.holidays[staffName], d);
        const pendingItem = Object.values(window.state.pendingApprovals || {}).find(x => x && x.name === staffName && Number(x.day) === d);
        const pendingStatus = (!approvedStatus && pendingItem) ? (pendingItem.leaveType === 'booking_only' ? 'booking_only' : 'leave') : null;
        const isHolidayDraft = draftStatus !== null;
        const isApprovedHoliday = approvedStatus !== null;
        if (draftStatus === 'booking_only') {
            const wins = (window.CPShared && window.CPShared.bookingOnlyWindows)
                ? window.CPShared.bookingOnlyWindows(window.state.bookings || [],
                    Object.assign({}, window.state.holidays, { [staffName]: window.state.localHolidaysDraft[staffName] }),
                    currentDateStr(d)).filter(w => w.name === staffName) : [];
            assignedShop = '<span style="color:#c2410c; font-weight:bold;">放假（只做預約）🟠</span>';
            assignedTime = '<span style="color:#c2410c; font-size:11px;">' +
                (wins.length ? escapeHtml(wins[0].label) : '(照計放假，嗰日暫無預約)') + '</span>';
        } else if (isHolidayDraft) {
            assignedShop = ptUndeclared && !window.isHolidaysDraftDirty(staffName)
                ? '<span style="color:#92400e; font-weight:bold;">未申報・預設休息</span>'
                : '<span style="color:var(--danger); font-weight:bold;">放假要求 🏖️</span>';
            assignedTime = ptUndeclared && !window.isHolidaysDraftDirty(staffName)
                ? '<span style="color:#92400e; font-size:11px;">(撳右邊揀返工)</span>'
                : '<span style="color:var(--danger); font-size:11px;">(待存/放假)</span>';
        } else if (pendingStatus) {
            assignedShop = '<span style="color:#b45309; font-weight:bold;">⏳ 待審批' + (pendingStatus === 'booking_only' ? '（只做預約）' : '放假') + '</span>';
            assignedTime = '<span style="color:#b45309; font-size:11px;">(等管理員批准；撳「撤回」可取消申請)</span>';
        } else {
            // 低-8：草稿取消已批准假期時，顯示預計店舖/時間（以無該假期推算）
            let reportForStaff = dayReport;
            let estimated = false;
            if (isApprovedHoliday && !(window.state.overrides && window.state.overrides[`day_${d}`])) {
                const hypoHolidays = JSON.parse(JSON.stringify(window.state.holidays || {}));
                hypoHolidays[staffName] = normalizeDayList(hypoHolidays[staffName]).filter(x => holidayEntryDay(x) !== d);
                reportForStaff = calculateDayScheduleUncached(d, hypoHolidays).report;
                estimated = true;
            }
            ALL_SHOPS.forEach(s => {
                (reportForStaff[s] || []).forEach(slot => {
                    if (slot.name && slot.name.replace(/\s+/g, '') === staffName.replace(/\s+/g, '')) {
                        assignedShop = `<b style="color:var(--primary);">${s} 店${estimated ? '（預計）' : ''}</b>`;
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

        const savedNote = (window.state.notes && window.state.notes[staffName] && window.state.notes[staffName][`day_${d}`]) ? window.state.notes[staffName][`day_${d}`] : '';
        const currentNote = (window.__noteDrafts[staffName + '|' + d] !== undefined) ? window.__noteDrafts[staffName + '|' + d] : savedNote;
        // 中-4：告急理由要求由資料推導（新增假期+告急），重繪後仍然標記
        const reasonRequired = isHolidayDraft && !isApprovedHoliday &&
            typeof window.isManpowerShortageOnDay === 'function' && window.isManpowerShortageOnDay(d, staffName);
        let btnHtml = "";
        let inputDisabledHtml = "";

        if (isPastDay && !isManager) {
            const lockedActive = isHolidayDraft ? 'active' : '';
            btnHtml = `<button class="holiday-btn locked ${lockedActive}" disabled>已鎖</button>`;
            inputDisabledHtml = `disabled style="background:#f3f4f6; color:#9ca3af; cursor:not-allowed;"`;
        } else {
            const activeClass = draftStatus === 'booking_only' ? 'booking-only' : (isHolidayDraft ? 'active' : (pendingStatus ? 'booking-only' : ''));
            const btnLabel = pendingStatus && !isHolidayDraft ? '撤回' : (draftStatus === 'booking_only' ? '只做預約' : '放假');
            btnHtml = `<button class="holiday-btn holiday-toggle-btn ${activeClass}" title="撳一下循環：返工 → 放假 → 放假只做預約 → 返工" data-staff="${escapeHtml(staffName)}" data-day="${d}">${btnLabel}</button>`;
        }

        let maniBadgeStyle = "background:#cef7e5; color:#03543f;";
        if (activeManiCount <= settingNumber(window.state.settings.limitLow, 12)) maniBadgeStyle = "background:#fde8e8; color:#9b1c1c; font-weight:bold;";

        tbody.innerHTML += `<tr><td style="text-align:center; font-weight:bold; ${isPastDay ? 'color:#9ca3af;' : ''}">${isPastDay ? '🔒 ' : ''}${d} 日</td><td style="text-align:center; ${isWknd}">${window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d)}</td><td style="text-align:center;"><span style="padding:2px 6px; border-radius:6px; font-size:11px; ${maniBadgeStyle}">${activeManiCount} 師</span></td><td style="text-align:center;">${assignedShop}</td><td style="text-align:center;">${assignedTime}</td><td style="text-align:center;">${btnHtml}</td><td><input type="text" class="calendar-special-note-input${reasonRequired ? ' reason-required' : ''}" data-day="${d}" data-staff="${escapeHtml(staffName)}" ${inputDisabledHtml} value="${escapeHtml(currentNote)}" placeholder="${reasonRequired ? '⚠️ 當天人手告急，此處必須填寫請假理由！' : '鍵入特殊備註...'}"></td></tr>`;
    }
    tbody.querySelectorAll('.calendar-special-note-input').forEach(inp => {
        inp.addEventListener('input', function() {
            window.__noteDrafts[this.getAttribute('data-staff') + '|' + this.getAttribute('data-day')] = this.value;
        });
    });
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
    if (window.state.currentRole === 'none') {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('🔒 未登入', '請先登入。', '⚠️');
        return;
    }
    if (window.state.currentRole === 'employee' &&
        (!window.loggedInEmployeeName || staffName !== window.loggedInEmployeeName)) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('🔒 權限不足', '員工只可以修改自己嘅放假申請。', '⚠️');
        return;
    }
    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
    const now = new Date();
    const isManager = (window.state.currentRole === 'manager');
    if (!isManager && (window.state.currentYear * 12 + window.state.currentMonth) > (now.getFullYear() * 12 + now.getMonth() + 2)) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('🔒 未開放申報', '員工只可以申報今個月同下個月嘅假期，下下個月要等下個月先申報。', '🛡️');
        return;
    }
    const current = normalizeDayList(window.state.localHolidaysDraft[staffName]);
    const inverted = [];
    for (let d = 1; d <= totalDays; d++) {
        const isPastDay = (window.state.currentYear < now.getFullYear() ||
            (window.state.currentYear === now.getFullYear() && window.state.currentMonth < now.getMonth() + 1) ||
            (window.state.currentYear === now.getFullYear() && window.state.currentMonth === now.getMonth() + 1 && d < now.getDate()));
        const hasOverride = !!(window.state.overrides && window.state.overrides[`day_${d}`]);
        const curStatus = holidayStatusForDay(current, d);
        if ((isPastDay && !isManager) || hasOverride) {
            if (curStatus) inverted.push(curStatus === 'booking_only' ? d + 'B' : d); // 鎖定日保留原狀態
        } else if (!curStatus) {
            inverted.push(d);
        }
    }
    window.state.localHolidaysDraft[staffName] = inverted;
    if (window.__noLeaveIntent) delete window.__noLeaveIntent[staffName + '|' + window.state.currentYear + '-' + window.state.currentMonth];
    window.markHolidaysDraftDirty(staffName);
    renderIndividualMonthCalendar();
    // 中-4：反選新增嘅告急日一樣要填理由（輸入欄已由資料推導標紅）
    const approved = normalizeDayList(window.state.holidays[staffName]);
    const empInv = (window.state.employees || []).find(e => e && e.name === staffName);
    const ptFirstDeclare = empInv && normalizeRole(empInv.role) === 'Part-time' &&
        leaveDeclarationStatus(empInv, window.state.holidays, window.state.pendingApprovals) === 'undeclared';
    const shortageAdded = ptFirstDeclare ? [] : inverted.map(holidayEntryDay).filter(d => holidayStatusForDay(approved, d) === null &&
        typeof window.isManpowerShortageOnDay === 'function' && window.isManpowerShortageOnDay(d, staffName));
    if (shortageAdded.length && typeof window.showSafeAlert === 'function') {
        window.showSafeAlert('⚠️ 人手告急日要填理由', shortageAdded.join('、') + ' 號人手告急，儲存前必須喺備註欄填寫請假理由。', '⚠️');
    } else if (typeof window.showToastMessage === 'function') {
        window.showToastMessage('🔄 已反選假期，記得撳儲存提交。');
    }
}

// V12.4.20 不放假：明確申報全月返工（草稿，儲存後寫入 _declarations=no_leave）
window.declareNoLeave = function() {
    const staffSelect = document.getElementById('my-month-staff-select');
    const staffName = staffSelect ? staffSelect.value : null;
    if (!staffName) return;
    if (window.state.currentRole === 'none') { window.showSafeAlert('🔒 未登入', '請先登入。', '⚠️'); return; }
    if (window.state.currentRole === 'employee' && (!window.loggedInEmployeeName || staffName !== window.loggedInEmployeeName)) {
        window.showSafeAlert('🔒 權限不足', '員工只可以申報自己嘅假期。', '⚠️'); return;
    }
    const now = new Date(); const isManager = window.state.currentRole === 'manager';
    if (!isManager && (window.state.currentYear * 12 + window.state.currentMonth) > (now.getFullYear() * 12 + now.getMonth() + 2)) {
        window.showSafeAlert('🔒 未開放申報', '員工只可以申報今個月同下個月嘅假期。', '🛡️'); return;
    }
    const emp = (window.state.employees || []).find(e => e && e.name === staffName);
    if (emp && isNoScheduleEmp(emp)) { window.showSafeAlert('⭐ 不排班員工', staffName + ' 係不排班特殊員工，唔使申報假期。', 'ℹ️'); return; }
    const approved = normalizeDayList(window.state.holidays[staffName]);
    const pastApproved = isManager ? [] : approved.filter(e => {
        const d = holidayEntryDay(e);
        return window.state.currentYear < now.getFullYear() ||
            (window.state.currentYear === now.getFullYear() && window.state.currentMonth < now.getMonth() + 1) ||
            (window.state.currentYear === now.getFullYear() && window.state.currentMonth === now.getMonth() + 1 && d < now.getDate());
    });
    if (pastApproved.length) {
        window.showSafeAlert('⚠️ 本月已有過去假期', staffName + ' 本月已有過去日子假期（' + pastApproved.map(holidayEntryDay).join('、') + ' 號），唔可以申報全月不放假；其餘日子照常申報即可。', '⚠️');
        return;
    }
    window.state.localHolidaysDraft[staffName] = isManager ? [] : pastApproved.slice();
    window.__noLeaveIntent = window.__noLeaveIntent || {};
    window.__noLeaveIntent[staffName + '|' + window.state.currentYear + '-' + window.state.currentMonth] = true;
    window.markHolidaysDraftDirty(staffName);
    renderIndividualMonthCalendar();
    if (typeof window.showToastMessage === 'function') window.showToastMessage('✅ 已揀全月不放假，記得撳儲存正式記錄。');
};

// 嚴重-4：放假表顯示草稿狀態（同已批准區分）並可點選（管理員）
window.toggleHolidayTableDraft = function(name, day) {
    if (!requireManager('修改放假表草稿')) return;
    const empT = (window.state.employees || []).find(e => e && e.name === name);
    const ptUndeclared = empT && normalizeRole(empT.role) === 'Part-time' &&
        leaveDeclarationStatus(empT, window.state.holidays, window.state.pendingApprovals) === 'undeclared' &&
        !window.isHolidaysDraftDirty(name);
    if (ptUndeclared) {
        // 未申報兼職預設全月休息：第一次撳某日 = 嗰日返工，其餘日子入草稿做休息
        const total = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
        window.state.localHolidaysDraft[name] = Array.from({length: total}, (_, i) => i + 1).filter(d => d !== day);
    } else {
        // 循環：返工 -> 放假 -> 放假只做預約（預）-> 返工
        window.state.localHolidaysDraft[name] = cycleHolidayDayStatus(window.state.localHolidaysDraft[name], day).entries;
    }
    if (window.__noLeaveIntent) delete window.__noLeaveIntent[name + '|' + window.state.currentYear + '-' + window.state.currentMonth];
    window.markHolidaysDraftDirty(name);
    const box = document.getElementById('holiday-scroll-box');
    const scrollLeft = box ? box.scrollLeft : 0;
    renderHolidayTable();
    if (box) box.scrollLeft = scrollLeft;
};

function renderHolidayTable() {
    const headerRow = document.getElementById('holiday-table-header-row');
    const tbody = document.getElementById('holiday-table-body');
    if (!headerRow || !tbody) return;

    headerRow.innerHTML = '';
    tbody.innerHTML = '';
    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
    const isManager = window.state.currentRole === 'manager';
    headerRow.innerHTML += `<th class="sticky-col">員工</th>`;

    for (let d = 1; d <= totalDays; d++) {
        const counts = countReport(getDayReport(d));
        headerRow.innerHTML += `<th style="text-align:center; min-width:42px; background:#f8fafc; padding:6px 4px;"><span style="font-size:9px; color:var(--primary); display:block; font-weight:900;">${counts.totalMani}師</span><span style="font-size:9px; color:#0d9488; display:block; font-weight:900; margin-bottom:2px;">${counts.totalApp}徒</span><b style="font-size:12px; color:#111827;">${d}</b><br><span style="font-size:9px; font-weight:normal; color:#6b7280;">${window.getDayOfWeekText(window.state.currentYear, window.state.currentMonth, d)}</span></th>`;
    }

    (window.state.employees || []).filter(emp => !emp.noSchedule).forEach(emp => {
        let dotsHtml = '';
        const approved = normalizeDayList((window.state.holidays || {})[emp.name]).filter(e => holidayEntryDay(e) <= totalDays);
        const draft = normalizeDayList((window.state.localHolidaysDraft || {})[emp.name]).filter(e => holidayEntryDay(e) <= totalDays);
        const declSt = leaveDeclarationStatus(emp, window.state.holidays, window.state.pendingApprovals);
        const ptUndeclaredRow = declSt === 'undeclared' && normalizeRole(emp.role) === 'Part-time' && !window.isHolidaysDraftDirty(emp.name);
        for (let d = 1; d <= totalDays; d++) {
            const aSt = holidayStatusForDay(approved, d);
            const dSt = holidayStatusForDay(draft, d);
            let label = '-', cls = '', title = '返工';
            if (ptUndeclaredRow) { label = '未'; cls = 'draft-add'; title = '未申報：Part-time 預設休息（撳一下改嗰日返工）'; }
            if (aSt && aSt === dSt) {
                label = aSt === 'booking_only' ? '預' : '假';
                cls = aSt === 'booking_only' ? 'booking-only' : 'active';
                title = aSt === 'booking_only' ? '已批准：放假只做預約（照計放假）' : '已批准假期';
            } else if (dSt && !aSt) {
                label = dSt === 'booking_only' ? '待預' : '待';
                cls = dSt === 'booking_only' ? 'draft-booking-only' : 'draft-add';
                title = dSt === 'booking_only' ? '草稿新增：放假只做預約（未發佈）' : '草稿新增（未發佈）';
            } else if (aSt && !dSt) { label = '刪'; cls = 'draft-remove'; title = '草稿取消（未發佈）'; }
            else if (aSt && dSt && aSt !== dSt) {
                label = dSt === 'booking_only' ? '改預' : '改假';
                cls = 'draft-booking-only';
                title = '草稿改做' + (dSt === 'booking_only' ? '放假只做預約' : '普通放假') + '（未發佈）';
            }
            if (isManager) {
                dotsHtml += `<td><button type="button" class="holiday-display-dot holiday-dot-btn ${cls}" title="${title}，撳一下改草稿" data-holiday-name="${escapeHtml(emp.name)}" data-holiday-day="${d}">${label}</button></td>`;
            } else {
                dotsHtml += `<td><span class="holiday-display-dot ${cls}" title="${title}">${label}</span></td>`;
            }
        }
        const draftNote = JSON.stringify(draft) !== JSON.stringify(approved)
            ? `<span class="count-badge" style="background:#fef3c7;color:#92400e;">草稿 ${draft.length}天</span>` : '';
        const declBadge = declSt === 'undeclared'
            ? `<span class="count-badge" style="background:#fef3c7;color:#92400e;">未申報</span>`
            : declSt === 'no_leave' ? `<span class="count-badge" style="background:#ecfdf5;color:#065f46;">不放假</span>` : '';
        const countTxt = ptUndeclaredRow ? '全月預設休息' : approved.length + '天';
        tbody.innerHTML += `<tr><td class="sticky-col"><span class="count-badge">${countTxt}</span>${declBadge}${draftNote}<b class="holiday-emp-name">${escapeHtml(emp.name)}</b></td>${dotsHtml}</tr>`;
    });
    tbody.querySelectorAll('.holiday-dot-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            window.toggleHolidayTableDraft(this.getAttribute('data-holiday-name'), parseInt(this.getAttribute('data-holiday-day'), 10));
        });
    });
}

// 經理強制儲存放假表：只寫同基準（最新雲端已批准表）有 diff 嘅員工，
// 唔會用舊草稿全表覆蓋其他人期間批准嘅假期；幽靈 key 過濾（嚴重-4）
function saveHolidayData() {
    if (window.state.currentRole !== 'manager') {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('🔒 權限不足', '只有管理員可以強制儲存並發佈放假表。', '⚠️');
        return;
    }
    const employeeNames = (window.state.employees || []).map(e => e.name);
    const draftAll = normalizeHolidays(window.state.localHolidaysDraft || {});
    const base = normalizeHolidays(holidaysDraftBase || window.state.holidays || {});
    const changes = [];
    employeeNames.forEach(name => {
        const draftDays = normalizeDayList(draftAll[name]);
        const baseDays = normalizeDayList(base[name]);
        if (JSON.stringify(draftDays) !== JSON.stringify(baseDays)) {
            changes.push({ name, draftDays, baseDays });
        }
    });
    if (!changes.length) {
        if (typeof window.showToastMessage === 'function') window.showToastMessage('ℹ️ 放假表草稿同已批准表無分別，無嘢要發佈。');
        return;
    }
    const fmtEntry = e => holidayEntryDay(e) + (isBookingOnlyEntry(e) ? '號（只做預約）' : '號');
    const makeSummary = () => changes.map(c => {
        const added = c.draftDays.filter(e => holidayStatusForDay(c.baseDays, holidayEntryDay(e)) !== holidayStatusForDay(c.draftDays, holidayEntryDay(e)));
        const removed = c.baseDays.filter(e => holidayStatusForDay(c.draftDays, holidayEntryDay(e)) === null);
        return c.name + (added.length ? ' 設定 ' + added.map(fmtEntry).join('、') : '') + (removed.length ? ' 取消 ' + removed.map(fmtEntry).join('、') : '');
    }).join('\n');
    const monthKey = currentMonthKey();
    // 只檢查新增普通放假（新增只做預約唔警告，預約照做）
    const addedChanges = window.leaveAddedChanges(base, draftAll, monthKey)
        .filter(c => employeeNames.includes(c.name));
    // V12.4.5：三選一（取消／照常放假／放假只做預約）
    window.confirmLeaveBookingConflicts(addedChanges, { title: '⚠️ 放假表變更撞指定預約' }).then(res => {
    if (!res || res.choice === 'cancel') return;
    if (res.choice === 'booking_only') {
        window.applyBookingOnlyChoice(draftAll, res.conflicts, monthKey);
        changes.forEach(c => { c.draftDays = normalizeDayList(draftAll[c.name]); });
        // 草稿同步改做只做預約，畫面同發佈一致
        Object.keys(draftAll).forEach(name => { window.state.localHolidaysDraft[name] = draftAll[name].slice(); });
    }
    if (!confirm('確定發佈以下放假表變更？（只會更新呢啲員工，唔影響其他人）\n\n' + makeSummary())) return;
    const writes = [];
    changes.forEach(c => {
        writes.push({ path: `${DB_PREFIX}holidays/${monthKey}/${c.name}`, op: 'set', value: c.draftDays, label: c.name + ' 放假表' });
        const declVal = { status: c.draftDays.length ? 'declared' : 'no_leave', updatedAt: Date.now(), by: 'manager' };
        writes.push({ path: `${DB_PREFIX}holidays/${monthKey}/_declarations/${c.name}`, op: 'set', value: declVal, label: c.name + ' 申報狀態' });
        c.declVal = declVal;
    });
    window.cloudWriteMany(writes).then(result => {
        changes.forEach(c => {
            window.state.holidays[c.name] = c.draftDays.slice();
            window.state.holidays._declarations = window.state.holidays._declarations || {};
            window.state.holidays._declarations[c.name] = c.declVal;
            if (window.__noLeaveIntent) delete window.__noLeaveIntent[c.name + '|' + window.state.currentYear + '-' + window.state.currentMonth];
            holidaysDraftBase[c.name] = c.draftDays.slice();
            holidaysDraftBase._declarations = JSON.parse(JSON.stringify(window.state.holidays._declarations));
            window.clearHolidaysDraftDirty(c.name);
        });
        // 本機鏡像
        try { localStorage.setItem(`${DB_PREFIX}holidays_${monthKey}`, JSON.stringify(window.state.holidays)); } catch (e) { /* 忽略 */ }
        if (typeof window.showToastMessage === 'function') {
            window.showToastMessage(result.queued ? '⚠️ 離線：放假表變更已存本機排隊同步，未確認上傳雲端' : '🏖️ 放假表變更已發佈至雲端！');
        }
        triggerSafeUIRender();
    }).catch(err => {
        window.reportWriteError('放假表發佈', err);
    });
    });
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

    const aTitle = document.getElementById('analysis-title-text');
    if (aTitle) aTitle.innerText = window.state.currentYear + '年' + window.state.currentMonth + '月人手分析';
    renderUndeclaredLeaveTable();
    renderStaffMonthSummaryTable();
    // 低-1：重繪後重新套用欄位篩選
    applyColumnFilter(window.__analysisFilterMode || 'all');
}

// 分析表欄位篩選（舊版按鈕無對應函數，補返）
function applyColumnFilter(mode) {
    window.__analysisFilterMode = mode;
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

function renderUndeclaredLeaveTable() {
    const body = document.getElementById('undeclared-leave-body');
    if (!body) return;
    const list = undeclaredLeaveEmployees(window.state.employees, window.state.holidays, window.state.pendingApprovals);
    body.innerHTML = list.length ? list.map(x =>
        `<tr><td style="padding:6px 10px; font-weight:bold;">${escapeHtml(x.name)}</td><td style="text-align:center; padding:6px 10px;"><span class="count-badge">${escapeHtml(x.role)}</span></td><td style="text-align:center; padding:6px 10px; color:#92400e; font-weight:bold;">${escapeHtml(x.defaultStatus)}</td></tr>`).join('')
        : '<tr><td colspan="3" style="text-align:center; padding:10px; color:#065f46; font-weight:bold;">✅ 本月全體員工已申報（包括明確不放假）</td></tr>';
}

function renderStaffMonthSummaryTable() {
    const summaryBody = document.getElementById('staff-month-summary-body');
    if (!summaryBody) return;
    summaryBody.innerHTML = '';

    const totalDays = window.getDaysInMonthFallback(window.state.currentYear, window.state.currentMonth);
    // 低-1：出勤日數按實際排班報告計（跟手動微調），唔再用總日數減放假
    const workedByName = {};
    for (let d = 1; d <= totalDays; d++) {
        const report = getDayReport(d);
        const seenToday = {};
        ALL_SHOPS.forEach(shop => (report[shop] || []).forEach(slot => {
            const name = normalizeName(slot && slot.name);
            if (name && !seenToday[name]) { seenToday[name] = true; workedByName[name] = (workedByName[name] || 0) + 1; }
        }));
    }
    (window.state.employees || []).filter(emp => !emp.noSchedule).forEach(emp => {
        const eff = effectiveHolidays(window.state.employees, window.state.holidays, window.state.currentYear, window.state.currentMonth, window.state.pendingApprovals);
        const leaveDays = normalizeDayList(eff[emp.name]).filter(e => holidayEntryDay(e) <= totalDays).length; // 只做預約/未申報兼職預設休息照計
        const declSt2 = leaveDeclarationStatus(emp, window.state.holidays, window.state.pendingApprovals);
        const declTxt = declSt2 === 'undeclared' ? ' <span class="count-badge" style="background:#fef3c7;color:#92400e;">未申報</span>'
            : declSt2 === 'no_leave' ? ' <span class="count-badge" style="background:#ecfdf5;color:#065f46;">不放假</span>' : '';
        const workDays = workedByName[emp.name] || 0;
        summaryBody.innerHTML += `<tr><td style="padding:6px 10px; font-weight:bold;">${escapeHtml(emp.name)}${declTxt}</td><td style="text-align:center; padding:6px 10px;"><span class="count-badge">${escapeHtml(emp.role)}</span></td><td style="text-align:center; padding:6px 10px; font-weight:bold; color:var(--success);">${workDays} 天</td><td style="text-align:center; padding:6px 10px; font-weight:bold; color:var(--danger);">${leaveDays} 天</td></tr>`;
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
        tbody.innerHTML += `<tr data-orig-name="${escapeHtml(emp.name)}" data-orig-id="${escapeHtml(emp.id || '')}">
            <td style="text-align:center;"><input type="text" class="emp-id-input" ${isReadonly} value="${escapeHtml(emp.id || '')}" style="width:60px; text-align:center;"></td>
            <td><input type="text" class="emp-name-input" ${isReadonly} value="${escapeHtml(emp.name)}"></td>
            <td><select class="emp-type-select" ${isReadonly}><option value="Full-time" ${currentRole === 'Full-time' ? 'selected' : ''}>Full-time</option><option value="Part-time" ${currentRole === 'Part-time' ? 'selected' : ''}>Part-time</option><option value="學徒" ${currentRole === '學徒' ? 'selected' : ''}>學徒</option><option value="老闆" ${currentRole === '老闆' ? 'selected' : ''}>老闆</option><option value="紋眉專員" ${currentRole === '紋眉專員' ? 'selected' : ''}>紋眉專員</option><option value="接待" ${currentRole === '接待' ? 'selected' : ''}>接待</option></select><label style="display:block;margin-top:4px;font-size:11px;white-space:nowrap;"><input type="checkbox" class="emp-noschedule-checkbox" ${isReadonly} ${emp.noSchedule ? 'checked' : ''}> 不排班・只接指定預約</label></td>
            <td><input type="text" class="emp-shops-input" ${isReadonly} value="${escapeHtml(migratePShops(emp.p_shops))}" placeholder="例：G2, G38A, F79A"></td>
            <td><input type="text" class="emp-times-input" ${isReadonly} value="${escapeHtml(emp.times || '')}"></td>
            <td>${[['nail','指甲'],['lash','眼睫毛'],['brows','紋眉']].map(sk => `<label style="display:inline-flex;gap:3px;align-items:center;margin-right:6px;white-space:nowrap;"><input type="checkbox" class="emp-skill-checkbox" value="${sk[0]}" ${isReadonly} ${((window.CPShared ? window.CPShared.employeeSkills(emp) : String(emp.skills || 'nail').split(',').map(x => x.trim())).includes(sk[0])) ? 'checked' : ''}>${sk[1]}</label>`).join('')}</td>
            <td style="text-align:center;"><input type="password" class="emp-pass-input" ${isReadonly} maxlength="64" autocomplete="new-password" value="${escapeHtml(emp.password || '')}" placeholder="未設定" style="width:100px; text-align:center;"></td>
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
    // 中-9：用 insertAdjacentHTML append，唔重建 tbody，未儲存編輯唔會消失
    tbody.insertAdjacentHTML('beforeend', `<tr data-orig-name="" data-orig-id="">
        <td style="text-align:center;"><input type="text" class="emp-id-input" value="${nextId}" style="width:60px; text-align:center;"></td>
        <td><input type="text" class="emp-name-input" placeholder="新姓名"></td>
        <td><select class="emp-type-select"><option value="Full-time" selected>Full-time</option><option value="Part-time">Part-time</option><option value="學徒">學徒</option></select></td>
        <td><input type="text" class="emp-shops-input" value="G2, G38A, F79A"></td>
        <td><input type="text" class="emp-times-input" value="11:00, 12:00, 13:00"></td>
        <td>${[['nail','指甲',true],['lash','眼睫毛',false],['brows','紋眉',false]].map(sk => `<label style="display:inline-flex;gap:3px;align-items:center;margin-right:6px;white-space:nowrap;"><input type="checkbox" class="emp-skill-checkbox" value="${sk[0]}" ${sk[2] ? 'checked' : ''}>${sk[1]}</label>`).join('')}</td>
        <td style="text-align:center;"><input type="password" class="emp-pass-input" maxlength="64" autocomplete="new-password" value="" placeholder="請設定密碼" style="width:100px; text-align:center;"></td>
        <td><button class="btn btn-del" onclick="this.closest('tr').remove()">刪除</button></td>
    </tr>`);
}

// 員工改名/刪除時，將以姓名做 key 嘅資料一齊搬/清，唔好留低幽靈資料
function migrateEmployeeIdentity(oldEmployees, newEmployees) {
    // 中-10：以行身份（data-orig-name）追蹤改名，編號+姓名同時改都認到；
    // 無 orig 資料時退回以編號比對（舊呼叫相容）。
    const newByOrigName = {};
    const newById = {};
    const newNames = {};
    newEmployees.forEach(e => {
        if (e.__origName) newByOrigName[e.__origName] = e;
        if (e.id) newById[e.id] = e;
        newNames[e.name] = true;
    });
    let changed = false;
    (oldEmployees || []).forEach(oldEmp => {
        const byOrig = newByOrigName[oldEmp.name];
        const renamedTo = byOrig && byOrig.name !== oldEmp.name ? byOrig.name
            : (!byOrig && oldEmp.id && newById[oldEmp.id] && newById[oldEmp.id].name !== oldEmp.name
                ? newById[oldEmp.id].name : null);
        const deleted = !byOrig && !renamedTo && !newNames[oldEmp.name];
        if (!renamedTo && !deleted) return;
        changed = true;
        const moveKey = (obj) => {
            if (!obj || !(oldEmp.name in obj)) return;
            if (renamedTo && !(renamedTo in obj)) obj[renamedTo] = obj[oldEmp.name];
            delete obj[oldEmp.name];
        };
        moveKey(window.state.holidays);
        moveKey(window.state.localHolidaysDraft);
        moveKey(holidaysDraftBase);
        moveKey(window.state.notes);
        if (dirtyHolidayEmployees[oldEmp.name]) {
            delete dirtyHolidayEmployees[oldEmp.name];
            if (renamedTo) dirtyHolidayEmployees[renamedTo] = true;
            syncDirtyFlag();
        }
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
    return window.cloudWriteMany([
        { path: `${DB_PREFIX}holidays/${monthKey}`, op: 'set', value: window.state.holidays, label: '放假表', opts: { localKey: `${DB_PREFIX}holidays_${monthKey}`, localValue: window.state.holidays } },
        { path: `${DB_PREFIX}special_notes/${monthKey}`, op: 'set', value: window.state.notes, label: '特別備註', opts: { localKey: `${DB_PREFIX}notes_${monthKey}`, localValue: window.state.notes } },
        { path: `${DB_PREFIX}overrides/${monthKey}`, op: 'set', value: window.state.overrides, label: '手動微調', opts: { localKey: `${DB_PREFIX}overrides_${monthKey}`, localValue: window.state.overrides } },
        { path: `${DB_PREFIX}pending_approvals/${monthKey}`, op: 'set', value: window.state.pendingApprovals, label: '待審批', opts: { localKey: `${DB_PREFIX}pending_approvals_${monthKey}`, localValue: window.state.pendingApprovals } }
    ]);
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
        else if (id.toLowerCase() === 'admin') problems.push(`${name} 嘅員工編號唔可以係 admin（管理員帳號專用）`);
        else if (seenIds[id]) problems.push(`員工編號重複：${id}（${name}）`);
        // 中-10：姓名係 Firebase 路徑段，禁止路徑非法字元
        if (/[/.$#\[\]]/.test(name)) problems.push(`${name} 姓名唔可以含 / . $ # [ ] 等字元`);
        seenIds[id] = true;
        const role = normalizeRole(row.querySelector('.emp-type-select').value);
        const noSchedule = !!(row.querySelector('.emp-noschedule-checkbox') && row.querySelector('.emp-noschedule-checkbox').checked);
        const shopsInput = row.querySelector('.emp-shops-input').value;
        const unknownShops = String(shopsInput || '').split(/[,，、]/).map(x => x.trim()).filter(Boolean)
            .filter(x => !migrateShopName(x));
        if (unknownShops.length) problems.push(`${name} 嘅可支援店舖有無法識別嘅店名：${unknownShops.join('、')}`);
        const p_shops = migratePShops(shopsInput) || (noSchedule ? 'G38A' : '');
        if (!p_shops) problems.push(`${name} 未有有效嘅可支援店舖（例：G2, G38A, F79A）`);
        const timesInput = row.querySelector('.emp-times-input').value;
        const times = normalizeTimesString(timesInput);
        if (!times && !noSchedule) problems.push(`${name} 未有有效嘅上班時間（例：11:00, 12:00, 13:00，按優先次序）`);
        const badTimes = invalidTimeParts(timesInput);
        if (badTimes.length) problems.push(`${name} 嘅上班時間有無效部分：${badTimes.join('、')}（會被丟棄，請修正）`);
        const password = row.querySelector('.emp-pass-input').value.trim();
        // 中-11/中-3：密碼長度上限同登入欄一致；唔可以等同管理員/通用密碼
        if (password.length > 64) problems.push(`${name} 嘅密碼超過 64 位，登入欄入唔到，請縮短`);
        if (password && window.state.settings.passManager && password === window.state.settings.passManager) {
            problems.push(`${name} 嘅個人密碼唔可以同管理員密碼相同`);
        }
        if (password && window.state.settings.passEmployee && password === window.state.settings.passEmployee) {
            problems.push(`${name} 嘅個人密碼唔可以同員工通用密碼相同`);
        }
        // 中-9：保留原物件其他欄位（skills 等），唔好洗走
        const origName = row.getAttribute('data-orig-name') || '';
        const origEmp = (window.state.employees || []).find(e => e.name === origName) ||
            (window.state.employees || []).find(e => String(e.id) === id);
        const skills = Array.from(row.querySelectorAll('.emp-skill-checkbox:checked')).map(x => x.value).join(', ') || 'nail';
        const specialInfo = window.CPShared && window.CPShared.specialStaffInfo ? window.CPShared.specialStaffInfo(name) : null;
        const merged = Object.assign({}, origEmp || {}, { id, name, role, p_shops, times, skills, password,
            noSchedule: noSchedule || !!specialInfo,
            specialRole: (origEmp && origEmp.specialRole) || (specialInfo ? specialInfo.specialRole : '') });
        merged.__origName = origName;
        newEmps.push(merged);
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

    // 中-10：改名/刪除只遷移當月資料，其他月份要警告
    const renamedOrDeleted = newEmps.some(e => e.__origName && e.__origName !== e.name) ||
        (window.state.employees || []).some(old => !newEmps.some(e => e.__origName === old.name || e.name === old.name));
    if (renamedOrDeleted && !confirm('你改咗員工姓名或刪除咗員工。今次只會遷移／清理當月（' + currentMonthKey() + '）嘅放假、備註、微調同待審資料；其他月份仍會保留舊姓名資料，切去嗰啲月份時會見到舊名。確定儲存？')) {
        return;
    }
    const snapshot = {
        employees: JSON.parse(JSON.stringify(window.state.employees || [])),
        holidays: JSON.parse(JSON.stringify(window.state.holidays || {})),
        draft: JSON.parse(JSON.stringify(window.state.localHolidaysDraft || {})),
        notes: JSON.parse(JSON.stringify(window.state.notes || {})),
        overrides: JSON.parse(JSON.stringify(window.state.overrides || {})),
        pending: JSON.parse(JSON.stringify(window.state.pendingApprovals || {}))
    };
    const identityChanged = migrateEmployeeIdentity(window.state.employees, newEmps);
    const cleanEmps = newEmps.map(e => { const c = Object.assign({}, e); delete c.__origName; return c; });
    window.state.employees = cleanEmps;
    const writes = [{
        path: DB_PREFIX + 'employees', op: 'set', value: cleanEmps, label: '員工名單',
        opts: { localKey: DB_PREFIX + 'employees', localValue: cleanEmps }
    }];
    const monthKey = currentMonthKey();
    if (identityChanged) {
        writes.push(
            { path: `${DB_PREFIX}holidays/${monthKey}`, op: 'set', value: window.state.holidays, label: '放假表（改名遷移）' },
            { path: `${DB_PREFIX}special_notes/${monthKey}`, op: 'set', value: window.state.notes, label: '特別備註（改名遷移）' },
            { path: `${DB_PREFIX}overrides/${monthKey}`, op: 'set', value: window.state.overrides, label: '手動微調（改名遷移）' },
            { path: `${DB_PREFIX}pending_approvals/${monthKey}`, op: 'set', value: window.state.pendingApprovals, label: '待審批（改名遷移）' }
        );
    }
    window.cloudWriteMany(writes).then(result => {
        if (typeof window.showToastMessage === 'function') {
            window.showToastMessage(result.queued ? '⚠️ 離線：員工名單已存本機排隊同步，未確認上傳雲端' : '👥 員工名單與權限變更成功！');
        }
        populateStaffDropdown();
        triggerSafeUIRender();
    }).catch(err => {
        window.state.employees = snapshot.employees;
        window.state.holidays = snapshot.holidays;
        window.state.localHolidaysDraft = snapshot.draft;
        window.state.notes = snapshot.notes;
        window.state.overrides = snapshot.overrides;
        window.state.pendingApprovals = snapshot.pending;
        window.reportWriteError('員工名單', err);
        triggerSafeUIRender();
    });
    populateStaffDropdown();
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
            <td style="padding:10px; text-align:center;"><input type="password" class="cfg-acc-pass" maxlength="64" autocomplete="new-password" data-name="${escapeHtml(emp.name)}" value="${escapeHtml(emp.password || '')}" placeholder="未設定" style="width:100px; text-align:center; font-weight:bold; color:var(--primary);"></td>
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
        else if (id.toLowerCase() === 'admin') problems.push(`${name} 嘅登入帳號唔可以係 admin（管理員帳號專用）`);
        else if (seenIds[id]) problems.push(`登入帳號重複：${id}`);
        seenIds[id] = true;
        const pwd = passInp.value.trim();
        if (pwd.length > 64) problems.push(`${name} 嘅密碼超過 64 位，登入欄入唔到，請縮短`);
        if (pwd && window.state.settings.passManager && pwd === window.state.settings.passManager) problems.push(`${name} 嘅個人密碼唔可以同管理員密碼相同`);
        if (pwd && window.state.settings.passEmployee && pwd === window.state.settings.passEmployee) problems.push(`${name} 嘅個人密碼唔可以同員工通用密碼相同`);
        updates.push({ name, id, password: pwd });
    });
    if (problems.length) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 帳密資料有問題，未儲存', problems.join('\n'), '🛡️');
        return;
    }
    const snapshot = JSON.parse(JSON.stringify(window.state.employees || []));
    updates.forEach(u => {
        const targetEmp = (window.state.employees || []).find(e => e.name === u.name);
        if (targetEmp) { targetEmp.id = u.id; targetEmp.password = u.password; }
    });
    window.cloudWrite(DB_PREFIX + 'employees', 'set', window.state.employees,
        { localKey: DB_PREFIX + 'employees', localValue: window.state.employees })
    .then(result => {
        if (typeof window.showToastMessage === 'function') {
            window.showToastMessage(result.queued ? '⚠️ 離線：帳密已存本機排隊同步，未確認上傳雲端' : '💾 全員帳號與密碼已成功發佈至雲端！');
        }
        renderEmployeeTable();
    }).catch(err => {
        window.state.employees = snapshot;
        window.reportWriteError('員工帳密', err);
        renderEmployeeTable();
        if (typeof window.renderSettingsAccountsList === 'function') window.renderSettingsAccountsList(window.state.employees || []);
    });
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
    const problems = [];
    // 中-11：數字欄清空/無效要報錯，唔靜靜還原預設
    const numStrict = (id, label) => {
        const raw = getVal(id);
        if (raw === null || String(raw).trim() === '' || !isFinite(Number(raw))) {
            problems.push(label + '未填或唔係數字');
            return NaN;
        }
        return Math.round(Number(raw));
    };
    const lockDay = numStrict('cfg-lock-day', '月底請假鎖定日期');
    const maxFtLeave = numStrict('cfg-max-ft-leave', '全職每月放假上限');
    const maxPtLeave = numStrict('cfg-max-pt-leave', '兼職每月放假上限');
    const limitLow = numStrict('cfg-limit-low', '告急人手線');
    const limitHigh = numStrict('cfg-limit-high', '充沛人手線');
    if (isFinite(lockDay) && (lockDay < 1 || lockDay > 31)) problems.push('月底請假鎖定日期要喺 1–31 號之間');
    if (maxFtLeave < 0 || maxPtLeave < 0) problems.push('每月放假上限唔可以係負數');
    if (limitLow < 0 || limitHigh < 0) problems.push('人手告急/充沛線唔可以係負數');
    if (isFinite(limitLow) && isFinite(limitHigh) && limitHigh <= limitLow) problems.push('充沛線要大過告急線');
    const mgrPass = getVal('cfg-pass-manager');
    const empPass = getVal('cfg-pass-employee');
    const mgrTrim = mgrPass === null ? null : mgrPass.trim();
    const empTrim = empPass === null ? null : empPass.trim();
    if (mgrTrim && mgrTrim.length < 6) problems.push('管理員密碼最少 6 位');
    if (mgrTrim && mgrTrim.length > 64) problems.push('管理員密碼超過 64 位，登入欄入唔到，請縮短');
    if (empTrim && empTrim.length < 6) problems.push('員工通用密碼最少 6 位（或留空停用）');
    if (empTrim && empTrim.length > 64) problems.push('員工通用密碼超過 64 位，登入欄入唔到，請縮短');
    if (mgrTrim && empTrim && mgrTrim === empTrim) problems.push('員工通用密碼唔可以同管理員密碼相同');
    (window.state.employees || []).forEach(e => {
        if (e.password && mgrTrim && e.password === mgrTrim) problems.push(e.name + ' 嘅個人密碼同新管理員密碼相同，請先改員工密碼');
        if (e.password && empTrim && e.password === empTrim) problems.push(e.name + ' 嘅個人密碼同新通用密碼相同，請先改員工密碼');
    });
    if (problems.length) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 設定有問題，未儲存', problems.join('\n'), '🛡️');
        return;
    }
    if (mgrPass !== null && !mgrTrim && window.state.settings.passManager &&
        !confirm('你清空咗管理員密碼，下次登入會變返首次設定模式（任何人可用 admin 設定新密碼）。確定？')) {
        return;
    }
    const snapshot = JSON.parse(JSON.stringify(window.state.settings || {}));
    window.state.settings.webTitle = (getVal('cfg-web-title') || '').trim() || DEFAULT_WEB_TITLE;
    window.state.settings.lockDay = lockDay;
    window.state.settings.maxFtLeave = maxFtLeave;
    window.state.settings.maxPtLeave = maxPtLeave;
    window.state.settings.limitLow = limitLow;
    window.state.settings.limitHigh = limitHigh;
    if (mgrPass !== null) window.state.settings.passManager = mgrTrim;
    if (empPass !== null) window.state.settings.passEmployee = empTrim;

    window.persistSystemSettings().then(result => {
        if (typeof window.showToastMessage === 'function') {
            window.showToastMessage(result.queued ? '⚠️ 離線：設定已存本機排隊同步，未確認上傳雲端' : '⚙️ 系統核心參數已順利覆蓋並更新！');
        }
        syncSettingsToForm();
        triggerSafeUIRender();
    }).catch(err => {
        window.state.settings = snapshot;
        window.reportWriteError('系統設定', err);
        syncSettingsToForm();
    });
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

    // 已由雲端載入過就唔好俾本地舊鏡像覆蓋員工/設定（離線切月時）
    if (!window.__cloudDataLoaded) {
        const localEmps = safeLocalParse(DB_PREFIX + 'employees', null);
        window.state.employees = (Array.isArray(localEmps) && localEmps.length)
            ? migrateEmployees(localEmps)
            : migrateEmployees(JSON.parse(JSON.stringify(defaultEmployeesList)));
        window.state.settings = migrateSettings(safeLocalParse(DB_PREFIX + 'settings', null));
    }
    window.state.overrides = migrateOverrides(safeLocalParse(`${DB_PREFIX}overrides_${monthKey}`, {}));
    window.state.holidays = normalizeHolidays(safeLocalParse(`${DB_PREFIX}holidays_${monthKey}`, {}));
    holidaysDraftBase = JSON.parse(JSON.stringify(window.state.holidays));
    window.state.notes = normalizeNotes(safeLocalParse(`${DB_PREFIX}notes_${monthKey}`, {}));
    window.state.pendingApprovals = safeLocalParse(`${DB_PREFIX}pending_approvals_${monthKey}`, {}) || {};
    if (!holidaysDraftDirty) {
        window.state.localHolidaysDraft = JSON.parse(JSON.stringify(window.state.holidays));
    }

    cloudLoads = { emp: true, hol: true, ovr: true, note: true, cfg: true };
    triggerSafeUIRender();
}

function downloadTimeCapsuleBackup() {
    if (!requireManager('下載備份')) return;
    // M8：備份檔含明文密碼，下載前警告
    if (!confirm('⚠️ 備份檔會包含管理員、員工通用同員工個人密碼（明文），任何人攞到檔案都可以睇到。請妥善保存，唔好經 WhatsApp／電郵分享。確定下載？')) return;
    const monthKey = currentMonthKey();
    const backupPackage = {
        backupVersion: 'V12.4.17-三店測試版',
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
            const fail = (msg) => {
                if (typeof window.showSafeAlert === 'function') window.showSafeAlert('❌ 備份檔格式不符，未還原', msg, '⚠️');
            };
            // 中-12：嚴格型別驗證，損壞節點唔可以靜靜洗資料
            if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return fail('備份內容唔係物件。');
            if (!Array.isArray(pkg.v8_employees) || pkg.v8_employees.length === 0) return fail('備份檔無員工陣列或員工為空。');
            const invalidEmps = pkg.v8_employees.filter(x => !x || typeof x !== 'object' || !normalizeName(x.name) || String(x.id === undefined || x.id === null ? '' : x.id).trim() === '');
            if (invalidEmps.length) return fail('備份檔有 ' + invalidEmps.length + ' 位員工缺姓名/編號，為免部分員工靜靜遺失，已取消還原。');
            const isPlainObject = v => v && typeof v === 'object' && !Array.isArray(v);
            if (!isPlainObject(pkg.v8_holidays)) return fail('備份檔放假資料（v8_holidays）唔係物件，可能已損壞。');
            const badHolidayEntries = Object.keys(pkg.v8_holidays).filter(k =>
                !Array.isArray(pkg.v8_holidays[k]) && !isPlainObject(pkg.v8_holidays[k]));
            if (badHolidayEntries.length) return fail('備份檔有 ' + badHolidayEntries.length + ' 位員工嘅放假資料型別唔啱（' + badHolidayEntries.join('、') + '）。');
            if (pkg.v8_overrides !== undefined && !isPlainObject(pkg.v8_overrides)) return fail('備份檔手動微調（v8_overrides）型別唔啱。');
            if (pkg.v8_special_notes !== undefined && !isPlainObject(pkg.v8_special_notes)) return fail('備份檔特別備註（v8_special_notes）型別唔啱。');
            if (pkg.v8_pending_approvals !== undefined && !isPlainObject(pkg.v8_pending_approvals)) return fail('備份檔待審批（v8_pending_approvals）型別唔啱。');
            if (pkg.v8_settings !== undefined && !isPlainObject(pkg.v8_settings)) return fail('備份檔設定（v8_settings）型別唔啱。');

            const restoredEmployeesRaw = migrateEmployees(pkg.v8_employees);
            if (restoredEmployeesRaw.length !== pkg.v8_employees.length) {
                return fail('備份檔員工有重複姓名（' + pkg.v8_employees.length + ' 筆只剩 ' + restoredEmployeesRaw.length + ' 筆），已取消還原。');
            }
            const restoredOverrides = migrateOverrides(pkg.v8_overrides || {});
            const restoredHolidays = normalizeHolidays(pkg.v8_holidays);
            const restoredNotes = normalizeNotes(pkg.v8_special_notes || {});
            const restoredPending = pkg.v8_pending_approvals || {};
            const monthKeyNow = currentMonthKey();
            const countDays = h => Object.values(h || {}).reduce((sum, days) => sum + normalizeDayList(days).length, 0);
            const monthWarning = (pkg.backupMonth && pkg.backupMonth !== monthKeyNow)
                ? `\n⚠️ 注意：呢份備份係 ${pkg.backupMonth} 嘅資料，而家顯示緊 ${monthKeyNow}，放假/微調/備註會寫入 ${monthKeyNow}。`
                : '';
            // 中-12：匯入前顯示數量 diff
            const diffMsg = '確定要從備份檔案全盤覆蓋現有數據？（舊五店備份會自動遷移到三店）\n\n' +
                '• 員工：' + (window.state.employees || []).length + ' 人 → ' + restoredEmployeesRaw.length + ' 人\n' +
                '• 當月放假日數：' + countDays(window.state.holidays) + ' 日 → ' + countDays(restoredHolidays) + ' 日\n' +
                '• 設定：' + (pkg.v8_settings ? '備份有設定（密碼處理見下一步）' : '備份無設定，保留現有設定') +
                monthWarning;
            if (!confirm(diffMsg)) return;
            // M8：預設保留現有測試版密碼，唔俾備份密碼靜靜換走
            const keepPasswords = confirm('保留現有測試版密碼？（建議）\n\n撳「確定」：管理員/通用/員工密碼全部保留現有測試版密碼，只還原其他資料。\n撳「取消」：用備份檔入面嘅密碼覆蓋（登出後要用備份密碼登入）。');
            const currentById = {};
            const currentByName = {};
            (window.state.employees || []).forEach(emp => { currentById[String(emp.id)] = emp; currentByName[emp.name] = emp; });
            const backupRawById = {}; const backupRawByName = {};
            pkg.v8_employees.forEach(emp => { backupRawById[String(emp.id)] = emp; backupRawByName[normalizeName(emp.name)] = emp; });
            const restoredEmployees = restoredEmployeesRaw.map(emp => {
                const cur = currentById[String(emp.id)] || currentByName[emp.name];
                const raw = backupRawById[String(emp.id)] || backupRawByName[emp.name] || {};
                const out = Object.assign({}, emp);
                // 舊備份無技能唔可以洗走測試區現有技能設定
                if (!String(raw.skills || '').trim() && cur && String(cur.skills || '').trim()) out.skills = cur.skills;
                if (keepPasswords) out.password = cur ? (cur.password || '') : '';
                return out;
            });
            let restoredSettings = null;
            if (pkg.v8_settings) {
                restoredSettings = migrateSettings(pkg.v8_settings);
                if (keepPasswords) {
                    restoredSettings.passManager = window.state.settings.passManager || '';
                    restoredSettings.passEmployee = window.state.settings.passEmployee || '';
                }
            }
            const monthKey = currentMonthKey();
            // V12.4.4：備份還原覆蓋放假表前，聚合檢查新增放假日有無指定預約
            window.confirmLeaveBookingConflicts(
                window.leaveAddedChanges(window.state.holidays, restoredHolidays, monthKey),
                { title: '⚠️ 備份還原嘅放假撞指定預約', intro: '還原後以下員工放假當日已經有指定預約，預約唔會自動取消或改派，要另行安排客人：' }
            ).then(function(resLeave) {
            if (!resLeave || resLeave.choice === 'cancel') return;
            if (resLeave.choice === 'booking_only') window.applyBookingOnlyChoice(restoredHolidays, resLeave.conflicts, monthKey);
            const writes = [
                { path: DB_PREFIX + 'employees', op: 'set', value: restoredEmployees, label: '員工名單', opts: { localKey: DB_PREFIX + 'employees', localValue: restoredEmployees } },
                { path: `${DB_PREFIX}holidays/${monthKey}`, op: 'set', value: restoredHolidays, label: '放假表', opts: { localKey: `${DB_PREFIX}holidays_${monthKey}`, localValue: restoredHolidays } },
                { path: `${DB_PREFIX}overrides/${monthKey}`, op: 'set', value: restoredOverrides, label: '手動微調', opts: { localKey: `${DB_PREFIX}overrides_${monthKey}`, localValue: restoredOverrides } },
                { path: `${DB_PREFIX}special_notes/${monthKey}`, op: 'set', value: restoredNotes, label: '特別備註', opts: { localKey: `${DB_PREFIX}notes_${monthKey}`, localValue: restoredNotes } },
                { path: `${DB_PREFIX}pending_approvals/${monthKey}`, op: 'set', value: restoredPending, label: '待審批', opts: { localKey: `${DB_PREFIX}pending_approvals_${monthKey}`, localValue: restoredPending } }
            ];
            if (restoredSettings) {
                writes.push({ path: DB_PREFIX + 'settings', op: 'set', value: restoredSettings, label: '系統設定', opts: { localKey: DB_PREFIX + 'settings', localValue: restoredSettings } });
            }
            window.cloudWriteMany(writes).then(result => {
                window.state.employees = restoredEmployees;
                window.state.holidays = restoredHolidays;
                window.state.localHolidaysDraft = JSON.parse(JSON.stringify(restoredHolidays));
                holidaysDraftBase = JSON.parse(JSON.stringify(restoredHolidays));
                window.state.overrides = restoredOverrides;
                window.state.notes = restoredNotes;
                window.state.pendingApprovals = restoredPending;
                if (restoredSettings) window.state.settings = restoredSettings;
                // 中-12：匯入後清草稿 dirty，舊草稿唔可以再覆蓋匯入結果
                dirtyHolidayEmployees = {};
                syncDirtyFlag();
                window.__noteDrafts = {};
                if (typeof window.showToastMessage === 'function') {
                    window.showToastMessage(result.queued ? '⚠️ 離線：備份已存本機排隊同步，未確認上傳雲端' : '🟢 數據時空膠囊已全盤覆蓋雲端！');
                }
                populateStaffDropdown();
                triggerSafeUIRender();
            }).catch(err => {
                window.reportWriteError('備份還原（部分節點可能已寫入，請重新整理核對）', err);
            });
            });
        } catch (err) {
            if (typeof window.showSafeAlert === 'function') window.showSafeAlert('❌ 讀取失敗', '讀取備份檔案發生錯誤，未還原任何資料。', '⚠️');
        }
    };
    reader.readAsText(file);
}

// 頁面加載啟動引擎

// ===== V12.4.2 匯入正式版資料到測試區（管理員專屬）=====
// 只讀正式版 v8_* 節點、只寫測試區 v12test_*；永遠唔會寫入正式版。
// 員工店舖/手動微調做五店→三店遷移；所有密碼欄位剔除，唔複製正式版密碼入測試區；
// 測試版管理員密碼保留 Chan 喺測試版設定嗰個。某個節點讀取被拒會報告並繼續其他節點；
// 員工同放假都讀唔到就成個匯入取消，唔會洗走測試區現有資料。

// V12.4.4：正式版匯入覆蓋全部月份放假前，聚合檢查新增放假日 vs 匯入後預約
window.__confirmProductionImportLeaveConflicts = function(plan) {
    var newHolidays = plan && plan.writes ? plan.writes[DB_PREFIX + 'holidays'] : null;
    if (!newHolidays) return Promise.resolve({ choice: 'leave', conflicts: [] });
    var readTest = function(node) {
        return window.database.ref(DB_PREFIX + node).once('value')
            .then(function(snap) { return snap.exists() ? snap.val() : null; });
    };
    return Promise.all([readTest('holidays'), plan.writes[DB_PREFIX + 'bookings'] ? Promise.resolve(plan.writes[DB_PREFIX + 'bookings']) : readTest('bookings')])
    .then(function(vals) {
        var curHolidays = vals[0] || {};
        var changes = [];
        Object.keys(newHolidays || {}).forEach(function(mk) {
            changes = changes.concat(window.leaveAddedChanges(curHolidays[mk] || {}, normalizeHolidays(newHolidays[mk]), mk));
        });
        if (!changes.length) return { choice: 'leave', conflicts: [] };
        var bookings = window.CPShared ? window.CPShared.flattenBookings(vals[1] || {}, null) : [];
        return window.confirmLeaveBookingConflicts(changes, {
            bookings: bookings,
            title: '⚠️ 匯入嘅放假撞指定預約',
            intro: '匯入後以下員工放假當日已經有指定預約。揀「放假只做預約」會將衝突嗰啲日改做只做預約；揀「照常放假」預約要另行安排客人：'
        }).then(function(res) {
            if (res && res.choice === 'booking_only') {
                Object.keys(newHolidays || {}).forEach(function(mk) {
                    window.applyBookingOnlyChoice(newHolidays[mk], res.conflicts, mk);
                });
            }
            return res;
        });
    }).catch(function(err) {
        if (typeof window.showSafeAlert === 'function') window.showSafeAlert('⚠️ 未能檢查預約衝突', '讀取測試區放假／預約失敗（' + ((err && err.message) || err) + '），為免匯入撞預約而無提示，今次未匯入。', '⚠️');
        return { choice: 'cancel', conflicts: [] };
    });
};
window.importProductionToTest = function() {
if (!requireManager('匯入正式版資料')) return;
if (!window.database || !window.isCloudMode) { window.showSafeAlert('⚠️ 未連接雲端', '而家唔係雲端模式，匯入唔到。請檢查網絡後重新整理頁面再試。', '⚠️'); return; }
if (!window.CPShared || !window.CPShared.buildProductionImport) { window.showSafeAlert('⚠️ 未就緒', '共用核心未載入，請重新整理頁面再試。', '⚠️'); return; }
var nodes = ['employees','holidays','overrides','special_notes','pending_approvals','bookings','profiles','settings'];
var labels = { employees:'員工名單', holidays:'放假資料（全部月份）', overrides:'手動微調（全部月份）', special_notes:'特別備註', pending_approvals:'待審批申請', bookings:'預約紀錄', profiles:'顧客資料', settings:'系統設定（不含密碼）' };
window.showToastMessage('⏳ 正在讀取正式版資料…');
var source = {}; var denied = [];
var reads = nodes.map(function(name) {
return window.database.ref('v8_' + name).once('value').then(function(snap) {
source[name] = snap.exists() ? snap.val() : null;
}).catch(function(err) {
denied.push(labels[name] + '（' + ((err && err.message) || err) + '）');
source[name] = null;
});
});
Promise.all(reads).then(function() {
// 中-13（app 側）：員工或放假任一讀唔到/空就封鎖，唔做部分匯入（shared 側另有同類修復）
var srcEmployees = Array.isArray(source.employees) ? source.employees : Object.values(source.employees || {});
var srcHolidayMonths = (source.holidays && typeof source.holidays === 'object') ? Object.keys(source.holidays).length : 0;
if (!srcEmployees.length || !srcHolidayMonths) {
window.showSafeAlert('❌ 匯入已取消', '正式版員工名單' + (srcEmployees.length ? '讀到' : '讀唔到/係空') + '、放假資料' + (srcHolidayMonths ? '讀到' : '讀唔到/係空') + '。為免部分匯入令測試區名實不符，今次唔會寫入任何資料。請檢查 Firebase Rules 有無開放 v8_employees / v8_holidays 讀取。' + (denied.length ? '\n\n讀取被拒嘅項目：\n• ' + denied.join('\n• ') : ''), '⚠️');
return;
}
var plan = window.CPShared.buildProductionImport(source, window.state.settings, window.state.employees);
if (plan.blocked) {
window.showSafeAlert('❌ 匯入已取消', plan.blockReason + (denied.length ? '\n\n讀取被拒嘅項目：\n• ' + denied.join('\n• ') : ''), '⚠️');
return;
}
var lines = [];
nodes.forEach(function(name) {
if (!plan.writes[DB_PREFIX + name]) return;
var c = plan.counts[name];
var detail = '';
if (name === 'employees') detail = '（' + c + ' 人，店舖已遷移做三店，密碼唔會複製）';
else if (c && c.months !== undefined) detail = '（' + c.months + ' 個月份）';
else if (name === 'profiles') detail = '（' + c + ' 位顧客，平時顯示頭5位，完整號碼只存 CRM）';
else if (name === 'settings') detail = '（保留測試版管理員密碼）';
lines.push('• ' + labels[name] + detail);
});
var msg = '將會由正式版複製以下資料入測試區，覆蓋測試區現有嘅同類資料：\n\n' + lines.join('\n')
+ '\n\n唔會複製：正式版任何密碼（管理員/員工）。測試版登入密碼不變。'
+ '\n顧客完整號碼只會入 CRM fullPhone（平時顯示頭5位）；⚠️ 測試區 Rules 公開有外洩風險。'
+ '\n正式版資料只會被讀取，唔會被修改。'
+ (denied.length ? '\n\n⚠️ 以下項目讀取被拒，今次唔會匯入：\n• ' + denied.join('\n• ') : '')
+ '\n\n確定匯入？';
return window.__confirmProductionImportLeaveConflicts(plan).then(function(resLeave) {
if (!resLeave || resLeave.choice === 'cancel') return;
if (!window.confirm(msg)) return;
var paths = Object.keys(plan.writes);
var labelOfPath = function(path) { return labels[path.replace(DB_PREFIX, '')] || path; };
// 中-13：逐項寫入並報告成功/失敗，唔會部分失敗扮成功
return Promise.allSettled(paths.map(function(path) {
return window.cloudWrite(path, 'set', plan.writes[path]);
})).then(function(results) {
var failed = [];
results.forEach(function(r, i) { if (r.status === 'rejected') failed.push(labelOfPath(paths[i]) + '（' + ((r.reason && r.reason.message) || r.reason) + '）'); });
if (failed.length) {
var succeeded = paths.filter(function(path, i) { return results[i].status === 'fulfilled'; }).map(labelOfPath);
window.showSafeAlert('⚠️ 匯入部分失敗', '已成功匯入：' + (succeeded.join('、') || '無') + '\n\n失敗：\n• ' + failed.join('\n• ') + '\n\n失敗項目保留測試區原有資料，正式版無受影響。請檢查 Firebase Rules 是否開放 v12test_* 寫入後再試。', '⚠️');
return;
}
dirtyHolidayEmployees = {};
syncDirtyFlag();
window.__noteDrafts = {};
var summary = [];
if (plan.counts.employees) summary.push('員工 ' + plan.counts.employees + ' 人');
['holidays','overrides','special_notes','pending_approvals','bookings'].forEach(function(name) {
if (plan.counts[name]) summary.push(labels[name].replace(/（.*）/,'') + ' ' + plan.counts[name].months + ' 個月份');
});
if (plan.counts.profiles) summary.push('顧客資料 ' + plan.counts.profiles + ' 位');
window.showSafeAlert('✅ 匯入完成', '已匯入測試區：' + summary.join('、') + '。\n\n放假表同每日排班會即時更新（例如十二月放假資料）。員工密碼無複製，員工喺測試版暫時用唔到個人密碼登入，管理員可喺員工管理重新設定測試密碼。'
+ (denied.length ? '\n\n⚠️ 未能匯入（讀取被拒）：\n• ' + denied.join('\n• ') + '\n如要匯入呢啲項目，請檢查 Firebase Rules 有無開放對應 v8_ 節點讀取，截圖畀管理員跟進。' : ''), '✅');
});
}).catch(function(err) {
window.showSafeAlert('❌ 匯入失敗', '讀取正式版資料失敗：' + ((err && err.message) || err) + '。測試區資料無被修改。', '⚠️');
});
});
};

window.onload = function() {
    calculateAutoDefaultDate();
    initYearMonthDropdowns();
    initFirebaseConnection();
};
