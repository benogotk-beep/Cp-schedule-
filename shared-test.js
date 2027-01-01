/**
 * 水晶閣 V12.4.17-三店測試版共用核心（shared-test.js）
 * 排班 / 預約 / 後台三頁共用同一套：店舖、服務、排班推算、空檔判斷、預約正規化。
 * 🧪 測試隔離：所有路徑只用 v12test_；正式上架時先按 README 改前綴同檔名。
 */
(function (global) {
'use strict';
const DB_PREFIX = 'v12test_';
const ALL_SHOPS = ['F79A', 'G2', 'G38A'];
const SHOP_TECH_TARGETS = { F79A: 3, G2: 6, G38A: 6 };
const SHOP_APPRENTICE_TARGETS = { F79A: 0, G2: 1, G38A: 1 };
const SHOP_MIN_SLOTS = { F79A: 4, G2: 8, G38A: 8 };
const SHOP_NAME_MIGRATION = { F79:'F79A', F79A:'F79A', GK3:'G2', GK3A:'G2', G2:'G2', G38:'G38A', G38A:'G38A', G19B:'G38A' };
const SHOP_MERGE_SOURCES = { F79A:['F79A','F79'], G2:['G2','GK3A','GK3'], G38A:['G38A','G38','G19B'] };
const eligibleShopsCache = new WeakMap();
const parsedTimesCache = new WeakMap();
const timeChoiceCache = new WeakMap();

// ⚠️ 以下係「未確認預設」，Chan 可喺 admin-test.html「整合設定」改，改完存 v12test_booking_settings。
const DEFAULT_BOOKING_SETTINGS = {
  seats: { F79A: 3, G2: 6, G38A: 6 },       // 假設：座位 = 常規師傅數
  openTime: '10:00', closeTime: '22:00',    // 假設：營業時間待確認
  bufferMinutes: 10,                        // 每個預約後清潔/交接緩衝
  travelMinutes: 10,                        // V12.4.7 店間移動時間：同商場三店，師傅自由走動，唔同店連續預約要留呢個間隔（可喺後台改）
  slotIntervalMinutes: 15,
  leadMinutes: 60,                          // 最少提前預約
  advanceDays: 30,                          // 最遠可預約日數
  workHours: 9,                             // 假設：收工 = 返工 + 9 小時；服務必須喺收工前完成
  holdMinutes: 10,                          // 顧客確認前預留
  whatsappNumber: '',                       // 測試版留空，唔會傳去正式店舖號碼
  serviceDurations: {}                      // {serviceId: minutes} 覆寫下面預設時長
};
// 服務清單沿用 Chan 已做好的 booking.html；時長未經 Chan 最終確認，可喺後台改。
const DEFAULT_SERVICES = [
  {id:'h_base_1',group:'手部美甲',category:'nail',zh:'手部單色 Soak Off Gel',en:'Hand Single Color Soak Off Gel',duration:60},
  {id:'h_base_2',group:'手部美甲',category:'nail',zh:'手部雙色/貓眼 Soak Off Gel',en:'Hand Two-Tone/Cat Eye Soak Off',duration:75},
  {id:'h_base_3',group:'手部美甲',category:'nail',zh:'手部單色 Hard Gel',en:'Hand Single Color Hard Gel',duration:75},
  {id:'h_base_4',group:'手部美甲',category:'nail',zh:'手部雙色/貓眼 Hard Gel',en:'Hand Two-Tone/Cat Eye Hard Gel',duration:90},
  {id:'h_add_1',group:'手部加購',category:'nail',zh:'手部局部藝術款式 (2-4指)',en:'Hand Partial Art Style (2-4)',duration:20,addon:true},
  {id:'h_add_2',group:'手部加購',category:'nail',zh:'手部全套複雜藝術款式',en:'Hand Full Set Complex Art Style',duration:45,addon:true},
  {id:'h_add_3',group:'手部加購',category:'nail',zh:'手部水晶/聚膠全套延長',en:'Hand Full Set Extension',duration:60,addon:true},
  {id:'h_add_4',group:'手部加購',category:'nail',zh:'卸除外店甲',en:'Remove Professional Gel',duration:20,addon:true},
  {id:'f_base_1',group:'腳部美甲',category:'nail',zh:'腳部單色 Soak Off Gel',en:'Foot Single Color Soak Off Gel',duration:60},
  {id:'f_base_2',group:'腳部美甲',category:'nail',zh:'腳部雙色/貓眼 Soak Off Gel',en:'Foot Two-Tone/Cat Eye Soak Off',duration:75},
  {id:'f_base_3',group:'腳部美甲',category:'nail',zh:'腳部單色 Hard Gel',en:'Foot Single Color Hard Gel',duration:75},
  {id:'f_add_1',group:'腳部加購',category:'nail',zh:'腳部全套深層去死皮護理',en:'Foot Deep Dead Skin Care',duration:30,addon:true},
  {id:'f_add_2',group:'腳部加購',category:'nail',zh:'腳部全套藝術款式設計',en:'Foot Full Set Art Style Design',duration:30,addon:true},
  {id:'lash_1',group:'美睫',category:'lash',zh:'日式單根自然美睫 (100根)',en:'Japanese Natural Lashes (100pcs)',duration:60},
  {id:'lash_2',group:'美睫',category:'lash',zh:'網紅濃密山茶花美睫 (滿種)',en:'Dense Camellia Lashes (Full)',duration:90},
  {id:'lash_3',group:'美睫',category:'lash',zh:'角蛋白美睫大師護理',en:'Keratin Lash Lift Master Care',duration:60},
  {id:'brow_1',group:'紋繡',category:'brows',zh:'半永久韓式霧眉/絲霧眉',en:'Semi-Permanent Korean Powder Brows',duration:120},
  {id:'brow_2',group:'紋繡',category:'brows',zh:'半永久美瞳線/隱形眼線',en:'Semi-Permanent Eyeliner',duration:90}
];
// V12.4.7 員工技能（Chan 2026-12-27，暫不細分）：
// 指甲所有人可以做，但系統自動指派只派師傅，學徒只能管理員手動指派；
// 眼睫毛只限 AMY、慧嫻、妙妙、阿平；紋眉只限文君、慧嫻。
// 「慧欄」名單無此人，推測係慧嫻。未映射/未知服務保守當指甲類。
const SKILL_CATEGORIES = ['nail','lash','brows'];
const SKILL_LABELS = { nail:'指甲', lash:'眼睫毛', brows:'紋眉' };
const SKILL_SYNONYMS = { nail:'nail', nails:'nail', '美甲':'nail', '指甲':'nail',
  lash:'lash', lashes:'lash', eyelash:'lash', '美睫':'lash', '眼睫毛':'lash', '睫毛':'lash',
  brows:'brows', brow:'brows', eyebrow:'brows', '紋繡':'brows', '紋眉':'brows', '霧眉':'brows', '眉毛':'brows', '眉':'brows' };
const DEFAULT_LASH_STAFF = ['AMY','慧嫻','妙妙','阿平'];
const DEFAULT_BROWS_STAFF = ['文君','慧嫻'];
// V12.4.17 特殊員工（Chan 2026-12-30）：唔入常規排班、唔計 3:6:6、系統唔自動派，
// 只接客人/管理員指定預約。阿靈（老闆）、巧（主要招待）技能未確認，暫定三項都可指定；
// 小月係專門紋眉，只設定 brows，其他服務會出技能警告（管理員確認先可手動派）。
const SPECIAL_STAFF = {
  '阿靈': { specialRole:'老闆', role:'老闆', skills:['nail','lash','brows'], aliases:['ling','靈'] },
  '小月': { specialRole:'紋眉專員', role:'紋眉專員', skills:['brows'], aliases:[] },
  '巧': { specialRole:'接待', role:'接待', skills:['nail','lash','brows'], aliases:['妹妹'] }
};
function specialStaffInfo(empOrName){
  const name=normalizeName(typeof empOrName==='string'?empOrName:(empOrName&&empOrName.name));
  return SPECIAL_STAFF[name]||null;
}
function isNoScheduleEmployee(empOrName){
  if(empOrName&&typeof empOrName==='object'&&(empOrName.noSchedule===true||empOrName.noSchedule==='true'||empOrName.scheduleExempt===true))return true;
  return !!specialStaffInfo(empOrName);
}
function normalizeSkillToken(tok){
  const raw=String(tok==null?'':tok).trim();
  if(!raw)return null;
  if(SKILL_SYNONYMS[raw])return SKILL_SYNONYMS[raw];
  const low=raw.toLowerCase();
  if(SKILL_SYNONYMS[low])return SKILL_SYNONYMS[low];
  const svc=DEFAULT_SERVICES.find(x=>x.id.toLowerCase()===low);
  return svc ? svc.category : null;
}
function normalizeSkillsInputShared(raw){
  const values=Array.isArray(raw)?raw:String(raw==null?'':raw).split(/[,，、\s\/]+/);
  const out=[];
  values.forEach(v=>{
    const text=String(v==null?'':v).trim();
    if(!text)return;
    // 兼容舊自由文字，例如「美甲、美睫」已拆開；「美甲美睫」亦逐類辨認。
    let found=false;
    SKILL_CATEGORIES.forEach(cat=>{
      const words=Object.keys(SKILL_SYNONYMS).filter(k=>SKILL_SYNONYMS[k]===cat);
      if(words.some(w=>text===w||text.toLowerCase()===w||(/[\u4e00-\u9fff]/.test(w)&&text.includes(w)))){
        if(!out.includes(cat))out.push(cat); found=true;
      }
    });
    if(!found){
      const mapped=normalizeSkillToken(text);
      if(mapped&&!out.includes(mapped))out.push(mapped);
    }
  });
  return SKILL_CATEGORIES.filter(cat=>out.includes(cat));
}
function defaultSkillsForEmployee(emp){
  const name=normalizeName(emp&&emp.name);
  const special=specialStaffInfo(name);
  if(special)return special.skills.slice();
  const skills=['nail'];
  if(DEFAULT_LASH_STAFF.some(n=>n.toLowerCase()===name.toLowerCase()))skills.push('lash');
  if(DEFAULT_BROWS_STAFF.some(n=>n.toLowerCase()===name.toLowerCase()))skills.push('brows');
  return skills;
}
function employeeSkills(emp){
  const explicit=normalizeSkillsInputShared(emp&&emp.skills);
  // 留空唔再等於全部：用 Chan 預設（所有人指甲 + 指定名單眼睫毛/紋眉）。
  // 有明確勾選/填寫就完全尊重，方便後台日後調整。
  return explicit.length ? explicit : defaultSkillsForEmployee(emp||{});
}
function formatSkills(empOrSkills){
  const skills=Array.isArray(empOrSkills)||typeof empOrSkills==='string'
    ? normalizeSkillsInputShared(empOrSkills) : employeeSkills(empOrSkills||{});
  return skills.join(', ');
}
function serviceCategories(serviceIds,settings){
  const map={}; servicesWithSettings(settings).forEach(x=>map[x.id]=x);
  const cats=[];
  (serviceIds||[]).forEach(id=>{
    const cat=map[id] ? map[id].category : 'nail'; // 未映射服務當指甲
    if(!cats.includes(cat))cats.push(cat);
  });
  return cats.length ? cats : ['nail'];
}
function missingSkillCategories(emp,serviceIds,settings){
  const skills=employeeSkills(emp||{});
  return serviceCategories(serviceIds,settings).filter(cat=>!skills.includes(cat));
}
function skillLabelList(cats){return (cats||[]).map(c=>SKILL_LABELS[c]||c).join('、');}
function assignmentModeOf(candidate){
  const mode=String(candidate&&candidate.assignmentMode||'').toLowerCase();
  if(mode==='auto'||mode==='manual'||mode==='designated')return mode;
  if(candidate&&(candidate.manualAssign||candidate.adminManual))return 'manual';
  if(candidate&&candidate.autoAssign)return 'auto';
  return 'designated';
}
// 回傳技能/學徒派單警告；validateCandidate 決定邊啲係硬拒絕、邊啲管理員確認後可覆寫。
function skillAssignmentWarnings(emp,serviceIds,settings,candidate){
  if(!emp)return [];
  const mode=assignmentModeOf(candidate||{});
  const cats=serviceCategories(serviceIds,settings);
  const missing=missingSkillCategories(emp,serviceIds,settings);
  const warnings=[];
  if(missing.length)warnings.push(emp.name+' 未設定可以做'+skillLabelList(missing)+'（現有技能：'+skillLabelList(employeeSkills(emp))+'）');
  if(normalizeRole(emp.role)==='學徒'){
    if(mode==='auto'&&!(cats.length===1&&cats[0]==='brows'&&!missing.length))
      warnings.push(emp.name+' 係學徒，系統自動指派唔會派學徒'+(cats.includes('nail')?'做指甲':'')+'；學徒指甲只能管理員手動指派');
    else if(mode==='designated'&&cats.includes('nail'))
      warnings.push(emp.name+' 係學徒，指甲只能由管理員手動指派，顧客唔可以指定學徒');
    else if(mode==='manual'&&cats.includes('nail'))
      warnings.push(emp.name+' 係學徒：指甲只能手動指派，請確認已安排師傅在場指導');
  }
  return warnings;
}
function migrateShopName(name) {
const key = String(name || '').trim().toUpperCase();
return SHOP_NAME_MIGRATION[key] || null;
}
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
// V12.4.5 放假（只做預約）：holidays 每位員工係日子陣列，普通放假 = 數字（如 28），
// 「放假只做預約」= 字串 "28B"（照計放假、唔入常規排班，只返嚟做指定預約，做完走）。
// 舊版客戶 parseInt("28B")=28，會當普通放假顯示/計數，唔會崩潰；但舊版儲存會將 "28B"
// 正規化做 28（變返普通放假），所以唔好用舊版改有「預」嘅月份。
// 亦接受物件格式 {day:28, bookingOnly:true} / {day:28, type:'booking_only'}（匯入相容）。
// 同一日同時有普通放假同只做預約時，普通放假優先（較嚴格）。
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
else if (!bookingOnly) byDay[n] = false; // 普通放假優先
});
return Object.keys(byDay).map(Number).sort((a, b) => a - b)
.map(n => byDay[n] ? (n + 'B') : n);
}
// entries 可以係未正規化原始值；回傳 'leave' | 'booking_only' | null
function holidayStatusForDay(entries, day) {
const list = normalizeDayList(entries);
const n = parseInt(day, 10);
if (list.includes(n)) return 'leave';
if (list.includes(n + 'B')) return 'booking_only';
return null;
}
function isLeaveDay(entries, day) { return holidayStatusForDay(entries, day) !== null; }
function isBookingOnlyDay(entries, day) { return holidayStatusForDay(entries, day) === 'booking_only'; }
function holidayDays(entries) { return normalizeDayList(entries).map(holidayEntryDay); }
// status: 'leave' | 'booking_only' | null（取消放假返工）；回傳新陣列，唔改輸入
function setHolidayDayStatus(entries, day, status) {
const n = parseInt(day, 10);
const rest = normalizeDayList(entries).filter(e => holidayEntryDay(e) !== n);
if (status === 'leave') rest.push(n);
else if (status === 'booking_only') rest.push(n + 'B');
return normalizeDayList(rest);
}
// 撳一下循環：返工 -> 放假 -> 放假只做預約 -> 返工
function cycleHolidayDayStatus(entries, day) {
const cur = holidayStatusForDay(entries, day);
const next = cur === null ? 'leave' : (cur === 'leave' ? 'booking_only' : null);
return { entries: setHolidayDayStatus(entries, day, next), status: next };
}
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
// V12.4.20 假期申報狀態：_declarations 存喺 holidays/<month> 入面（唔使新增 Firebase 節點/Rules）。
// status: 'declared'（已申報假期）| 'no_leave'（明確全月不放假）；無記錄+無假期+無待審 = 未申報。
// 未申報預設：Part-time 全月休息、Full-time/學徒全月返工；特殊不排班員工唔受影響。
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
function leaveDeclarationStatus(emp,holidaysInput,pendingInput){
if(!emp||isNoScheduleEmployee(emp))return 'excluded';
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
if(!emp||isNoScheduleEmployee(emp))return;
const name=normalizeName(emp.name); if(!name)return;
if(leaveDeclarationStatus(emp,out,pendingInput)!=='undeclared')return;
if(normalizeRole(emp.role)==='Part-time')out[name]=Array.from({length:totalDays},(_,i)=>i+1);
else if(!out[name])out[name]=[];
});
return out;
}
function undeclaredLeaveEmployees(employees,holidaysInput,pendingInput){
return (employees||[]).filter(emp=>emp&&!isNoScheduleEmployee(emp)&&leaveDeclarationStatus(emp,holidaysInput,pendingInput)==='undeclared')
.map(emp=>({name:normalizeName(emp.name),role:normalizeRole(emp.role),defaultStatus:normalizeRole(emp.role)==='Part-time'?'全月預設休息':'全月預設返工'}));
}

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
function padReportSlots(report) {
ALL_SHOPS.forEach(shop => {
if (!Array.isArray(report[shop])) report[shop] = [];
while (report[shop].length < SHOP_MIN_SLOTS[shop]) {
report[shop].push({ name: '', time: ''});
}
});
return report;
}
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
function shiftCategoryOf(time) {
    const mins = timeToMinutes(time);
    if (mins < 12 * 60) return '早班';
    if (mins < 13 * 60) return '中班';
    return '晚班';
}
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
function shopShiftCategories(shop, techCount, isSun) {
    if (techCount <= 0) return [];
    if (shop === 'F79A') return ['早班'].concat(Array(techCount - 1).fill('晚班'));
    if (isSun) return ['早班'].concat(Array(techCount - 1).fill('中班'));
    const rest = techCount - 1;
    const mid = Math.ceil(rest / 2);
    return ['早班'].concat(Array(mid).fill('中班'), Array(rest - mid).fill('晚班'));
}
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
function shopTimeCost(techs, shop, isSun) {
    if (!techs.length) return 0;
    const categories = shopShiftCategories(shop, techs.length, isSun);
    const matrix = techs.map(emp => categories.map(cat => timeChoiceForCategory(emp, cat, shop, isSun).cost));
    const assignment = minCostAssignment(matrix);
    return assignment.reduce((sum, col, row) => sum + (col >= 0 ? matrix[row][col] : 20000), 0);
}

// V12.4.4 預約感知排班：指定師傅嘅已確認/預留預約係硬約束——
// 師傅當日要去預約嗰間店、上班時間唔遲過第一個預約；待安排預約唔影響排班。
function bookingConstraintsForDay(bookingsInput, dateStr) {
    const list = Array.isArray(bookingsInput) ? bookingsInput
        : (bookingsInput && typeof bookingsInput === 'object' ? flattenBookings(bookingsInput, String(dateStr||'').slice(0,7)) : []);
    const map = {};
    list.forEach(b => {
        if (!b || b.date !== dateStr) return;
        if (typeof isActiveBooking === 'function' && !isActiveBooking(b)) return;
        const name = normalizeName(b.staffName);
        if (!name || name === '待安排' || b.unassigned) return;
        const start = extractTime(b.start || b.time);
        if (!start) return;
        const shop = migrateShopName(b.shop);
        const con = map[name] || (map[name] = { name, shops: [], firstStart: start, bookings: [] });
        if (shop && !con.shops.includes(shop)) con.shops.push(shop);
        if (timeToMinutes(start) < timeToMinutes(con.firstStart)) con.firstStart = start;
        const endT = extractTime(b.end) || minsToTime(timeToMinutes(start) + (parseInt(b.duration,10) || 60));
        con.bookings.push({ start, end: endT, shop, serviceIds:b.serviceIds||[], assignmentMode:b.assignmentMode||'', customer:scrubLongDigits(b.customer||b.customerName||''), phone:normalizePhone(b.phone), staffName:name });
    });
    Object.values(map).forEach(con => con.bookings.sort((a,b)=>timeToMinutes(a.start)-timeToMinutes(b.start)));
    return map;
}
function bookingConstraintPenalty(emp, shop, con) {
    // V12.4.7 員工自由走動：基地店唔使等於預約服務店，唔再罰分；
    // 只保留「上班唔遲過第一個預約」約束。
    if (!con) return 0;
    let penalty = 0;
    if (con.firstStart && !parseEmployeeTimes(emp).some(t => timeToMinutes(t) <= timeToMinutes(con.firstStart))) penalty += 20000000;
    return penalty;
}
// V12.4.7 店間移動：同一師傅唔同店連續預約，間隔要 >= travelMinutes（同店用 buffer）。
function movementGapWarnings(bookingsInput, dateStr, settings){
    const st=mergeSettings(settings); const cons=bookingConstraintsForDay(bookingsInput,dateStr); const out=[];
    Object.values(cons).forEach(con=>{
        const list=con.bookings.slice().sort((a,b)=>timeToMinutes(a.start)-timeToMinutes(b.start));
        for(let i=1;i<list.length;i++){
            const prev=list[i-1], cur=list[i];
            if(prev.shop&&cur.shop&&prev.shop!==cur.shop){
                const gap=timeToMinutes(cur.start)-timeToMinutes(prev.end||prev.start);
                if(gap<st.travelMinutes)out.push(`⚠️ 店間移動時間不足：${con.name} ${prev.start}–${prev.end} 喺 ${prev.shop}，${cur.start} 又要去 ${cur.shop}，中間只有 ${Math.max(gap,0)} 分鐘（需要最少 ${st.travelMinutes} 分鐘移動），請改時間。`);
            }
        }
    });
    return out;
}
// V12.4.7 同一客人同時兩項服務：理論上可以（例手甲+睫毛兩位師傅同時做），
// 但一般唔會咁安排；客人要求同時做會特別注明。注明/已確認 -> 唔警告，標「同時進行」；
// 無注明 -> 軟警告待確認（唔係硬衝突），建議順序做，管理員可一撳確認同時做。
const SIMULTANEOUS_RE=/同時做|同時進行|同時(?![間時])|一齊做|一齊|同步做|simultaneous/i;
function isSimultaneousBooking(b){
    if(!b)return false;
    if(b.simultaneous||b.simultaneousConfirmed)return true;
    return SIMULTANEOUS_RE.test([b.remarks,b.originalTitle,b.item,b.customer].filter(Boolean).join(' '));
}
function customerOverlapWarnings(bookingsInput, dateStr){
    const list=(Array.isArray(bookingsInput)?bookingsInput:flattenBookings(bookingsInput||{},String(dateStr||'').slice(0,7)))
        .filter(b=>b&&b.date===dateStr&&isActiveBooking(b)&&normalizeName(b.staffName)&&normalizeName(b.staffName)!=='待安排'&&!b.unassigned&&extractTime(b.start));
    const out=[]; const seen=new Set();
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
        const a=list[i],b=list[j];
        if(normalizeName(a.staffName)===normalizeName(b.staffName))continue;
        const samePhone=normalizePhone(a.phone)&&normalizePhone(a.phone)===normalizePhone(b.phone);
        const custA=scrubLongDigits(a.customer||'').trim(), custB=scrubLongDigits(b.customer||'').trim();
        const sameCust=custA&&custA===custB;
        if(!samePhone&&!sameCust)continue;
        if(isSimultaneousBooking(a)||isSimultaneousBooking(b))continue; // 已注明同時做
        const aS=timeToMinutes(a.start),aE=extractTime(a.end)?timeToMinutes(a.end):aS+(parseInt(a.duration,10)||60);
        const bS=timeToMinutes(b.start),bE=extractTime(b.end)?timeToMinutes(b.end):bS+(parseInt(b.duration,10)||60);
        if(!overlaps(aS,aE,bS,bE))continue;
        const key=[custA||normalizePhone(a.phone),a.start,b.start,normalizeName(a.staffName),normalizeName(b.staffName)].join('|');
        if(seen.has(key))continue; seen.add(key);
        const who=custA||('電話頭5位 '+normalizePhone(a.phone));
        const seqStart=Math.max(aE,bE)+10;
        out.push(`⚠️ 同一客人時間重疊待確認：${who} ${a.start}–${minsToTime(aE)}（${normalizeName(a.staffName)} @${a.shop||'未定店'}）同 ${b.start}–${minsToTime(bE)}（${normalizeName(b.staffName)} @${b.shop||'未定店'}）。同時做理論上可以但一般唔會咁安排；如客人要求同時做，請喺後台撳「確認同時做」或備註注明「同時」。否則建議順序做：第二項改去 ${minsToTime(seqStart)} 開始（連 10 分鐘移動/交接），或調轉次序。`);
    }
    return out;
}
// V12.4.5：放假只做預約員工當日嘅「只做預約」時段（第一個預約開始至最後一個預約完結）。
// 無指定預約嗰日唔出現（當普通放假）；唔入常規名單、唔計 3:6:6 人數。
function bookingOnlyWindows(bookingsInput, holidaysInput, dateStr) {
    const p = parseDate(dateStr); if (!p) return [];
    const holidays = normalizeHolidays(holidaysInput);
    const cons = bookingConstraintsForDay(bookingsInput, dateStr);
    const out = [];
    Object.values(cons).forEach(con => {
        if (holidayStatusForDay(holidays[con.name], p.day) !== 'booking_only') return;
        const starts = con.bookings.map(b => b.start);
        const ends = con.bookings.map(b => b.end || b.start);
        const start = starts.slice().sort((a,b)=>timeToMinutes(a)-timeToMinutes(b))[0];
        const end = ends.slice().sort((a,b)=>timeToMinutes(b)-timeToMinutes(a))[0];
        out.push({ name: con.name, date: dateStr, shop: con.shops.length === 1 ? con.shops[0] : '',
            shops: con.shops.slice(), start, end, bookings: con.bookings.slice(),
            label: '只做預約 ' + start + '–' + end + '（' + con.bookings.map(b=>b.start+' @'+(b.shop||'未定店')).join('、') + '）' });
    });
    return out.sort((a,b)=>a.name.localeCompare(b.name));
}
// 特殊員工指定預約時段：唔入排班表，只喺預約總覽/後台顯示「不排班・指定」。
function specialBookingWindows(bookingsInput, employeesInput, dateStr){
  const cons=bookingConstraintsForDay(bookingsInput,dateStr); const out=[];
  const emps=migrateEmployees(employeesInput||[]); const byName={}; emps.forEach(e=>byName[e.name]=e);
  Object.values(cons).forEach(con=>{
    const emp=byName[con.name];
    if(!isNoScheduleEmployee(emp||con.name))return;
    const starts=con.bookings.map(b=>b.start), ends=con.bookings.map(b=>b.end||b.start);
    const start=starts.slice().sort((a,b)=>timeToMinutes(a)-timeToMinutes(b))[0];
    const end=ends.slice().sort((a,b)=>timeToMinutes(b)-timeToMinutes(a))[0];
    const info=specialStaffInfo(con.name);
    out.push({name:con.name,date:dateStr,shop:con.shops.length===1?con.shops[0]:'',shops:con.shops.slice(),start,end,
      bookings:con.bookings.slice(),specialRole:(emp&&emp.specialRole)||(info&&info.specialRole)||'',noSchedule:true,
      label:'不排班・指定預約 '+start+'–'+end+'（'+con.bookings.map(b=>b.start+' @'+(b.shop||'未定店')).join('、')+'）'});
  });
  return out.sort((a,b)=>a.name.localeCompare(b.name));
}
// 檢查一份已定排班（尤其手動微調）同指定預約有無衝突，警告要具體到人/時間/店。
function bookingConflictWarnings(report, employeesInput, holidaysInput, bookingsInput, dateStr) {
    const warnings = [];
    const employees = migrateEmployees(employeesInput || []);
    const byName = {}; employees.forEach(e => byName[e.name] = e);
    const p = parseDate(dateStr);
    const holidays = p ? effectiveHolidays(employees, holidaysInput, p.year, p.month) : normalizeHolidays(holidaysInput);
    const cons = bookingConstraintsForDay(bookingsInput, dateStr);
    const slotByName = {};
    ALL_SHOPS.forEach(shop => (report && report[shop] || []).forEach(slot => {
        const name = normalizeName(slot && slot.name);
        if (name && !slotByName[name]) slotByName[name] = { shop, start: extractTime(slot.time) };
    }));
    Object.values(cons).forEach(con => {
        const emp = byName[con.name];
        const _ls0 = p ? holidayStatusForDay(holidays[con.name], p.day) : null;
        if (!emp) { warnings.push(`⚠️ ${con.name} 有 ${con.firstStart} 指定預約，但員工名單無此人，請確認。`); return; }
        con.bookings.forEach(b=>skillAssignmentWarnings(emp,b.serviceIds,null,{assignmentMode:'manual'}).forEach(w=>warnings.push(`⚠️ ${b.start} 預約技能提示：${w}`)));
        if(isNoScheduleEmployee(emp)){
            const slotS=slotByName[con.name];
            if(slotS)warnings.push(`⚠️ ${con.name} 係不排班特殊員工，但手動微調派咗佢入常規排班（${slotS.shop}），請移走；指定預約本身照常。`);
            return;
        }
        const leaveStatus = p ? holidayStatusForDay(holidays[con.name], p.day) : null;
        if (leaveStatus === 'leave') warnings.push(`⚠️ ${con.name} 當日放假，但有 ${con.firstStart} 指定預約（${con.shops.join('/')||'未定店'}），請改期或改派師傅，或改做「放假只做預約」。`);
        if (leaveStatus === 'booking_only') {
            // 放假只做預約 + 指定預約係預期情況；跨店走動正常，只查移動間隔（下面統一加）
            const slotBO = slotByName[con.name];
            if (slotBO) warnings.push(`⚠️ ${con.name} 當日放假只做預約，但手動微調派咗佢入常規排班（${slotBO.shop}），請移走或改返普通返工。`);
            return;
        }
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
            // V12.4.7 基地店≠服務店係正常走動，唔警告
            if (slot.start && timeToMinutes(slot.start) > timeToMinutes(b.start)) warnings.push(`⚠️ 預約衝突：${con.name} ${b.start} 有預約（${b.shop||slot.shop}），但排班 ${slot.start} 先返工，客人到咗師傅未到；請將上班時間改早至 ${b.start} 或之前（登記時間內），或撳一鍵修正。`);
        });
    });
    movementGapWarnings(bookingsInput,dateStr).forEach(w=>warnings.push(w));
    customerOverlapWarnings(bookingsInput,dateStr).forEach(w=>warnings.push(w));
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
            // 班次類別配唔到都要守預約：揀優先次序最高、唔遲過第一個預約嘅登記時間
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
function calculateAutoSchedule(year, month, dayNumber, employees, holidaysInput, bookingsInput) {
    const warnings = [];
    const isSun = new Date(year, month - 1, dayNumber).getDay() === 0;
    const holidays = effectiveHolidays(employees, holidaysInput, year, month);

    const seenNames = {};
    const activeStaff = (employees || []).filter(e => {
        if (!e || !normalizeName(e.name)) return false;
        const name = normalizeName(e.name);
        if (seenNames[name]) return false; // 重複姓名只排一次
        seenNames[name] = true;
        if(isNoScheduleEmployee(e))return false; // 特殊員工唔排班、唔計 3:6:6
        return !isLeaveDay(holidays[name], dayNumber); // 普通放假同放假只做預約都唔入常規排班/唔計人數
    }).map(e => Object.assign({}, e, { name: normalizeName(e.name), role: normalizeRole(e.role) }));
    const technicians = activeStaff.filter(e => e.role !== '學徒');
    const dateStr = year + '-' + String(month).padStart(2,'0') + '-' + String(dayNumber).padStart(2,'0');
    const constraints = bookingConstraintsForDay(bookingsInput, dateStr);
    const apprentices = activeStaff.filter(e => e.role === '學徒');
    const M = technicians.length;
    const targets = computeTechTargets(M);

    // --- 師傅分配：最小成本配對（Hungarian）---
    // 成本 = 超出目標罰分（極重）+ 店舖優先（每跌一級 500）+ 班次時間成本；
    // 每店先有「目標人數」個目標位（連該店班次類別），另加超出目標位（重罰），
    // 所以只要有可行分配達 3:6:6 比例目標，結果必定達標；真係達唔到先會超出，
    // 而且超出人數最少。唔合資格店舖成本極高，永遠唔會派去（除非無其他選擇）。
    const assignment = {}; // name -> shop
    const techCounts = { F79A: 0, G2: 0, G38A: 0 };
    technicians.forEach(emp => {
        if (!migratePShops(emp.p_shops)) {
            warnings.push(`${emp.name} 未有登記可去店舖，已暫派 G2，請喺員工管理補返。`);
        }
    });
    const shopsByName = {};
    technicians.forEach(emp => { shopsByName[emp.name] = eligibleShops(emp); });
    if (M > 0) {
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
        technicians.forEach((emp, idx) => { assignment[emp.name] = slots[cols[idx]].shop; });
    }
    technicians.forEach(emp => { techCounts[assignment[emp.name]]++; });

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
    ALL_SHOPS.forEach(shop => {
        if (techCounts[shop] < targets[shop]) {
            warnings.push(`${shop} 師傅人數 ${techCounts[shop]}，低於目標 ${targets[shop]}（可去該店嘅師傅不足）。`);
        } else if (techCounts[shop] > targets[shop]) {
            warnings.push(`${shop} 師傅人數 ${techCounts[shop]}，超出目標 ${targets[shop]}（可去其他店嘅師傅不足以達標；${groupedTechs[shop].map(e => e.name).join('、')} 喺 ${shop}），請管理員確認。`);
        }
    });

    // 預約約束無法完全滿足時明確警告（排班本身仍然有效，唔會空白/崩潰）
    Object.values(constraints).forEach(con => {
        const empAll = (employees || []).find(e => normalizeName(e.name) === con.name);
        const leaveStatus = holidayStatusForDay(holidays[con.name], dayNumber);
        if (!empAll) { warnings.push(`⚠️ ${con.name} 有 ${con.firstStart} 指定預約，但員工名單無此人，請確認。`); return; }
        con.bookings.forEach(b=>skillAssignmentWarnings(empAll,b.serviceIds,null,{assignmentMode:'manual'}).forEach(w=>warnings.push(`⚠️ ${b.start} 預約技能提示：${w}`)));
        if(isNoScheduleEmployee(empAll))return; // 指定預約照接，唔受排班/放假/上班時間約束
        if (leaveStatus === 'booking_only') {
            return; // 預期情況：唔入常規名單；跨店走動正常，移動間隔下面統一查
        }
        if (leaveStatus === 'leave') warnings.push(`⚠️ ${con.name} 當日放假，但有 ${con.firstStart} 指定預約（${con.shops.join('/')||'未定店'}），請改期或改派師傅，或改做「放假只做預約」。`);
        const times = parseEmployeeTimes(empAll);
        if (times.length && !times.some(t => timeToMinutes(t) <= timeToMinutes(con.firstStart))) {
            warnings.push(`⚠️ ${con.name} 最早登記上班時間 ${times.slice().sort((a,b)=>timeToMinutes(a)-timeToMinutes(b))[0]}，遲過 ${con.firstStart} 預約，排班無法配合，請改預約時間或補登記時間。`);
        }
        // V12.4.7 基地店唔使等於服務店
    });

    movementGapWarnings(bookingsInput,dateStr).forEach(w=>warnings.push(w));
    customerOverlapWarnings(bookingsInput,dateStr).forEach(w=>warnings.push(w));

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
        warnings,
        bookingOnly: bookingOnlyWindows(bookingsInput, holidays, dateStr),
        specialBookings: specialBookingWindows(bookingsInput, employees, dateStr)
    };
}
function escapeHtml(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function migrateEmployees(list) {
  const arr = Array.isArray(list) ? list : Object.values(list || {});
  const seen = {}; const out = [];
  arr.filter(Boolean).forEach(e => {
    const name = normalizeName(e.name); if (!name || seen[name]) return; seen[name] = true;
    // 刻意唔帶 password 入共用層，避免顧客頁/看板誤顯示；後台儲存時由原始資料保留。
    const special=specialStaffInfo(name);
    out.push({ id:String(e.id==null?'':e.id).trim(), name,
      role:normalizeRole(e.role&&e.role!=='Full-time'?e.role:(special?special.role:e.role)),
      p_shops:migratePShops(e.p_shops)||(special?'G38A':''),
      times:normalizeTimesString(e.times),
      skills:formatSkills(e),
      noSchedule:isNoScheduleEmployee(e),
      specialRole:String(e.specialRole||(special?special.specialRole:'')).trim() });
  });
  return out;
}
function parseDate(dateStr) {
  const m = String(dateStr||'').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return null;
  const y=+m[1], mo=+m[2], d=+m[3]; const dt=new Date(y,mo-1,d);
  if (dt.getFullYear()!==y||dt.getMonth()!==mo-1||dt.getDate()!==d) return null;
  return {year:y,month:mo,day:d,date:dt,monthKey:m[1]+'-'+m[2],dayKey:'day_'+d};
}
function formatDate(dt){return dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');}
function addDays(dateStr,n){const p=parseDate(dateStr); if(!p)return ''; const d=new Date(p.year,p.month-1,p.day+n); return formatDate(d);}
function minsToTime(mins){mins=((Math.round(mins)%1440)+1440)%1440;return String(Math.floor(mins/60)).padStart(2,'0')+':'+String(mins%60).padStart(2,'0');}
function extractTime(value){const m=String(value||'').match(/(\d{1,2}):(\d{2})/); if(!m)return ''; const h=+m[1],mi=+m[2]; return (h<=23&&mi<=59)?String(h).padStart(2,'0')+':'+m[2]:'';}
function hkDateParts(ms){
  try{
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms));
    const o={}; parts.forEach(x=>{o[x.type]=x.value;});
    return {year:+o.year,month:+o.month,day:+o.day,hour:(+o.hour)%24,minute:+o.minute,second:+o.second};
  }catch(e){
    const d=new Date(ms+8*3600000);
    return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate(),hour:d.getUTCHours(),minute:d.getUTCMinutes(),second:d.getUTCSeconds()};
  }
}
function hkTodayStr(nowMs){const p=hkDateParts(nowMs==null?Date.now():nowMs);return p.year+'-'+String(p.month).padStart(2,'0')+'-'+String(p.day).padStart(2,'0');}
function hkNowParts(nowMs){return hkDateParts(nowMs==null?Date.now():nowMs);}
// 日期+時間以香港時間解讀（香港 UTC+8、無夏令時間），回傳 epoch ms
function hkDateTimeMs(dateStr,timeStr){const p=parseDate(dateStr);if(!p)return NaN;const mins=timeToMinutes(extractTime(timeStr)||'00:00');return Date.UTC(p.year,p.month-1,p.day,Math.floor(mins/60)-8,mins%60);}
// 電話規則（Chan 2026-12-30 更新）：完整號碼只可存入 CRM profile 嘅 fullPhone
// 欄位（管理員確認後先顯示）；預約紀錄、所有畫面/搜尋/報告/AI/外傳一律只用頭5位。
// normalizePhone 係全系統唯一入口：去非數字 -> 去 00852/852 區號前綴（長度>5 先去，
// 咁啱 5 位嘅頭5位就算以 852 開頭都原樣保留）-> 只回傳頭 5 位。
// 注意取捨：本地號碼本身以 852 開頭又填足 6–8 位，會被當成連區號輸入；
// 只填頭 5 位（852xx）就無呢個問題。
function normalizePhone(phone){
  let d=String(phone==null?'':phone).replace(/[^\d]/g,'');
  if(d.startsWith('00852')&&d.length>5)d=d.slice(5);
  else if(d.startsWith('852')&&d.length>5)d=d.slice(3);
  return d.slice(0,5);
}
// 顯示一律經呢度：舊紀錄就算仲存住完整號碼，畫面都只出頭 5 位（清理前已遮蔽）。
function displayPhone(phone){return normalizePhone(phone);}
// 完整本地號碼正規化：只供 CRM fullPhone 儲存用，唔可以用喺顯示/預約/AI。
// 接受 8 位本地號碼或連 852/00852 區號；不足 8 位回傳 ''（唔當完整號碼）。
function normalizeFullPhone(phone){
  let d=String(phone==null?'':phone).replace(/[^\d]/g,'');
  if(d.startsWith('00852')&&d.length>8)d=d.slice(5);
  else if(d.startsWith('852')&&d.length>8)d=d.slice(3);
  return /^[2-9]\d{7}$/.test(d)?d:'';
}
function hasFullPhone(rec){return !!(rec&&normalizeFullPhone(rec.fullPhone));}
// 有效 = 正規化後啱啱 5 位、首位 2–9（手提 4–9；2/3 字頭座機頭5位亦接受，
// 唔好因為座機就擋預約；0/1 開頭視為填錯）。填多過 5 位會自動截斷，唔當錯。
function isValidHKPhone(phone){return /^[2-9]\d{4}$/.test(normalizePhone(phone));}
// 自由文字（姓名/備註/原文/對話）入面嘅長數字串都要截：連續 6 位或以上、
// 「9123 4567」式分組、+852 連全號，一律變頭5位+…，避免完整號碼經備註入庫/外傳。
// 日期（2026-12-27）、時間（18:00）、定金（100）唔受影響；6 位以上金額會被截，屬刻意取捨。
function scrubLongDigits(text){
  return String(text==null?'':text)
    .replace(/\+?852[\s-]?\d{4}[\s-]?\d{4}/g,m=>normalizePhone(m)+'…')
    .replace(/\d{4}[\s-]\d{4}/g,m=>normalizePhone(m)+'…')
    .replace(/\d{6,}/g,m=>m.slice(0,5)+'…');
}
function normalizeWhatsAppNumber(num){
  let d=String(num==null?'':num).replace(/[^\d]/g,'');
  if(d.startsWith('00'))d=d.slice(2);
  if(d.length===8)d='852'+d;
  return d;
}
function mergeSettings(input) {
  const s = Object.assign({}, DEFAULT_BOOKING_SETTINGS, input||{});
  s.seats = Object.assign({}, DEFAULT_BOOKING_SETTINGS.seats, (input&&input.seats)||{});
  ALL_SHOPS.forEach(sh=>{ const n=parseInt(s.seats[sh],10); s.seats[sh]=isFinite(n)&&n>0?n:DEFAULT_BOOKING_SETTINGS.seats[sh]; });
  ['bufferMinutes','travelMinutes','leadMinutes','advanceDays'].forEach(k=>{const n=Number(s[k]); s[k]=isFinite(n)&&n>=0?n:DEFAULT_BOOKING_SETTINGS[k];});
  {const n=Number(s.slotIntervalMinutes); s.slotIntervalMinutes=isFinite(n)?Math.max(5,n):DEFAULT_BOOKING_SETTINGS.slotIntervalMinutes;}
  {const n=Number(s.holdMinutes); s.holdMinutes=isFinite(n)?Math.max(1,n):DEFAULT_BOOKING_SETTINGS.holdMinutes;}
  const wh=Number(s.workHours); s.workHours=isFinite(wh)&&wh>0?wh:9;
  if(!extractTime(s.openTime)) s.openTime=DEFAULT_BOOKING_SETTINGS.openTime;
  if(!extractTime(s.closeTime)) s.closeTime=DEFAULT_BOOKING_SETTINGS.closeTime;
  s.whatsappNumber=normalizeWhatsAppNumber(s.whatsappNumber);
  s.serviceDurations=(input&&input.serviceDurations&&typeof input.serviceDurations==='object')?input.serviceDurations:{};
  return s;
}
function servicesWithSettings(settings) {
  const s=mergeSettings(settings);
  return DEFAULT_SERVICES.map(x=>Object.assign({},x,{duration:Math.max(5,parseInt(s.serviceDurations[x.id],10)||x.duration)}));
}
function serviceDuration(serviceIds,settings){
  const map={}; servicesWithSettings(settings).forEach(x=>map[x.id]=x);
  return (serviceIds||[]).reduce((sum,id)=>sum+(map[id]?map[id].duration:0),0);
}
function employeeCanDo(emp,serviceIds,settings){
  if(!emp)return false;
  return missingSkillCategories(emp,serviceIds,settings).length===0;
}
// 多服務組合規則（假設，待 Chan 確認）：加購要配主服務；總時長唔可以超過一日可訂上限。
function validateServiceSelection(serviceIds,settings){
  const s=mergeSettings(settings); const map={}; servicesWithSettings(s).forEach(x=>map[x.id]=x);
  const sel=(serviceIds||[]).map(id=>map[id]).filter(Boolean);
  const duration=sel.reduce((sum,x)=>sum+x.duration,0); const reasons=[];
  if(sel.length&&sel.every(x=>x.addon))reasons.push('加購服務需要配搭至少一項主服務，唔可以單獨預約');
  const maxDuration=Math.min(timeToMinutes(s.closeTime)-timeToMinutes(s.openTime),s.workHours*60);
  if(duration>maxDuration)reasons.push('所選服務總時長 '+duration+' 分鐘，超過一日可預約上限約 '+maxDuration+' 分鐘，請減少服務或分開預約');
  return {ok:reasons.length===0,reasons,duration,maxDuration};
}
// 單一真相：排班資料 -> 當日每位員工喺邊間店、幾點返工。手動微調存在時完全跟微調。
function computeSchedule(dateStr, employeesInput, holidaysInput, overridesInput, bookingsInput) {
  const p=parseDate(dateStr); if(!p) return {date:dateStr,assignments:[],report:{F79A:[],G2:[],G38A:[]},warnings:['日期格式唔啱']};
  const employees=migrateEmployees(employeesInput); const byName={}; employees.forEach(e=>byName[e.name]=e);
  const holidays=effectiveHolidays(employees,holidaysInput,p.year,p.month);
  const overrideDay=overridesInput&&overridesInput[p.dayKey];
  let report,warnings=[],source='auto';
  if(overrideDay){ report=migrateDayOverride(overrideDay); source='override'; warnings=bookingConflictWarnings(report, employees, holidays, bookingsInput, dateStr); }
  else { const r=calculateAutoSchedule(p.year,p.month,p.day,employees,holidays,bookingsInput); report=r.report; warnings=r.warnings||[]; }
  const assignments=[];
  ALL_SHOPS.forEach(shop=>{(report[shop]||[]).forEach(slot=>{
    const name=normalizeName(slot&&slot.name); if(!name)return;
    const emp=byName[name]; const start=extractTime(slot.time);
    assignments.push({name,id:emp?emp.id:'',role:emp?emp.role:'',shop,start,
      category:start?shiftCategoryOf(start):'',onLeave:isLeaveDay(holidays[name],p.day),leaveStatus:holidayStatusForDay(holidays[name],p.day),
      exists:!!emp,source});
  });});
  return {date:dateStr,monthKey:p.monthKey,dayKey:p.dayKey,source,report,assignments,warnings,
    bookingOnly:bookingOnlyWindows(bookingsInput,holidays,dateStr),
    specialBookings:specialBookingWindows(bookingsInput,employees,dateStr)};
}
function normalizeStatus(status,holdExpiresAt,nowMs){
  const raw=String(status||'').trim(); const low=raw.toLowerCase();
  if(/cancel|取消|rejected|拒絕|no[-_ ]?show|爽約/.test(low)) return 'cancelled';
  if(/complete|完成|done/.test(low)) return 'completed';
  if(/held|hold|預留/.test(low)){const exp=Number(holdExpiresAt);if(!isFinite(exp)||exp<=0)return 'expired';return exp<=(nowMs||Date.now())?'expired':'held';}
  if(/request|查詢|特殊/.test(low)) return 'requested';
  return 'confirmed'; // 舊狀態 吉時/待審/批准 一律當有效預約，寧願保守唔重複派位
}
function isActiveBooking(b,nowMs){ const st=normalizeStatus(b&&b.status,b&&b.holdExpiresAt,nowMs||Date.now()); return st==='confirmed'||st==='held'; }
function flattenBookings(raw,monthKeyHint,nowMs){
  const out=[]; nowMs=nowMs||Date.now();
  const push=(b,monthKey,staffName,dayKey,id)=>{
    if(!b||typeof b!=='object')return;
    const day=parseInt(String(dayKey||'').replace('day_',''),10);
    const date=b.date||(monthKey&&day?monthKey+'-'+String(day).padStart(2,'0'):'');
    const start=extractTime(b.start||b.time);
    let duration=parseInt(b.duration,10);
    if(!isFinite(duration)||duration<=0){
      const endT=extractTime(b.end);
      if(start&&endT&&timeToMinutes(endT)>timeToMinutes(start))duration=timeToMinutes(endT)-timeToMinutes(start);
      else if(Array.isArray(b.serviceIds)&&b.serviceIds.length)duration=serviceDuration(b.serviceIds,null)||60;
      else duration=60; // 舊紀錄缺時長：保守用 60 分鐘阻擋，唔好當 0 分鐘放行
    }
    const end=extractTime(b.end)||(start?minsToTime(timeToMinutes(start)+duration):'');
    let holdExpiresAt=b.holdExpiresAt;
    if(/held|hold|預留/i.test(String(b.status||''))&&!(Number(holdExpiresAt)>0)&&Number(b.createdAt)>0)
      holdExpiresAt=Number(b.createdAt)+10*60000; // 舊 held 無到期：用建立時間+10分鐘推算，唔會永久佔位
    out.push(Object.assign({},b,{id:String(id!==undefined&&id!==null&&id!==''?id:(b.id!==undefined&&b.id!==null?b.id:'')),
      monthKey:monthKey||String(date).slice(0,7),
      dayKey:dayKey||('day_'+parseInt(String(date).slice(8,10),10)),date,
      staffName:normalizeName(b.staffName||staffName),shop:SHOP_NAME_MIGRATION[String(b.shop||'').trim().toUpperCase()]||'',
      customer:scrubLongDigits(b.customer||b.customerName||''),phone:normalizePhone(b.phone),
      phoneFirst5:normalizePhone(b.phone),phoneLast4:normalizePhone(b.phone),
      remarks:scrubLongDigits(b.remarks||''),originalTitle:scrubLongDigits(b.originalTitle||''),
      start,end,duration,invalidStart:!start,holdExpiresAt:holdExpiresAt||null,
      bufferMinutes:parseInt(b.bufferMinutes,10)||0,
      statusNormalized:normalizeStatus(b.status,holdExpiresAt,nowMs)}));
  };
  if(Array.isArray(raw)){raw.forEach((b,i)=>push(b,monthKeyHint,b&&b.staffName,null,(b&&b.id!==undefined&&b.id!==null&&b.id!=='')?b.id:i));return out;}
  if(!raw||typeof raw!=='object')return out;
  const keys=Object.keys(raw);
  const looksMonthMap=keys.some(k=>/^\d{4}-\d{2}$/.test(k));
  const walkMonth=(monthObj,monthKey)=>{Object.keys(monthObj||{}).forEach(staff=>{const days=monthObj[staff]||{};
    Object.keys(days).forEach(dayKey=>{const slots=days[dayKey]||{};
      if(Array.isArray(slots))slots.forEach((b,i)=>push(b,monthKey,staff,dayKey,i));
      else Object.keys(slots).forEach(id=>push(slots[id],monthKey,staff,dayKey,id));});});};
  if(looksMonthMap)keys.forEach(mk=>walkMonth(raw[mk],mk)); else walkMonth(raw,monthKeyHint);
  return out.sort((a,b)=>(a.date+a.start+a.staffName).localeCompare(b.date+b.start+b.staffName));
}
function overlaps(aStart,aEnd,bStart,bEnd){return Math.max(aStart,bStart)<Math.min(aEnd,bEnd);}
// excludeId 可以係字串 id，或者 {id,staffName,dayKey,monthKey} 複合定位；
// 複合形式要全部欄位啱先排除，避免舊資料 id 重複時誤排除其他人嘅預約。
function isExcludedBooking(b,exclude){
  if(!exclude)return false;
  if(typeof exclude==='object'){
    if(exclude.id===undefined||exclude.id===null||exclude.id==='')return false;
    if(String(b.id)!==String(exclude.id))return false;
    if(exclude.staffName&&normalizeName(b.staffName)!==normalizeName(exclude.staffName))return false;
    if(exclude.dayKey&&String(b.dayKey)!==String(exclude.dayKey))return false;
    if(exclude.monthKey&&String(b.monthKey)!==String(exclude.monthKey))return false;
    return true;
  }
  return String(b.id)===String(exclude);
}
function validateCandidate(context,candidate,excludeId){
  const settings=mergeSettings(context&&context.settings); const reasons=[];
  const p=parseDate(candidate&&candidate.date); if(!p)return{ok:false,reasons:['日期唔啱'],settings};
  const shop=SHOP_NAME_MIGRATION[String(candidate.shop||'').trim().toUpperCase()]||'';
  if(!shop)reasons.push('未揀分店');
  const start=extractTime(candidate.start); const duration=parseInt(candidate.duration,10)||serviceDuration(candidate.serviceIds,settings);
  if(!start)reasons.push('未揀時間'); if(!duration)reasons.push('未揀服務');
  const schedule=context.schedule||computeSchedule(candidate.date,context.employees,context.holidays,context.overrides,context.bookings);
  const assignment=schedule.assignments.find(a=>a.name===normalizeName(candidate.staffName));
  const emp=migrateEmployees(context.employees).find(e=>e.name===normalizeName(candidate.staffName));
  // V12.4.5 放假只做預約：指定預約可以照接（營業時間內、同一間店），
  // 但系統自動分配（autoAssign）永遠唔揀佢；照計放假、唔入常規人數。
  const leaveStatus=holidayStatusForDay(effectiveHolidays(context.employees,context.holidays,p.year,p.month)[normalizeName(candidate.staffName)],p.day);
  const bookingOnly=leaveStatus==='booking_only';
  const noSchedule=isNoScheduleEmployee(emp||candidate.staffName);
  const assignmentMode=assignmentModeOf(candidate);
  const skillWarnings=emp?skillAssignmentWarnings(emp,candidate.serviceIds,settings,candidate):[];
  const skillOverrideConfirmed=!!(candidate.skillOverrideConfirmed||candidate.manualSkillOverrideConfirmed);
  if(!emp)reasons.push('師傅唔存在');
  else if(skillWarnings.length&&!(assignmentMode==='manual'&&skillOverrideConfirmed)){
    // 自動/顧客指定：技能唔合或學徒指甲一律拒絕。
    // 管理員手動：要先睇警告並確認，確認後以 skillOverrideConfirmed 覆寫。
    skillWarnings.forEach(w=>reasons.push((assignmentMode==='manual'?'⚠️ 技能提示（管理員確認後可手動指派）：':'')+w));
  }
  if(noSchedule){
    if(assignmentMode==='auto')reasons.push('呢位係不排班特殊員工，系統分配唔會派佢，要指定先可以預約');
    // 指定/管理員手動：唔受排班、放假、上班/收工時間約束；營業時間、撞期、座位照查
  }else if(bookingOnly){
    if(assignmentMode==='auto')reasons.push('呢位師傅嗰日放假只做預約，系統分配唔會派佢，要指定師傅先可以預約');
    // V12.4.7 放假只做預約都可以跨店走動，只受移動間隔限制（下面 staffClash 查）
  }else if(!assignment)reasons.push('呢位師傅嗰日無排班（可能放假或手動微調已移走）');
  else{
    // V12.4.7 基地店≠服務店正常，師傅會行過去，唔拒絕
    if(assignment.onLeave)reasons.push('呢位師傅嗰日放假');
    if(!assignment.start)reasons.push('排班未有上班時間');
  }
  const startM=timeToMinutes(start||'0:00'), endM=startM+duration, buffer=settings.bufferMinutes;
  const openM=timeToMinutes(settings.openTime), closeM=timeToMinutes(settings.closeTime);
  if(start&&startM<openM)reasons.push('早過營業時間 '+settings.openTime);
  if(start&&endM>closeM)reasons.push('服務會過營業結束時間 '+settings.closeTime);
  if(!bookingOnly&&!noSchedule&&assignment&&assignment.start){
    const workStart=timeToMinutes(assignment.start), workEnd=workStart+settings.workHours*60;
    if(startM<workStart)reasons.push('師傅 '+assignment.start+' 先返工');
    if(endM>workEnd)reasons.push('服務會過師傅收工時間 '+minsToTime(workEnd)+'（返工 + '+settings.workHours+' 小時假設）');
  }
  const nowMs=context.now?new Date(context.now).getTime():Date.now();
  const candidateMs=hkDateTimeMs(candidate.date,start||'00:00');
  if(!candidate.allowPast){
    if(candidateMs<nowMs+settings.leadMinutes*60000)reasons.push('要最少提前 '+settings.leadMinutes+' 分鐘預約');
    const maxMs=hkDateTimeMs(addDays(hkTodayStr(nowMs),settings.advanceDays),'23:59')+59999;
    if(candidateMs>maxMs)reasons.push('只可以預約未來 '+settings.advanceDays+' 日內');
  }
  if(candidate.phone&&String(candidate.phone).trim()&&!isValidHKPhone(candidate.phone))
    reasons.push('請填電話頭5位（預約只儲存頭5位）');
  const bookings=(context.bookings||[]).filter(b=>b.date===candidate.date&&!isExcludedBooking(b,excludeId)&&isActiveBooking(b,nowMs));
  // 舊紀錄 start 解析唔到（invalidStart）：保守當全日阻擋該師傅/座位/電話，唔好隱形放行
  const bInterval=b=>{
    if(b.invalidStart||!extractTime(b.start))return null;
    const bs=timeToMinutes(b.start);
    const be=extractTime(b.end)?timeToMinutes(b.end):bs+(parseInt(b.duration,10)||60);
    return {start:bs,end:be,endBuf:be+(b.bufferMinutes||settings.bufferMinutes)};
  };
  let movementClash=false;
  const staffClash=bookings.some(b=>{
    if(b.staffName!==normalizeName(candidate.staffName))return false;
    const iv=bInterval(b); if(!iv)return true;
    const diffShop=!!(b.shop&&shop&&b.shop!==shop);
    const gap=diffShop?Math.max(buffer,settings.travelMinutes):buffer;
    const ok=(endM+gap<=iv.start)||(iv.end+gap<=startM);
    if(!ok&&diffShop&&!overlaps(startM,endM,iv.start,iv.end))movementClash=true;
    return !ok;
  });
  if(staffClash)reasons.push(movementClash
    ? '店間移動時間不足：呢位師傅前/後一個預約喺另一間店，中間要最少 '+settings.travelMinutes+' 分鐘移動'
    : '呢位師傅呢段時間已有預約（連緩衝）');
  // 座位：計候選時段內「同時在座」最大值（掃描線），唔係重疊總數
  const seatEvents=[]; let invalidSeat=0;
  bookings.filter(b=>!b.shop||b.shop===shop).forEach(b=>{
    const iv=bInterval(b);
    if(!iv){invalidSeat++;return;}
    const s=Math.max(startM,iv.start), e=Math.min(endM+buffer,iv.endBuf);
    if(s<e){seatEvents.push([s,1]);seatEvents.push([e,-1]);}
  });
  seatEvents.sort((a,b)=>(a[0]-b[0])||(a[1]-b[1]));
  let curSeat=0,maxSeat=0;
  seatEvents.forEach(ev=>{curSeat+=ev[1];if(curSeat>maxSeat)maxSeat=curSeat;});
  const seatCount=maxSeat+invalidSeat;
  if(shop&&seatCount+1>settings.seats[shop])reasons.push(shop+' 座位已滿（'+settings.seats[shop]+' 位）');
  const phone=normalizePhone(candidate.phone);
  if(phone&&!isSimultaneousBooking(candidate)&&bookings.some(b=>{if(isSimultaneousBooking(b))return false;if(normalizePhone(b.phone)!==phone)return false;const iv=bInterval(b);return !iv||overlaps(startM,endM,iv.start,iv.end);}))
    reasons.push('呢個電話頭5位同一時間已有預約；如客人要求同時做兩項服務，請備註注明「同時」再落單，否則改順序時間');
  const custWarnings=[];
  const custName=scrubLongDigits(candidate.customer||'').trim();
  if(custName&&!candidate.allowSameCustomerOverlap&&!isSimultaneousBooking(candidate)&&bookings.some(b=>{
      if(isSimultaneousBooking(b))return false;
      if(normalizeName(b.staffName)===normalizeName(candidate.staffName))return false;
      if(scrubLongDigits(b.customer||'').trim()!==custName)return false;
      const iv=bInterval(b);return !iv||overlaps(startM,endM,iv.start,iv.end);}))
    custWarnings.push('⚠️ 同一客人（'+custName+'）同一時間已有另一項預約待確認：同時做可以但一般唔會咁安排；如客人要求同時做請注明「同時」，否則改順序做（第二項喺第一項完結＋10分鐘後）');
  return{ok:reasons.length===0,reasons,warnings:custWarnings,settings,schedule,assignment,baseShop:noSchedule?'不排班・指定':(assignment?assignment.shop:(bookingOnly?'放假只做預約':'')),shop,start,end:minsToTime(endM),duration,seatCount,leaveStatus,bookingOnly,noSchedule,assignmentMode,skillWarnings,skillOverrideConfirmed};
}
function findAvailableSlots(context,options){
  options=options||{}; const settings=mergeSettings(context.settings);
  const schedule=context.schedule||computeSchedule(options.date,context.employees,context.holidays,context.overrides,context.bookings);
  const duration=parseInt(options.duration,10)||serviceDuration(options.serviceIds,settings);
  if(!duration)return{slots:[],schedule,duration,settings};
  const employees=migrateEmployees(context.employees); const byName={};employees.forEach(e=>byName[e.name]=e);
  const nowMs=context.now?new Date(context.now).getTime():Date.now();
  const load={};(context.bookings||[]).filter(b=>b.date===options.date&&isActiveBooking(b,nowMs))
    .forEach(b=>{load[b.staffName]=(load[b.staffName]||0)+(parseInt(b.duration,10)||60)+(b.bufferMinutes||settings.bufferMinutes);});
  const phoneForCheck=(options.phone&&isValidHKPhone(options.phone))?normalizePhone(options.phone):'';
  const byTime={};
  const designated=!!(options.staffName&&options.staffName!=='auto');
  const candidates=schedule.assignments.filter(a=>a.exists&&!a.onLeave&&a.start&&(!options.staffName||options.staffName==='auto'||a.name===options.staffName)) // V12.4.7 任何基地店師傅都可去服務店
    .map(a=>Object.assign({},a,{bookingOnly:false}));
  if(designated){
    // 特殊員工：唔排班，指定先可預約（營業時間內）；系統分配永遠唔出現
    const empS=byName[options.staffName];
    if(empS&&isNoScheduleEmployee(empS)&&!candidates.some(a=>a.name===empS.name)){
      candidates.push({name:empS.name,role:empS.role,shop:options.shop,start:settings.openTime,exists:true,onLeave:false,noSchedule:true,bookingOnly:false});
    }
    // 指定師傅嗰日放假只做預約：營業時間內可以指定預約；系統分配（auto）唔會出現佢
    const empBO=byName[options.staffName];
    const pBO=parseDate(options.date);
    if(empBO&&pBO&&holidayStatusForDay(effectiveHolidays(context.employees,context.holidays,pBO.year,pBO.month)[empBO.name],pBO.day)==='booking_only'
      &&!candidates.some(a=>a.name===empBO.name)){
      candidates.push({name:empBO.name,role:empBO.role,shop:options.shop,start:settings.openTime,exists:true,onLeave:true,leaveStatus:'booking_only',bookingOnly:true});
    }
  }
  candidates.forEach(a=>{
    const emp=byName[a.name]; if(!employeeCanDo(emp,options.serviceIds,settings))return;
    const earliest=Math.max(timeToMinutes(settings.openTime),(a.bookingOnly||a.noSchedule)?timeToMinutes(settings.openTime):timeToMinutes(a.start));
    const latestEnd=(a.bookingOnly||a.noSchedule)?timeToMinutes(settings.closeTime)
      :Math.min(timeToMinutes(settings.closeTime),timeToMinutes(a.start)+settings.workHours*60);
    let t=Math.ceil(earliest/settings.slotIntervalMinutes)*settings.slotIntervalMinutes;
    for(;t+duration<=latestEnd;t+=settings.slotIntervalMinutes){
      const cand={shop:options.shop,staffName:a.name,date:options.date,start:minsToTime(t),duration,serviceIds:options.serviceIds,phone:phoneForCheck,allowPast:options.allowPast,autoAssign:!designated,assignmentMode:designated?'designated':'auto'};
      const v=validateCandidate(Object.assign({},context,{schedule}),cand,options.excludeId);
      if(v.ok){(byTime[cand.start]=byTime[cand.start]||[]).push({staffName:a.name,shop:options.shop,baseShop:a.noSchedule?'不排班・指定':(a.bookingOnly?'放假只做預約':a.shop),start:cand.start,end:v.end,load:load[a.name]||0});}
    }
   });
  const slots=Object.keys(byTime).sort().map(time=>{
    const opts=byTime[time].sort((x,y)=>((x.baseShop===options.shop?0:1)-(y.baseShop===options.shop?0:1))||(x.load-y.load)||x.staffName.localeCompare(y.staffName)); // 優先基地喺服務店，其次最得閒
    return{time,end:opts[0].end,staffName:opts[0].staffName,baseShop:opts[0].baseShop,staffOptions:opts.map(o=>o.staffName),staffDetails:opts,availableStaff:opts.length};
  });
  return{slots,schedule,duration,settings};
}
// 待安排推薦：按技能、學徒規則、當值分店、空檔同忙碌程度排序。
// manual=true 係管理員手動派單推薦（學徒指甲可列出但標明手動；技能唔合只列警告唔推薦）。
function recommendBookingAssignees(context,options){
  options=options||{}; const settings=mergeSettings(context&&context.settings);
  const date=options.date; const duration=parseInt(options.duration,10)||serviceDuration(options.serviceIds,settings)||60;
  const schedule=context.schedule||computeSchedule(date,context.employees,context.holidays,context.overrides,context.bookings);
  const employees=migrateEmployees(context.employees); const byName={}; employees.forEach(e=>byName[e.name]=e);
  const nowMs=context.now?new Date(context.now).getTime():Date.now();
  const load={}; (context.bookings||[]).filter(b=>b.date===date&&isActiveBooking(b,nowMs))
    .forEach(b=>{load[b.staffName]=(load[b.staffName]||0)+(parseInt(b.duration,10)||60)+(b.bufferMinutes||settings.bufferMinutes);});
  const mode=options.manual?'manual':'auto';
  const rows=[];
  schedule.assignments.forEach(a=>{
    const emp=byName[a.name]; if(!emp||!a.exists||a.onLeave||!a.start||isNoScheduleEmployee(emp))return; // 特殊員工唔做系統/推薦派單
    // V12.4.7 任何基地店都可派去服務店，排序優先基地相同
    const warnings=skillAssignmentWarnings(emp,options.serviceIds,settings,{assignmentMode:mode});
    const missing=missingSkillCategories(emp,options.serviceIds,settings);
    const cand={shop:options.shop||a.shop,staffName:a.name,date,start:options.start,duration,serviceIds:options.serviceIds,
      phone:options.phone||'',allowPast:true,assignmentMode:mode,skillOverrideConfirmed:mode==='manual'};
    const v=validateCandidate(Object.assign({},context,{schedule}),cand,options.excludeId);
    rows.push({name:a.name,role:emp.role,shop:options.shop||a.shop,baseShop:a.shop,start:a.start,skills:employeeSkills(emp),
      load:load[a.name]||0,available:v.ok,recommended:v.ok&&missing.length===0,
      warnings,reasons:v.reasons});
  });
  return rows.sort((x,y)=>(Number(y.recommended)-Number(x.recommended))||(Number(y.available)-Number(x.available))||
    ((x.baseShop===(options.shop||x.baseShop)?0:1)-(y.baseShop===(options.shop||y.baseShop)?0:1))||
    (x.load-y.load)||x.name.localeCompare(y.name));
}
function summarizeBookingsByShop(bookings,date,nowMs){
  const out={};ALL_SHOPS.forEach(s=>out[s]=[]);
  (bookings||[]).filter(b=>b.date===date&&isActiveBooking(b,nowMs||Date.now())).forEach(b=>{
    if(out[b.shop])out[b.shop].push(b); else ALL_SHOPS.forEach(s=>{}); // 無店舖舊預約唔亂派，另列
    if(!b.shop)(out.unknown=out.unknown||[]).push(b);
  });
  Object.keys(out).forEach(k=>out[k].sort((a,b)=>(a.start+a.staffName).localeCompare(b.start+b.staffName)));
  return out;
}
function bookingRecord(candidate,settings){
  const s=mergeSettings(settings); const start=extractTime(candidate.start);
  const duration=parseInt(candidate.duration,10)||serviceDuration(candidate.serviceIds,s);
  const phoneFirst5=normalizePhone(candidate.phone);
  return{customer:scrubLongDigits(candidate.customer||''),phone:phoneFirst5,
    phoneFirst5,phoneLast4:phoneFirst5,shop:candidate.shop,staffName:normalizeName(candidate.staffName),
    staffId:String(candidate.staffId||''),date:candidate.date,start,end:minsToTime(timeToMinutes(start)+duration),duration,
    bufferMinutes:s.bufferMinutes,serviceIds:candidate.serviceIds||[],item:String(candidate.item||''),serviceType:String(candidate.serviceType||''),
    remarks:scrubLongDigits(candidate.remarks||''),source:String(candidate.source||'web-test'),status:String(candidate.status||'confirmed'),
    holdExpiresAt:candidate.holdExpiresAt||null,createdAt:candidate.createdAt||Date.now(),updatedAt:Date.now(),
    sourceKey:scrubLongDigits(candidate.sourceKey||''),deposit:parseInt(candidate.deposit,10)||0,
    unassigned:!!candidate.unassigned,originalTitle:scrubLongDigits(candidate.originalTitle||''),
    assignmentMode:assignmentModeOf(candidate),skillOverrideConfirmed:!!candidate.skillOverrideConfirmed,simultaneous:!!(candidate.simultaneous||isSimultaneousBooking(candidate))};
}
// Firebase transaction：喺同一個月份節點內再驗證先寫入，兩個客人同時搶同一位只會一個成功。
// 限制：排班/設定係交易外讀入，交易只保證預約之間唔撞；無 Auth 時亦唔係保安邊界。
function createBookingAtomic(database,context,candidate,excludeId){
  const p=parseDate(candidate.date); if(!p)return Promise.resolve({ok:false,reasons:['日期唔啱']});
  // excludeId：改期時排除自己舊筆；可以傳字串 id 或 {id,staffName,dayKey,monthKey}（建議複合）
  const exclude=excludeId||candidate.excludeId||candidate._exclude||(context&&context.excludeId)||null;
  const monthRef=database.ref(DB_PREFIX+'bookings/'+p.monthKey);
  const id=monthRef.push().key; let failure=null;
  return monthRef.transaction(current=>{
    failure=null;
    const flat=flattenBookings(current||{},p.monthKey,context&&context.now?new Date(context.now).getTime():Date.now());
    const v=validateCandidate(Object.assign({},context,{bookings:flat}),candidate,exclude);
    if(!v.ok){failure=v.reasons;return;}
    const next=current&&typeof current==='object'?JSON.parse(JSON.stringify(current)):{};
    next[candidate.staffName]=next[candidate.staffName]||{};
    next[candidate.staffName][p.dayKey]=next[candidate.staffName][p.dayKey]||{};
    next[candidate.staffName][p.dayKey][id]=bookingRecord(candidate,context.settings);
    return next;
  }).then(result=>result.committed?{ok:true,id,monthKey:p.monthKey,dayKey:p.dayKey}:{ok:false,reasons:failure||['時段啱啱俾人訂咗，請重新揀']});
}
// 確認/取消預留用 transaction：再驗證狀態仍係 held、未過期、無撞期先改，
// 避免過期後另一客人訂咗、舊 hold 之後先確認造成雙重預約。
function transitionBookingAtomic(database,booking,toStatus,context){
  if(!booking||!booking.monthKey||!booking.staffName||!booking.dayKey||booking.id===undefined||booking.id===null||booking.id==='')
    return Promise.resolve({ok:false,reasons:['預約紀錄唔完整，請重新整理']});
  const monthRef=database.ref(DB_PREFIX+'bookings/'+booking.monthKey);
  let failure=null, already=false;
  return monthRef.transaction(current=>{
    failure=null; already=false;
    const dayNode=current&&current[booking.staffName]&&current[booking.staffName][booking.dayKey];
    const rec=dayNode&&dayNode[booking.id];
    if(!rec){failure=['搵唔到呢筆預約，可能已被取消或改期'];return;}
    const nowMs=Date.now();
    const st=normalizeStatus(rec.status,rec.holdExpiresAt,nowMs);
    if(toStatus==='confirmed'){
      if(st==='confirmed'){already=true;return;}
      if(st!=='held'){failure=[st==='expired'?'預留已過期，請重新揀時間':'呢筆預約狀態已改變，唔可以確認'];return;}
      const flat=flattenBookings(current||{},booking.monthKey,nowMs);
      const cand={shop:rec.shop,staffName:booking.staffName,date:rec.date,start:rec.start,
        duration:rec.duration,serviceIds:rec.serviceIds||[],phone:rec.phone,allowPast:true,
        assignmentMode:rec.assignmentMode||'designated',skillOverrideConfirmed:!!rec.skillOverrideConfirmed};
      const exclude={id:booking.id,staffName:booking.staffName,dayKey:booking.dayKey,monthKey:booking.monthKey};
      let v;
      if(context&&(context.employees||context.schedule)){
        v=validateCandidate(Object.assign({},context,{bookings:flat,now:new Date(nowMs)}),cand,exclude);
      }else{
        const s=timeToMinutes(rec.start), e=s+(parseInt(rec.duration,10)||60);
        const clash=flat.filter(b=>b.date===rec.date&&!isExcludedBooking(b,exclude)&&isActiveBooking(b,nowMs))
          .some(b=>(b.staffName===booking.staffName||(rec.phone&&normalizePhone(b.phone)===normalizePhone(rec.phone)))
            &&(!extractTime(b.start)||overlaps(s,e,timeToMinutes(b.start),timeToMinutes(b.end||b.start))));
        v={ok:!clash,reasons:clash?['呢段時間啱啱俾其他預約佔咗，請重新揀時間']:[]};
      }
      if(!v.ok){failure=v.reasons;return;}
    }else if(toStatus==='cancelled'){
      if(st==='cancelled'||st==='expired'){already=true;return;}
    }
    const next=JSON.parse(JSON.stringify(current));
    next[booking.staffName][booking.dayKey][booking.id]=Object.assign({},rec,{status:toStatus,holdExpiresAt:null,updatedAt:nowMs});
    return next;
  }).then(result=>(result.committed||already)
    ?{ok:true,id:booking.id,monthKey:booking.monthKey,dayKey:booking.dayKey,already:already}
    :{ok:false,reasons:failure||['預約狀態已改變，請重新整理']});
}
function confirmBookingAtomic(database,booking,context){return transitionBookingAtomic(database,booking,'confirmed',context);}
function cancelBookingAtomic(database,booking){return transitionBookingAtomic(database,booking,'cancelled',null);}
function updateBookingStatus(database,booking,status,extra){
  const path=DB_PREFIX+'bookings/'+booking.monthKey+'/'+booking.staffName+'/'+booking.dayKey+'/'+booking.id;
  return database.ref(path).update(Object.assign({status,updatedAt:Date.now()},extra||{}));
}

function migrateOverrides(overrides){ const r={}; if(!overrides||typeof overrides!=='object')return r; Object.keys(overrides).forEach(d=>{ r[d]=migrateDayOverride(overrides[d]); }); return r; }
// ===== V12.4.1 共用登入 session（排班/預約/後台三頁共用）=====
// 以前登入狀態只存喺頁面記憶體（state.currentRole），一跳去另一頁就無咗，
// 返嚟排班頁要重新登入。而家存 localStorage，12 小時內跳頁/重開都保持登入；
// 只有撳「安全登出」或者過期先清除。⚠️ 前端 session 只係方便，唔係真保安
// （無 Firebase Auth）；12 小時到期係為咗減低共用 iPad 俾人用到嘅風險。
const SESSION_KEY = DB_PREFIX + 'login_session';
const ADMIN_FLAG_KEY = DB_PREFIX + 'admin_ok';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
function sessionStorageOr(storage){ if(storage) return storage; try{ return global.localStorage; }catch(e){ return null; } }
function saveLoginSession(role, employeeId, employeeName, storage, now){
  const st = sessionStorageOr(storage); if(!st) return null;
  const t = now || Date.now();
  const sess = { role: role, employeeId: String(employeeId||''), employeeName: String(employeeName||''), loginAt: t, expiresAt: t + SESSION_TTL_MS };
  try{ st.setItem(SESSION_KEY, JSON.stringify(sess)); }catch(e){}
  return sess;
}
function loadLoginSession(storage, now){
  const st = sessionStorageOr(storage); if(!st) return null;
  let raw = null, sess = null;
  try{ raw = st.getItem(SESSION_KEY); }catch(e){}
  if(raw === null || raw === undefined) return null;
  try{ sess = JSON.parse(raw); }catch(e){ clearLoginSession(storage); return null; }
  if(!sess || (sess.role !== 'manager' && sess.role !== 'employee') || !sess.expiresAt || (now || Date.now()) > sess.expiresAt){
    clearLoginSession(storage);
    return null;
  }
  return sess;
}
function clearLoginSession(storage){
  const st = sessionStorageOr(storage); if(!st) return;
  try{ st.removeItem(SESSION_KEY); }catch(e){}
  try{ if(global.sessionStorage){ global.sessionStorage.removeItem(ADMIN_FLAG_KEY); global.sessionStorage.removeItem('admin_test_ok'); } }catch(e){}
}

// ===== V12.4.1 正式版資料匯入測試區：純映射邏輯（可測試）=====
// 只讀正式版 v8_*、只寫測試區 v12test_*。員工店舖同手動微調做五店→三店遷移；
// 所有密碼欄位一律剔除，唔會將正式版密碼複製入公開可讀嘅測試區；
// 測試版管理員密碼保留 Chan 喺測試版設定嗰個。
function isSecretKey(key){
  const k=String(key||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(['password','passwd','passmanager','passemployee','pass','pwd','token','apikey','geminiapikey','secret','accesstoken','authtoken','credential','credentials','privatekey'].includes(k))return true;
  return k.includes('password')||k.includes('passwd')||k.includes('apikey')||k.includes('token')||k.includes('secret');
}
function stripSecretsDeep(value){
  if(Array.isArray(value)) return value.map(stripSecretsDeep);
  if(value && typeof value === 'object'){
    const out = {};
    Object.keys(value).forEach(k=>{ if(!isSecretKey(k)) out[k] = stripSecretsDeep(value[k]); });
    return out;
  }
  return value;
}
function countMonthEntries(node){
  // node: { '2026-12': {...}, ... } -> {months, entries}
  let months = 0, entries = 0;
  if(node && typeof node === 'object') Object.keys(node).forEach(m=>{
    months++;
    const v = node[m];
    if(v && typeof v === 'object') entries += Object.keys(v).length;
  });
  return { months, entries };
}
// CRM 檔案合併（同一電話頭5位撞 key 時用）：唔降級、唔洗走已有資料。
// 姓名取有意義嗰個；Active Booker 贏；文字欄位唔同就併埋；時間取最新；數字取較大。
function mergeProfileRecords(a,b){
  const out=Object.assign({},a||{});
  const meaningful=v=>{const t=String(v==null?'':v).trim();return t&&t!=='無'&&t!=='無紀錄'&&t!=='未命名諮詢客'&&t!=='尚無對話提取特徵'&&t!=='無特別指定款式'?t:'';};
  Object.keys(b||{}).forEach(k=>{
    const bv=b[k], av=out[k];
    if(bv==null||bv==='')return;
    if(av==null||av===''){out[k]=bv;return;}
    if(k==='fullPhone'){if(!normalizeFullPhone(av)&&normalizeFullPhone(bv))out[k]=normalizeFullPhone(bv);return;}
    if(k==='status'){if(bv==='Active Booker')out[k]=bv;return;}
    if(k==='timestamp'||k==='createdAt'||k==='updatedAt'){out[k]=Math.max(Number(av)||0,Number(bv)||0);return;}
    if(typeof av==='number'&&typeof bv==='number'){out[k]=Math.max(av,bv);return;}
    if(typeof av==='string'&&typeof bv==='string'){
      const ma=meaningful(av),mb=meaningful(bv);
      if(!ma&&mb){out[k]=bv;return;}
      if(ma&&mb&&ma!==mb&&(k==='preferredStyle'||k==='traits')){out[k]=ma.includes(mb)?ma:ma+'；'+mb;}
      return;
    }
  });
  return out;
}
// WhatsApp 聯絡人顯示名解析備註（Chan 2026-12-31 更正）：
// 「450」係眼睫毛價錢，唔係師傅名；「茉莉」係已離職好耐嘅前員工，
// 只可保留作歷史紀錄，唔可當現行指定師傅，亦唔加入現職名單。
const FORMER_STAFF_NOTES = { '茉莉':'前員工，已離職' };
function normalizeFormerStaffText(value){
  let text=String(value==null?'':value);
  if(!text.includes('茉莉'))return text;
  text=text
    .replace(/最近([^；;]*?)指定茉莉/g,'最近$1紀錄曾提及前員工茉莉（已離職，非現行指定）')
    .replace(/睫毛450指定茉莉/g,'睫毛價錢450；歷史曾指定前員工茉莉（已離職，非現行指定）')
    .replace(/指定茉莉/g,'歷史曾指定前員工茉莉（已離職，非現行指定）');
  if(text.includes('茉莉')&&!text.includes('前員工茉莉'))
    text=text.replace(/茉莉/g,'前員工茉莉（已離職）');
  return text;
}
// 單一 profile 內容清理：文字截長數字串；fullPhone 保留完整（CRM 專用），
// 其他 phone 類欄位只留頭5位。fullPhone 無效就剔除，唔留半截號碼。
function scrubProfileRecord(rec){
  const out={};
  Object.keys(rec||{}).forEach(k=>{
    const v=rec[k];
    if(k==='fullPhone'){const f=normalizeFullPhone(v);if(f)out.fullPhone=f;}
    else if(/phone/i.test(k)&&typeof v!=='object')out[k]=normalizePhone(v);
    else if(typeof v==='string')out[k]=scrubLongDigits(v);
    else out[k]=v;
  });
  // 450 係睫毛價錢，唔可入師傅欄；茉莉係前員工，只留歷史，唔作現行指定。
  ['lastTeacher','preferredTeacher','teacher','staffName'].forEach(k=>{
    if(typeof out[k]!=='string')return;
    const teacher=out[k].trim();
    if(teacher==='450'||teacher==='茉莉')delete out[k];
    else out[k]=normalizeFormerStaffText(out[k]);
  });
  ['preferredStyle','traits','notes','remarks'].forEach(k=>{
    if(typeof out[k]==='string')out[k]=normalizeFormerStaffText(out[k]);
  });
  const mentionsFormerStaff=Object.values(out).some(v=>typeof v==='string'&&v.includes('茉莉'));
  if(mentionsFormerStaff){
    out.formerTeacher='茉莉（前員工，已離職）';
    out.formerTeacherNote='450係眼睫毛價錢，唔係師傅；茉莉只作歷史紀錄，非現行指定師傅';
  }
  // phone 欄位本身填咗完整號碼時，順手抽去 fullPhone（匯入相容），phone 只留頭5位
  if(!out.fullPhone){const f=normalizeFullPhone((rec||{}).phone);if(f)out.fullPhone=f;}
  return out;
}
// profiles 節點清理/匯入共用：key 一律改做電話頭5位，撞 key 合併。
// key 無數字或正規化後不足 5 位就保留原 key（唔作號碼），但內容照截。
function cleanProfilesNode(rawProfiles){
  const out={}; const counts={scanned:0,rekeyed:0,merged:0,changed:0,fullPhoneStored:0,fullPhoneConflict:0};
  Object.keys(rawProfiles||{}).forEach(key=>{
    const rec=rawProfiles[key];
    if(!rec||typeof rec!=='object')return;
    counts.scanned++;
    const first5=normalizePhone(key);
    const newKey=first5.length===5?first5:key;
    if(newKey!==key)counts.rekeyed++;
    const cleaned=scrubProfileRecord(rec);
    const keyFull=normalizeFullPhone(key);
    if(keyFull&&!cleaned.fullPhone)cleaned.fullPhone=keyFull;
    if(JSON.stringify(cleaned)!==JSON.stringify(rec)||newKey!==key)counts.changed++;
    if(out[newKey]){
      counts.merged++;
      if(out[newKey].fullPhone&&cleaned.fullPhone&&out[newKey].fullPhone!==cleaned.fullPhone)counts.fullPhoneConflict++;
      out[newKey]=mergeProfileRecords(out[newKey],cleaned);
    } else out[newKey]=cleaned;
    if(out[newKey].fullPhone)counts.fullPhoneStored=Object.values(out).filter(r=>r.fullPhone).length;
  });
  return {profiles:out,counts};
}
// bookings 節點清理（全部月份）：逐筆預約 phone/phoneFirst5/phoneLast4 只留頭5位，
// 姓名/備註/原文/sourceKey 截長數字串。回傳新節點 + 統計，唔改輸入。
function cleanBookingsNode(rawBookings){
  const counts={scanned:0,changed:0};
  const walk=x=>{
    if(Array.isArray(x))return x.map(walk);
    if(!x||typeof x!=='object')return x;
    const isBooking=('phone' in x)||('phoneLast4' in x)||('phoneFirst5' in x)||
      (('customer' in x||'customerName' in x)&&('date' in x||'start' in x||'staffName' in x));
    if(!isBooking){const o={};Object.keys(x).forEach(k=>{o[k]=walk(x[k]);});return o;}
    counts.scanned++;
    const out=Object.assign({},x);
    const first5=normalizePhone(x.phone||x.phoneFirst5||x.phoneLast4||'');
    if('phone' in x||first5)out.phone=first5;
    out.phoneFirst5=first5; out.phoneLast4=first5;
    ['customer','customerName','remarks','originalTitle','sourceKey','item'].forEach(k=>{
      if(typeof out[k]==='string')out[k]=scrubLongDigits(out[k]);
    });
    if(JSON.stringify(out)!==JSON.stringify(x))counts.changed++;
    return out;
  };
  return {bookings:walk(rawBookings||{}),counts};
}
// CRM 匯入（WhatsApp 客戶整合用）：接受陣列或 {profiles:{...}}；完整號碼只入
// profile.fullPhone，key 同所有顯示欄位只用頭5位。回傳待寫 profiles + 統計/警告，
// 警告唔含完整號碼。唔寫預約節點。
function buildCrmImport(input){
  let list=[];
  if(Array.isArray(input))list=input;
  else if(input&&Array.isArray(input.customers))list=input.customers;
  else if(input&&input.profiles&&typeof input.profiles==='object')
    list=Object.keys(input.profiles).map(k=>Object.assign({},input.profiles[k],{phone:(input.profiles[k]||{}).phone||k}));
  else if(input&&typeof input==='object')
    list=Object.keys(input).filter(k=>input[k]&&typeof input[k]==='object').map(k=>Object.assign({},input[k],{phone:input[k].phone||k}));
  const raw={}; const warnings=[]; let skipped=0;
  list.forEach((rec,i)=>{
    if(!rec||typeof rec!=='object'){skipped++;return;}
    const full=normalizeFullPhone(rec.fullPhone||rec.phone||rec.whatsapp||'');
    const first5=normalizePhone(rec.phone||rec.fullPhone||rec.whatsapp||'');
    if(first5.length!==5){skipped++;warnings.push('第 '+(i+1)+' 筆無有效電話，已跳過');return;}
    const clean=scrubProfileRecord(Object.assign({},rec,{phone:first5}));
    if(full)clean.fullPhone=full;
    if(raw[first5]&&raw[first5].fullPhone&&clean.fullPhone&&raw[first5].fullPhone!==clean.fullPhone)
      warnings.push('電話頭5位 '+first5+' 有兩個唔同完整號碼，保留第一個，請人手核對');
    raw[first5]=raw[first5]?mergeProfileRecords(raw[first5],clean):clean;
  });
  return {profiles:raw,counts:{total:list.length,imported:Object.keys(raw).length,skipped,
    fullPhoneStored:Object.values(raw).filter(r=>r.fullPhone).length},warnings};
}
// 寫入 CRM 匯入：逐個 profile transaction 合併（唔洗走已有資料），只寫 profiles。
function importCrmProfiles(database,input){
  const built=buildCrmImport(input);
  const keys=Object.keys(built.profiles);
  let i=0;
  const step=()=>{
    if(i>=keys.length)return Promise.resolve(Object.assign({ok:true},built));
    const k=keys[i++];
    return database.ref(DB_PREFIX+'profiles/'+k).transaction(current=>
      mergeProfileRecords(scrubProfileRecord(current||{}),built.profiles[k])).then(step);
  };
  return step();
}
// 清理預覽統計（admin 確認對話用）：只計數，唔寫入。
function planPhoneCleanup(rawBookings,rawProfiles){
  const b=cleanBookingsNode(rawBookings||{});
  const pr=cleanProfilesNode(rawProfiles||{});
  return {bookingScanned:b.counts.scanned,bookingChanged:b.counts.changed,
    profileScanned:pr.counts.scanned,profileChanged:pr.counts.changed,
    profileRekeyed:pr.counts.rekeyed,profileMerged:pr.counts.merged,
    fullPhoneStored:pr.counts.fullPhoneStored||0,fullPhoneConflict:pr.counts.fullPhoneConflict||0,
    totalChanged:b.counts.changed+pr.counts.changed};
}
// 執行清理：兩個節點各自 transaction（讀-改-寫原子化，唔會洗走清理期間新入嘅預約），
// 只寫 v12test_bookings / v12test_profiles。回傳實際改動統計。
function runPhoneCleanup(database){
  let bCounts={scanned:0,changed:0}, pCounts={scanned:0,changed:0,rekeyed:0,merged:0};
  const bookingsRef=database.ref(DB_PREFIX+'bookings');
  const profilesRef=database.ref(DB_PREFIX+'profiles');
  return bookingsRef.transaction(current=>{
    const r=cleanBookingsNode(current||{});
    bCounts=r.counts;
    return r.bookings;
  }).then(()=>profilesRef.transaction(current=>{
    const r=cleanProfilesNode(current||{});
    pCounts=r.counts;
    return r.profiles;
  })).then(()=>({ok:true,bookingScanned:bCounts.scanned,bookingChanged:bCounts.changed,
    profileScanned:pCounts.scanned,profileChanged:pCounts.changed,
    profileRekeyed:pCounts.rekeyed,profileMerged:pCounts.merged}));
}
function buildProductionImport(source, currentTestSettings, currentTestEmployees){
  source = source || {};
  const writes = {}; const counts = {};
  const empList = Array.isArray(source.employees) ? source.employees
    : (source.employees && typeof source.employees === 'object' ? Object.values(source.employees) : []);
  const currentSkillsByName={}; const currentSkillsById={};
  migrateEmployees(currentTestEmployees||[]).forEach(e=>{
    currentSkillsByName[e.name]=e.skills;
    if(e.id)currentSkillsById[e.id]=e.skills;
  });
  const currentByName={}; migrateEmployees(currentTestEmployees||[]).forEach(e=>currentByName[e.name]=e);
  const employees = migrateEmployees(empList).map(e=>{
    // 正式版匯入唔可以洗走測試區已設定技能；以工號優先、姓名其次保留。
    const kept=(e.id&&currentSkillsById[e.id])||currentSkillsByName[e.name]||e.skills;
    const cur=currentByName[e.name]||{};
    return Object.assign({}, e, { password: '', skills: kept,
      noSchedule:!!(e.noSchedule||cur.noSchedule), specialRole:e.specialRole||cur.specialRole||'' });
  });
  // 正式版未有特殊員工時，保留測試區阿靈/小月/巧，匯入唔可以洗走
  migrateEmployees(currentTestEmployees||[]).forEach(e=>{
    if(isNoScheduleEmployee(e)&&!employees.some(x=>x.name===e.name))
      employees.push(Object.assign({},e,{password:''}));
  });
  if(employees.length){ writes[DB_PREFIX+'employees'] = employees; counts.employees = employees.length; }
  // 按月節點：holidays / overrides / special_notes / pending_approvals / bookings
  const monthNodes = [
    ['holidays', v=>{ const o={}; Object.keys(v||{}).forEach(m=>{ o[m]=normalizeHolidays(v[m]); }); return o; }],
    ['overrides', v=>{ const o={}; Object.keys(v||{}).forEach(m=>{ o[m]=migrateOverrides(v[m]); }); return o; }],
    ['special_notes', v=>stripSecretsDeep(v)],
    ['pending_approvals', v=>stripSecretsDeep(v)],
    ['bookings', v=>{ const o=stripSecretsDeep(v); // shop 五店→三店映射 + 電話只留頭5位（V12.4.2）
      const walk=x=>{ if(Array.isArray(x)) x.forEach(walk); else if(x&&typeof x==='object'){ if(x.shop) x.shop=migrateShopName(x.shop)||x.shop; Object.values(x).forEach(walk); } };
      walk(o); return cleanBookingsNode(o).bookings; }]
  ];
  monthNodes.forEach(([name, fn])=>{
    const src = source[name];
    if(src && typeof src === 'object' && Object.keys(src).length){
      writes[DB_PREFIX+name] = fn(src);
      counts[name] = countMonthEntries(src);
    }
  });
  if(source.profiles && typeof source.profiles === 'object' && Object.keys(source.profiles).length){
    // 顧客檔案 key 改電話頭5位、撞 key 合併，完整號碼唔入測試區（V12.4.2）
    writes[DB_PREFIX+'profiles'] = cleanProfilesNode(stripSecretsDeep(source.profiles)).profiles;
    counts.profiles = Object.keys(writes[DB_PREFIX+'profiles']).length;
  }
  // 設定：只帶非密碼部分；測試版管理員/員工通用密碼保留現有測試版設定
  if(source.settings && typeof source.settings === 'object'){
    const merged = Object.assign({}, stripSecretsDeep(source.settings), {
      passManager: (currentTestSettings && currentTestSettings.passManager) || '',
      passEmployee: (currentTestSettings && currentTestSettings.passEmployee) || ''
    });
    writes[DB_PREFIX+'settings'] = merged;
    counts.settings = true;
  }
  const missing = [];
  if(!employees.length) missing.push('員工');
  if(!counts.holidays) missing.push('放假');
  const blocked = missing.length > 0;
  return { writes: blocked ? {} : writes, counts, blocked,
    blockReason: blocked ? '正式版' + missing.join('同') + '資料讀唔到或者係空，為免部分匯入令測試區資料不一致，已取消匯入。' : '' };
}

// ===== V12.4.1 提醒事項預約匯入：解析 + 分店推算（純邏輯，可測試）=====
// Chan 規則：提醒文字有員工名 = 指定師傅，分店 = 師傅嗰日當值分店（排班推算）；
// 無員工名 = 待安排，預設 G38A；5–8 位數字（或 +852 全號）= 客人電話，只留頭5位（V12.4.2）；
// 要求/喜好/定金保留喺備註。顧客資料只經匯入 JSON 入測試區，唔寫入代碼。
const UNASSIGNED_STAFF = '待安排';
// 師傅別名表（可擴充）：提醒文字常見同音字/串法 → 員工正名。
// 英文正名別名一律當指定師傅；條件別名（橙橙→澄澄，Chan 2026-12-28 確認；
// Sunny→珍，Chan 2026-12-29 確認；Mandy→Mandy婷，Chan 2027-01-01 確認）只喺無其他指定師傅時先當師傅，
// 避免標題已有指定師傅時搶走真係叫嗰個名嘅客人。
const REMINDER_TECH_ALIASES = { luica:'Lucia', lucia:'Lucia', alice:'ALICE', cici:'Cici', tt:'TT', ruby:'RUBY', jackie:'Jackie', amy:'AMY' };
const REMINDER_TECH_ALIASES_ZH = { '橙橙':'澄澄' };
const REMINDER_TECH_ALIASES_CONDITIONAL = { '橙橙':'澄澄', sunny:'珍', mandy:'Mandy婷', ling:'阿靈', '靈':'阿靈', '妹妹':'巧' };
// 特殊員工名要小心解析：阿靈明確；小月/巧可能係客人，靠語境判斷（見 parseReminderItem）
const SPECIAL_AMBIGUOUS_NAMES = ['小月','巧'];
function reminderSourceKey(item, suffix){
  // sourceKey 會存入預約紀錄：截長數字串，完整電話唔可以經 sourceKey 入庫
  const base = scrubLongDigits(item && item.sourceKey || ((item&&item.date||'')+'-'+(item&&item.time||'')+'-'+(item&&item.title||'')));
  return suffix ? base + '#' + suffix : base;
}
function parseReminderItem(item, employeesInput, settings){
  const title = String(item && item.title || '').trim();
  const date = String(item && item.date || '').trim();
  const start = extractTime(item && item.time) || '';
  const employees = migrateEmployees(employeesInput || []);
  const warnings = [];
  if(!parseDate(date)) warnings.push('日期唔啱');
  if(!start) warnings.push('時間唔啱');
  // 電話：5–8 位數字或 +852 全號（定金金額唔計）；取最長一組，只留頭5位（V12.4.2）
  const titleClean = title.replace(/\d+月\d+日/g,' ').replace(/(\d{1,2}):(\d{2})(\d{5,8})/g,' $3 ').replace(/於\s*\d{1,2}:\d{2}/g,' ');
  const depositM = titleClean.match(/已收定金[^0-9]*(\d+)/);
  const deposit = depositM ? parseInt(depositM[1],10) : 0;
  const nums = (titleClean.match(/\+?852[\s-]?\d{8}|\d{5,8}/g) || [])
    .filter(n => !(deposit && n.replace(/[^\d]/g,'') === String(deposit)));
  const phoneRaw = nums.length ? nums.sort((a,b)=>b.replace(/[^\d]/g,'').length-a.replace(/[^\d]/g,'').length)[0] : '';
  const phone = phoneRaw ? normalizePhone(phoneRaw) : '';
  // 指定師傅：員工名單入面嘅名出現喺標題（英文名大小寫不分）+ 別名 luica→Lucia
  const found = [];
  const lower = title.toLowerCase();
  employees.forEach(e=>{
    const name = e.name; if(!name) return;
    if(SPECIAL_AMBIGUOUS_NAMES.includes(name))return; // 小月/巧另行語境判斷，避免客人同名被搶
    if(title.includes(name) || lower.includes(name.toLowerCase())) found.push(name);
  });
  // 阿靈：員工名單未加入都認得（同步先行）；已有其他師傅時仍當指定（可多項服務）
  if(title.includes('阿靈')&&!found.includes('阿靈'))found.push('阿靈');
  // 小月：專門紋眉。只喺紋眉語境 + 無其他指定師傅 + 唔係「小月奶奶/朋友」客人稱呼時先當師傅
  // 例：「94210补眉小月」→指定小月；「眉毛小月奶奶朋友」→客人，待安排
  if(!found.length&&title.includes('小月')&&/補眉|补眉|紋眉|雾眉|霧眉|眉毛/.test(title)
     &&!/小月\s*(奶奶|朋友|媽媽|妈妈|姐姐|妹妹)/.test(title)){
    found.push('小月');
    warnings.push('標題寫「小月」同紋眉，按專門紋眉員工當指定小月，唔係客人名字');
  }
  // 巧：主要招待。只喺無其他師傅、且「巧」喺服務/電話前後或標題尾先當指定；巧克力等詞唔計
  if(!found.length&&title.includes('巧')&&!/巧克力|巧妙|碰巧|剛巧|刚巧/.test(title)
     &&/(指甲|睫毛|眉|\d{5,8})\s*巧\s*$|巧\s*(指甲|睫毛|眉)|^巧(?=[\d\s])/.test(title)){
    found.push('巧');
    warnings.push('標題寫「巧」，按接待特殊員工當指定巧，唔係客人名字');
  }
  Object.keys(REMINDER_TECH_ALIASES).forEach(alias=>{
    if(lower.includes(alias)){
      const canon = REMINDER_TECH_ALIASES[alias];
      const emp = employees.find(e=>e.name.toLowerCase()===canon.toLowerCase());
      const name = emp ? emp.name : canon;
      if(!found.includes(name)) found.push(name);
      if(alias==='luica') warnings.push('標題寫「luica」，推測係 Lucia，請確認');
    }
  });
  const appliedConditionalAliases = [];
  Object.keys(REMINDER_TECH_ALIASES_CONDITIONAL).forEach(alias=>{
    const present = /[A-Za-z]/.test(alias) ? new RegExp('(?<![a-z])'+alias.toLowerCase()+'(?![a-z])').test(lower) : title.includes(alias);
    if(!present) return;
    if(found.length) return; // 已有其他指定師傅：別名當客人名字保留，唔搶
    const canon = REMINDER_TECH_ALIASES_CONDITIONAL[alias];
    const emp = employees.find(e=>e.name===canon);
    if(!emp&&!specialStaffInfo(canon)) return;
    found.push(emp?emp.name:canon);
    appliedConditionalAliases.push(alias);
    warnings.push('標題寫「'+alias+'」，按'+(/[A-Za-z]/.test(alias)?'別名':'同音別名')+'當指定師傅 '+canon+'（Chan 確認），唔係客人名字');
  });
  // 服務判斷
  const isLash = /眼睫毛|睫毛/.test(title);
  const isBrow = /眉毛|霧眉|雾眉|紋眉|纹眉|補眉|补眉/.test(title);
  const handFoot = /手[，,、\s]*腳|手脚|手腳/.test(title);
  let serviceIds, serviceLabel;
  if(isLash){ serviceIds=['lash_1']; serviceLabel = /補睫毛/.test(title) ? '補睫毛（以日式單根美睫時長計，待確認）' : '眼睫毛'; }
  else if(isBrow){ serviceIds=['brow_1']; serviceLabel=/補眉|补眉/.test(title)?'補眉':'眉毛'; }
  else if(handFoot && found.length<2){ serviceIds=['h_base_1','f_base_1']; serviceLabel='手＋腳指甲'; }
  else { serviceIds=['h_base_1']; serviceLabel='指甲'; }
  // 顧客名：剔除師傅名、電話、服務字眼、定金字眼後剩低嘅文字
  let cust = titleClean;
  found.forEach(n=>{ cust = cust.split(n).join(' '); cust = cust.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),' '); });
  appliedConditionalAliases.forEach(a=>{ cust = cust.replace(new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),' '); });
  cust = cust.replace(/luica/gi,' ').replace(/\+?852[\s-]?\d{8}/g,' ').replace(/\d{5,8}/g,' ')
    .replace(/已收定金[^0-9]*\d+/g,' ').replace(/新年/g,' ')
    .replace(/指甲|眼睫毛|補睫毛|补睫毛|睫毛|眉毛|補眉|补眉|霧眉|雾眉|紋眉|纹眉|手脚|手腳|三位/g,' ')
    .replace(/[，。,.、·:：;；\-—]/g,' ').replace(/\s+/g,' ').trim();
  // 已知顧客名優先保留；「英文/靈/要牢固」等屬備註唔係人名
  const noteWords = [];
  ['英文','要牢固'].forEach(w=>{ if(cust.includes(w)){ noteWords.push(w==='英文'?'英文（可能客人講英文，待確認）':w); cust=cust.split(w).join(' ').replace(/\s+/g,' ').trim(); } });
  cust = cust.replace(/(^|\s)(手|腳|做)(?=\s|$)/g,' ').replace(/\s+/g,' ').trim();
  if(/^(jk)(\s+jk)+$/i.test(cust)) cust='JK';
  if(/^jk$/i.test(cust)) cust='JK';
  if(/^kk$/i.test(cust)) cust='KK';
  if(/^sunny$/i.test(cust)) cust='Sunny';
  const remarksParts = ['提醒事項原文：「'+scrubLongDigits(title)+'」'];
  if(noteWords.length) remarksParts.push('注意事項：'+noteWords.join('、'));
  if(deposit) remarksParts.push('已收定金現金 '+deposit);
  if(phone) remarksParts.push('電話頭5位 '+phone+'（預約只儲存頭5位）');
  const base = { date, start, customer:scrubLongDigits(cust), phone, deposit, serviceLabel,
    remarks:remarksParts.join('；'), originalTitle:scrubLongDigits(title), warnings };
  const mk = (staffName, svcIds, label, suffix, extraWarn) => Object.assign({}, base, {
    simultaneous: SIMULTANEOUS_RE.test(title),
    staffName: staffName || UNASSIGNED_STAFF, unassigned: !staffName,
    serviceIds: svcIds, serviceLabel: label || serviceLabel,
    duration: serviceDuration(svcIds, settings) || 60,
    sourceKey: reminderSourceKey(item, suffix),
    warnings: warnings.concat(extraWarn||[]) });
  // 三位三師傅（例：Lucia 二妹Alice 指甲三位）→ 三筆連結預約
  if(/三位/.test(title) && found.length>=2){
    return found.map((n,i)=>mk(n,['h_base_1'],'指甲','p'+(i+1),
      ['三位客人同行：已拆做 '+found.length+' 筆，各跟指定師傅分店；如三位要同一間店請喺後台調整']));
  }
  // 手腳分兩位師傅（例：指甲Cici 手，腳Alice）→ 兩筆同時間
  if(handFoot && found.length>=2){
    const handM = title.match(new RegExp('(' + found.map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') + ')\\s*手','i'));
    const footM = title.match(/腳\s*([A-Za-z\u4e00-\u9fff]+)/);
    let handTech = found[0], footTech = found[1];
    if(handM){ const h=found.find(n=>n.toLowerCase()===handM[1].toLowerCase()); if(h){ handTech=h; footTech=found.find(n=>n!==h)||footTech; } }
    if(footM){ const f=found.find(n=>footM[1].toLowerCase().startsWith(n.toLowerCase())); if(f && f!==handTech) footTech=f; }
    const warn=['手腳由兩位師傅同時間做（假設同時進行；如係順序做請喺後台改時間）'];
    return [mk(handTech,['h_base_1'],'手部指甲','hand',warn), mk(footTech,['f_base_1'],'腳部指甲','foot',warn)];
  }
  // 多位師傅各自服務（例：戴頭盔女仔如意手阿平睫毛）→ 逐位拆，服務跟名後字眼
  if(found.length>1){
    const svcOf=(name)=>{
      const idx=title.toLowerCase().indexOf(name.toLowerCase());
      const after=idx>=0?title.slice(idx+name.length,idx+name.length+4):'';
      if(/^\s*(眼睫毛|睫毛|補睫毛)/.test(after))return{ids:['lash_1'],label:'眼睫毛'};
      if(/^\s*(眉毛|霧眉|紋眉|眉)/.test(after))return{ids:['brow_1'],label:'眉毛'};
      if(/^\s*腳/.test(after))return{ids:['f_base_1'],label:'腳部指甲'};
      return{ids:['h_base_1'],label:'手部指甲'};
    };
    const parts=found.map((n,i)=>{const sv=svcOf(n);return mk(n,sv.ids,sv.label,'p'+(i+1),
      SIMULTANEOUS_RE.test(title)?['原文注明同時做：兩項同時進行'] : ['同一客人多項服務同時間開始待確認：同時做可以但一般唔會咁安排；如客人要求同時做請注明「同時」，否則順序做（第二項改第一項完結＋10分鐘）']);});
    if(new Set(parts.map(x=>x.serviceLabel)).size>1)return parts;
  }
  if(found.length===1) return [mk(found[0], serviceIds, serviceLabel, '')];
  if(found.length>1){
    return [mk(found[0], serviceIds, serviceLabel, '', ['標題出現多位師傅（'+found.join('、')+'），暫指定 '+found[0]+'，請確認'])];
  }
  return [mk('', serviceIds, serviceLabel, '', [])];
}
// 分店推算：指定師傅跟嗰日排班；待安排預設 G38A。context: {employees,holidays,overrides,settings,existingBookings}
function resolveReminderBookings(items, context){
  context = context || {};
  const settings = mergeSettings(context.settings);
  const employees = migrateEmployees(context.employees || []);
  const existingKeys = new Set((context.existingBookings||[]).map(b=>b.sourceKey).filter(Boolean));
  const out = [];
  (items||[]).forEach(item=>{
    parseReminderItem(item, employees, settings).forEach(b=>{
      const warnings = b.warnings.slice();
      let shop = 'G38A';
      if(b.unassigned){
        warnings.push('無指定師傅：待安排，預設 G38A');
        const cats=serviceCategories(b.serviceIds,settings);
        if(cats.includes('lash'))warnings.push('⚠️ 眼睫毛待安排：系統只可派 AMY、慧嫻、妙妙、阿平；阿靈/巧要指定先可派（任何店都可走去服務店，要睇空檔/移動間隔）');
        if(cats.includes('brows'))warnings.push('⚠️ 紋眉待安排：系統只可派文君、慧嫻；小月（專門紋眉）/阿靈/巧要指定先可派');
        if(cats.includes('nail'))warnings.push('指甲待安排：系統只自動派師傅；學徒只能管理員手動指派');
      }
      else {
        const emp = employees.find(e=>e.name===b.staffName);
        if(!emp&&specialStaffInfo(b.staffName)){
          const info=specialStaffInfo(b.staffName);
          skillAssignmentWarnings({name:b.staffName,role:info.role,skills:info.skills},b.serviceIds,settings,{assignmentMode:'manual'})
            .forEach(w=>warnings.push('⚠️ 技能提示：'+w));
          shop='G38A';
          warnings.push(b.staffName+' 係不排班特殊員工（'+info.specialRole+'）：指定預約照入，唔受排班/放假限制；提醒無寫分店，服務店暫定 G38A，請確認');
        }
        else if(!emp){ warnings.push('師傅「'+b.staffName+'」唔喺員工名單，暫預設 G38A，請確認'); }
        else if(isNoScheduleEmployee(emp)){
          skillAssignmentWarnings(emp,b.serviceIds,settings,{assignmentMode:'manual'}).forEach(w=>warnings.push('⚠️ 技能提示：'+w));
          shop='G38A';
          warnings.push(b.staffName+' 係不排班特殊員工（'+(emp.specialRole||emp.role)+'）：指定預約照入，唔受排班/放假限制；提醒無寫分店，服務店暫定 G38A，請確認');
        }
        else {
          skillAssignmentWarnings(emp,b.serviceIds,settings,{assignmentMode:'manual'}).forEach(w=>warnings.push('⚠️ 技能提示：'+w));
          const pB = parseDate(b.date);
          const leaveStatus = pB ? holidayStatusForDay(effectiveHolidays(employees,context.holidays,pB.year,pB.month)[b.staffName], pB.day) : null;
          if(leaveStatus==='booking_only'){
            // 放假只做預約：指定預約照入，唔出放假警告；分店跟當日已有指定預約，
            // 無就跟師傅首選可去店舖（提醒文字無寫分店，要 flag 確認）
            const sameDay=(context.existingBookings||[]).find(x=>x.date===b.date&&normalizeName(x.staffName)===b.staffName&&x.shop&&isActiveBooking(x));
            shop = sameDay ? sameDay.shop : (eligibleShops(emp)[0] || 'G38A');
            warnings.push('師傅 '+b.staffName+' 嗰日放假只做預約：照入指定預約，分店暫定 '+shop+(sameDay?'（跟當日已有預約）':'（跟首選可去店舖，請確認）')+'，當日照計放假');
            if(emp.role==='學徒') warnings.push('⚠️ 指定嘅係學徒：指甲只能管理員手動指派；紋眉文君可指定/系統派（假設待確認）');
          } else {
          const sched = computeSchedule(b.date, employees, context.holidays||{}, context.overrides||{});
          const a = sched.assignments.find(x=>x.name===b.staffName);
          if(!a) warnings.push('師傅 '+b.staffName+' 嗰日無排班（可能放假/微調移走），暫預設 G38A，請確認');
          else {
            shop = a.shop;
            if(a.onLeave) warnings.push('⚠️ 師傅 '+b.staffName+' 嗰日放假');
            if(a.start && b.start && timeToMinutes(a.start) > timeToMinutes(b.start)) warnings.push('⚠️ 預約 '+b.start+' 早過師傅排班上班時間 '+a.start+'（基地 '+a.shop+'）：自動排班會調整至預約前，微調日子要一鍵修正/確認');
            if(emp.role==='學徒') warnings.push('⚠️ 指定嘅係學徒：指甲只能管理員手動指派；紋眉文君可指定/系統派（假設待確認）');
          }
          }
        }
      }
      const startM = timeToMinutes(b.start||'0:00'), endM = startM + b.duration;
      if(b.start && startM < timeToMinutes(settings.openTime)) warnings.push('早過營業時間 '+settings.openTime);
      if(b.start && endM > timeToMinutes(settings.closeTime)) warnings.push('服務會過營業結束 '+settings.closeTime);
      const duplicate = existingKeys.has(b.sourceKey);
      if(duplicate) warnings.push('已匯入過（重複匯入會自動跳過）');
      out.push(Object.assign({}, b, { shop, end: minsToTime(endM), warnings, duplicate }));
    });
  });
  // V12.4.7 跨店本身正常（同商場走動），唔再警告分店唔同；
  // 只警告同一客人時間重疊同師傅店間移動間隔不足。
  const asBookings=out.map(b=>({date:b.date,start:b.start,end:b.end,duration:b.duration,staffName:b.staffName,
    shop:b.shop,customer:b.customer,phone:b.phone,status:'confirmed',unassigned:b.unassigned,remarks:b.remarks,originalTitle:b.originalTitle,simultaneous:b.simultaneous}));
  const dates=[...new Set(out.map(b=>b.date))];
  dates.forEach(d=>{
    customerOverlapWarnings(asBookings.concat((context.existingBookings||[]).filter(x=>x.date===d)),d)
      .forEach(w=>out.filter(b=>b.date===d).forEach(b=>{if(!b.warnings.includes(w))b.warnings.push(w);}));
    movementGapWarnings(asBookings.concat((context.existingBookings||[]).filter(x=>x.date===d)),d,settings)
      .forEach(w=>out.filter(b=>b.date===d).forEach(b=>{if(!b.warnings.includes(w))b.warnings.push(w);}));
  });
  return out.sort((a,b)=>(a.date+a.start+a.staffName).localeCompare(b.date+b.start+b.staffName));
}
// 寫入：按月 transaction，sourceKey 去重；只寫 v12test_bookings。
function importReminderBookings(database, resolved, settings){
  const byMonth = {};
  (resolved||[]).filter(b=>!b.duplicate).forEach(b=>{
    const p = parseDate(b.date); if(!p) return;
    (byMonth[p.monthKey]=byMonth[p.monthKey]||[]).push(Object.assign({}, b, {monthKey:p.monthKey, dayKey:p.dayKey}));
  });
  const months = Object.keys(byMonth);
  let imported = 0, skipped = (resolved||[]).filter(b=>b.duplicate).length;
  const run = i => {
    if(i>=months.length) return Promise.resolve({ok:true, imported, skipped});
    const mk2 = months[i];
    const ref = database.ref(DB_PREFIX+'bookings/'+mk2);
    return ref.transaction(current=>{
      const flat = flattenBookings(current||{}, mk2);
      const keys = new Set(flat.map(x=>x.sourceKey).filter(Boolean));
      const next = current && typeof current==='object' ? JSON.parse(JSON.stringify(current)) : {};
      byMonth[mk2].forEach(b=>{
        if(keys.has(b.sourceKey)){ skipped++; return; }
        const id = 'rem_' + b.sourceKey.replace(/[^A-Za-z0-9_-]/g,'_').slice(0,80);
        next[b.staffName] = next[b.staffName]||{};
        next[b.staffName][b.dayKey] = next[b.staffName][b.dayKey]||{};
        if(next[b.staffName][b.dayKey][id]){ skipped++; return; }
        next[b.staffName][b.dayKey][id] = bookingRecord(Object.assign({}, b, {
          item:b.serviceLabel, serviceType:(b.serviceIds[0]||'').startsWith('lash')?'lash':(b.serviceIds[0]||'').startsWith('brow')?'brows':'nail',
          source:'reminders-import', status:'confirmed',assignmentMode:'manual',skillOverrideConfirmed:true}), settings);
        imported++;
      });
      return next;
    }).then(()=>run(i+1));
  };
  return run(0);
}

// V12.4.4 放假變更預約衝突：changes=[{name,date:'YYYY-MM-DD'}]（新增放假日）
// 只計指定師傅、已確認/未過期預留；取消/完成/待安排唔警告。電話只出頭5位。
function leaveBookingConflicts(bookings,changes,nowMs){
  const want=new Set((changes||[]).map(c=>normalizeName(c&&c.name)+'|'+String(c&&c.date||'')));
  if(!want.size)return[];
  const flat=Array.isArray(bookings)?bookings:flattenBookings(bookings||{},null,nowMs);
  return flat.filter(b=>{
    const name=normalizeName(b.staffName);
    if(!name||name===UNASSIGNED_STAFF||b.unassigned)return false;
    if(!isActiveBooking(b,nowMs))return false;
    return want.has(name+'|'+b.date);
  }).map(b=>({name:normalizeName(b.staffName),date:b.date,start:b.start||'',
    customer:scrubLongDigits(b.customer||b.customerName||''),phone:normalizePhone(b.phone),
    service:scrubLongDigits(b.item||b.serviceLabel||(Array.isArray(b.serviceIds)?b.serviceIds.join('+'):'')||''),
    shop:b.shop||'',status:b.statusNormalized||normalizeStatus(b.status,b.holdExpiresAt,nowMs)}))
    .sort((a,b)=>(a.date+a.start+a.name).localeCompare(b.date+b.start+b.name));
}
function formatLeaveBookingConflicts(conflicts,limit){
  const list=conflicts||[]; const cap=limit||10;
  const lines=list.slice(0,cap).map(c=>'• '+c.date+' '+c.start+' '+c.name+'：'+(c.customer||'客人')+
    (c.phone?'（電話頭5位 '+c.phone+'）':'')+(c.service?'・'+c.service:'')+(c.shop?'・'+c.shop:'')+
    (c.status==='held'?'（預留中）':''));
  if(list.length>cap)lines.push('• …仲有 '+(list.length-cap)+' 筆（合共 '+list.length+' 筆）');
  return lines.join('\n');
}

global.CPShared={DB_PREFIX,ALL_SHOPS,SHOP_TECH_TARGETS,SHOP_APPRENTICE_TARGETS,DEFAULT_BOOKING_SETTINGS,DEFAULT_SERVICES,SPECIAL_STAFF,specialStaffInfo,isNoScheduleEmployee,specialBookingWindows,
 migrateShopName,migratePShops,eligibleShops,normalizeName,normalizeRole,normalizeHolidays,normalizeLeaveDeclarations,leaveDeclarationStatus,effectiveHolidays,undeclaredLeaveEmployees,normalizeDayList,holidayEntryDay,isBookingOnlyEntry,holidayStatusForDay,isLeaveDay,isBookingOnlyDay,holidayDays,setHolidayDayStatus,cycleHolidayDayStatus,bookingOnlyWindows,normalizeTimesString,migrateEmployees,
 migrateDayOverride,escapeHtml,computeTechTargets,parseEmployeeTimes,timeToMinutes,minsToTime,extractTime,parseDate,formatDate,addDays,
 mergeSettings,servicesWithSettings,serviceDuration,employeeCanDo,SKILL_CATEGORIES,SKILL_LABELS,SKILL_SYNONYMS,DEFAULT_LASH_STAFF,DEFAULT_BROWS_STAFF,normalizeSkillToken,normalizeSkillsInputShared,defaultSkillsForEmployee,employeeSkills,formatSkills,serviceCategories,missingSkillCategories,skillAssignmentWarnings,recommendBookingAssignees,computeSchedule,flattenBookings,normalizeStatus,isActiveBooking,
 validateCandidate,findAvailableSlots,summarizeBookingsByShop,bookingRecord,createBookingAtomic,updateBookingStatus,
 hkTodayStr,hkNowParts,hkDateTimeMs,normalizePhone,displayPhone,normalizeFullPhone,hasFullPhone,scrubLongDigits,isValidHKPhone,normalizeWhatsAppNumber,validateServiceSelection,isExcludedBooking,
 confirmBookingAtomic,cancelBookingAtomic,transitionBookingAtomic,UNASSIGNED_STAFF,parseReminderItem,resolveReminderBookings,importReminderBookings,
 SESSION_KEY,SESSION_TTL_MS,ADMIN_FLAG_KEY,saveLoginSession,loadLoginSession,clearLoginSession,isSecretKey,stripSecretsDeep,buildProductionImport,
 leaveBookingConflicts,formatLeaveBookingConflicts,movementGapWarnings,customerOverlapWarnings,isSimultaneousBooking,FORMER_STAFF_NOTES,normalizeFormerStaffText,mergeProfileRecords,scrubProfileRecord,cleanProfilesNode,cleanBookingsNode,buildCrmImport,importCrmProfiles,planPhoneCleanup,runPhoneCleanup,bookingConstraintsForDay,bookingConflictWarnings};
if(typeof module!=='undefined'&&module.exports)module.exports=global.CPShared;
})(typeof window!=='undefined'?window:globalThis);
