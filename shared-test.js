/**
 * 水晶閣 V12.3-三店測試版共用核心（shared-test.js）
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
if (r === '學徒' || /^apprentice$/i.test(r)) return '學徒';
if (/^part[-\s]?time$/i.test(r) || r === '兼職') return 'Part-time';
return 'Full-time';
}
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
function calculateAutoSchedule(year, month, dayNumber, employees, holidaysInput) {
    const warnings = [];
    const isSun = new Date(year, month - 1, dayNumber).getDay() === 0;
    const holidays = normalizeHolidays(holidaysInput);

    const seenNames = {};
    const activeStaff = (employees || []).filter(e => {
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
function escapeHtml(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function migrateEmployees(list) {
  const arr = Array.isArray(list) ? list : Object.values(list || {});
  const seen = {}; const out = [];
  arr.filter(Boolean).forEach(e => {
    const name = normalizeName(e.name); if (!name || seen[name]) return; seen[name] = true;
    // 刻意唔帶 password 入共用層，避免顧客頁/看板誤顯示；後台儲存時由原始資料保留。
    out.push({ id:String(e.id==null?'':e.id).trim(), name, role:normalizeRole(e.role),
      p_shops:migratePShops(e.p_shops), times:normalizeTimesString(e.times),
      skills:String(e.skills||'').trim() });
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
function mergeSettings(input) {
  const s = Object.assign({}, DEFAULT_BOOKING_SETTINGS, input||{});
  s.seats = Object.assign({}, DEFAULT_BOOKING_SETTINGS.seats, (input&&input.seats)||{});
  ALL_SHOPS.forEach(sh=>{ const n=parseInt(s.seats[sh],10); s.seats[sh]=isFinite(n)&&n>0?n:DEFAULT_BOOKING_SETTINGS.seats[sh]; });
  ['bufferMinutes','slotIntervalMinutes','leadMinutes','advanceDays','holdMinutes'].forEach(k=>{const n=Number(s[k]); s[k]=isFinite(n)&&n>=0?n:DEFAULT_BOOKING_SETTINGS[k];});
  const wh=Number(s.workHours); s.workHours=isFinite(wh)&&wh>0?wh:9;
  if(!extractTime(s.openTime)) s.openTime=DEFAULT_BOOKING_SETTINGS.openTime;
  if(!extractTime(s.closeTime)) s.closeTime=DEFAULT_BOOKING_SETTINGS.closeTime;
  s.whatsappNumber=String(s.whatsappNumber||'').replace(/[^\d]/g,'');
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
  const skills=String(emp&&emp.skills||'').split(/[,，、\s]+/).map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(!skills.length) return true; // 未設定技能 = 暫時假設全部師傅都做到，待 Chan 確認
  const map={}; servicesWithSettings(settings).forEach(x=>map[x.id]=x);
  return (serviceIds||[]).every(id=>!map[id]||skills.includes(map[id].category)||skills.includes(id.toLowerCase()));
}
// 單一真相：排班資料 -> 當日每位員工喺邊間店、幾點返工。手動微調存在時完全跟微調。
function computeSchedule(dateStr, employeesInput, holidaysInput, overridesInput) {
  const p=parseDate(dateStr); if(!p) return {date:dateStr,assignments:[],report:{F79A:[],G2:[],G38A:[]},warnings:['日期格式唔啱']};
  const employees=migrateEmployees(employeesInput); const byName={}; employees.forEach(e=>byName[e.name]=e);
  const holidays=normalizeHolidays(holidaysInput);
  const overrideDay=overridesInput&&overridesInput[p.dayKey];
  let report,warnings=[],source='auto';
  if(overrideDay){ report=migrateDayOverride(overrideDay); source='override'; }
  else { const r=calculateAutoSchedule(p.year,p.month,p.day,employees,holidays); report=r.report; warnings=r.warnings||[]; }
  const assignments=[];
  ALL_SHOPS.forEach(shop=>{(report[shop]||[]).forEach(slot=>{
    const name=normalizeName(slot&&slot.name); if(!name)return;
    const emp=byName[name]; const start=extractTime(slot.time);
    assignments.push({name,id:emp?emp.id:'',role:emp?emp.role:'',shop,start,
      category:start?shiftCategoryOf(start):'',onLeave:!!((holidays[name]||[]).includes(p.day)),
      exists:!!emp,source});
  });});
  return {date:dateStr,monthKey:p.monthKey,dayKey:p.dayKey,source,report,assignments,warnings};
}
function normalizeStatus(status,holdExpiresAt,nowMs){
  const raw=String(status||'').trim(); const low=raw.toLowerCase();
  if(/cancel|取消|rejected|拒絕|no[-_ ]?show|爽約/.test(low)) return 'cancelled';
  if(/complete|完成|done/.test(low)) return 'completed';
  if(/held|hold|預留/.test(low)) return (holdExpiresAt&&holdExpiresAt<=nowMs)?'expired':'held';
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
    const start=extractTime(b.start||b.time); const duration=parseInt(b.duration,10)||Math.max(0,timeToMinutes(extractTime(b.end)||start)-timeToMinutes(start||'0:00'));
    const end=extractTime(b.end)||(start?minsToTime(timeToMinutes(start)+duration):'');
    out.push(Object.assign({},b,{id:String(id||b.id||''),monthKey:monthKey||String(date).slice(0,7),
      dayKey:dayKey||('day_'+parseInt(String(date).slice(8,10),10)),date,
      staffName:normalizeName(b.staffName||staffName),shop:SHOP_NAME_MIGRATION[String(b.shop||'').trim().toUpperCase()]||'',
      customer:String(b.customer||b.customerName||''),phone:String(b.phone||'').replace(/[^\d]/g,''),
      start,end,duration,bufferMinutes:parseInt(b.bufferMinutes,10)||0,
      statusNormalized:normalizeStatus(b.status,b.holdExpiresAt,nowMs)}));
  };
  if(Array.isArray(raw)){raw.forEach((b,i)=>push(b,monthKeyHint,b&&b.staffName,null,b&&b.id||i));return out;}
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
function validateCandidate(context,candidate,excludeId){
  const settings=mergeSettings(context&&context.settings); const reasons=[];
  const p=parseDate(candidate&&candidate.date); if(!p)return{ok:false,reasons:['日期唔啱'],settings};
  const shop=SHOP_NAME_MIGRATION[String(candidate.shop||'').trim().toUpperCase()]||'';
  if(!shop)reasons.push('未揀分店');
  const start=extractTime(candidate.start); const duration=parseInt(candidate.duration,10)||serviceDuration(candidate.serviceIds,settings);
  if(!start)reasons.push('未揀時間'); if(!duration)reasons.push('未揀服務');
  const schedule=context.schedule||computeSchedule(candidate.date,context.employees,context.holidays,context.overrides);
  const assignment=schedule.assignments.find(a=>a.name===normalizeName(candidate.staffName));
  const emp=migrateEmployees(context.employees).find(e=>e.name===normalizeName(candidate.staffName));
  if(!emp)reasons.push('師傅唔存在');
  else if(emp.role==='學徒')reasons.push('學徒唔可以獨立接預約');
  if(!assignment)reasons.push('呢位師傅嗰日無排班（可能放假或手動微調已移走）');
  else{
    if(assignment.shop!==shop)reasons.push('呢位師傅嗰日喺 '+assignment.shop+'，唔係 '+shop);
    if(assignment.onLeave)reasons.push('呢位師傅嗰日放假');
    if(!assignment.start)reasons.push('排班未有上班時間');
  }
  if(emp&&candidate.serviceIds&&candidate.serviceIds.length&&!employeeCanDo(emp,candidate.serviceIds,settings))reasons.push('呢位師傅未設定可以做呢項服務');
  const startM=timeToMinutes(start||'0:00'), endM=startM+duration, buffer=settings.bufferMinutes;
  const openM=timeToMinutes(settings.openTime), closeM=timeToMinutes(settings.closeTime);
  if(start&&startM<openM)reasons.push('早過營業時間 '+settings.openTime);
  if(start&&endM>closeM)reasons.push('服務會過營業結束時間 '+settings.closeTime);
  if(assignment&&assignment.start){
    const workStart=timeToMinutes(assignment.start), workEnd=workStart+settings.workHours*60;
    if(startM<workStart)reasons.push('師傅 '+assignment.start+' 先返工');
    if(endM>workEnd)reasons.push('服務會過師傅收工時間 '+minsToTime(workEnd)+'（返工 + '+settings.workHours+' 小時假設）');
  }
  const now=context.now?new Date(context.now):new Date();
  const candidateDateTime=new Date(p.year,p.month-1,p.day,Math.floor(startM/60),startM%60);
  if(!candidate.allowPast){
    if(candidateDateTime.getTime()<now.getTime()+settings.leadMinutes*60000)reasons.push('要最少提前 '+settings.leadMinutes+' 分鐘預約');
    const maxDate=new Date(now.getFullYear(),now.getMonth(),now.getDate()+settings.advanceDays,23,59,59);
    if(candidateDateTime>maxDate)reasons.push('只可以預約未來 '+settings.advanceDays+' 日內');
  }
  const bookings=(context.bookings||[]).filter(b=>b.date===candidate.date&&String(b.id)!==String(excludeId||'')&&isActiveBooking(b,now.getTime()));
  const staffClash=bookings.some(b=>b.staffName===normalizeName(candidate.staffName)&&overlaps(startM,endM+buffer,timeToMinutes(b.start),timeToMinutes(b.end)+(b.bufferMinutes||settings.bufferMinutes)));
  if(staffClash)reasons.push('呢位師傅呢段時間已有預約（連緩衝）');
  const seatCount=bookings.filter(b=>(!b.shop||b.shop===shop)&&overlaps(startM,endM+buffer,timeToMinutes(b.start),timeToMinutes(b.end)+(b.bufferMinutes||settings.bufferMinutes))).length;
  if(shop&&seatCount>=settings.seats[shop])reasons.push(shop+' 座位已滿（'+settings.seats[shop]+' 位）');
  const phone=String(candidate.phone||'').replace(/[^\d]/g,'');
  if(phone&&bookings.some(b=>b.phone===phone&&overlaps(startM,endM,timeToMinutes(b.start),timeToMinutes(b.end))))
    reasons.push('呢個電話號碼同一時間已有預約，避免重複落單');
  return{ok:reasons.length===0,reasons,settings,schedule,assignment,shop,start,end:minsToTime(endM),duration,seatCount};
}
function findAvailableSlots(context,options){
  options=options||{}; const settings=mergeSettings(context.settings);
  const schedule=context.schedule||computeSchedule(options.date,context.employees,context.holidays,context.overrides);
  const duration=parseInt(options.duration,10)||serviceDuration(options.serviceIds,settings);
  if(!duration)return{slots:[],schedule,duration,settings};
  const employees=migrateEmployees(context.employees); const byName={};employees.forEach(e=>byName[e.name]=e);
  const load={};(context.bookings||[]).filter(b=>b.date===options.date&&isActiveBooking(b,Date.now())).forEach(b=>load[b.staffName]=(load[b.staffName]||0)+1);
  const byTime={};
  schedule.assignments.filter(a=>a.exists&&a.role!=='學徒'&&!a.onLeave&&a.start&&a.shop===options.shop&&(!options.staffName||options.staffName==='auto'||a.name===options.staffName))
   .forEach(a=>{
    const emp=byName[a.name]; if(!employeeCanDo(emp,options.serviceIds,settings))return;
    const earliest=Math.max(timeToMinutes(settings.openTime),timeToMinutes(a.start));
    const latestEnd=Math.min(timeToMinutes(settings.closeTime),timeToMinutes(a.start)+settings.workHours*60);
    let t=Math.ceil(earliest/settings.slotIntervalMinutes)*settings.slotIntervalMinutes;
    for(;t+duration<=latestEnd;t+=settings.slotIntervalMinutes){
      const cand={shop:options.shop,staffName:a.name,date:options.date,start:minsToTime(t),duration,serviceIds:options.serviceIds,phone:options.phone,allowPast:options.allowPast};
      const v=validateCandidate(Object.assign({},context,{schedule}),cand,options.excludeId);
      if(v.ok){(byTime[cand.start]=byTime[cand.start]||[]).push({staffName:a.name,shop:a.shop,start:cand.start,end:v.end,load:load[a.name]||0});}
    }
   });
  const slots=Object.keys(byTime).sort().map(time=>{
    const opts=byTime[time].sort((x,y)=>(x.load-y.load)||x.staffName.localeCompare(y.staffName));
    return{time,end:opts[0].end,staffName:opts[0].staffName,staffOptions:opts.map(o=>o.staffName),availableStaff:opts.length};
  });
  return{slots,schedule,duration,settings};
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
  return{customer:String(candidate.customer||''),phone:String(candidate.phone||'').replace(/[^\d]/g,''),
    phoneLast4:String(candidate.phone||'').replace(/[^\d]/g,'').slice(-4),shop:candidate.shop,staffName:normalizeName(candidate.staffName),
    staffId:String(candidate.staffId||''),date:candidate.date,start,end:minsToTime(timeToMinutes(start)+duration),duration,
    bufferMinutes:s.bufferMinutes,serviceIds:candidate.serviceIds||[],item:String(candidate.item||''),serviceType:String(candidate.serviceType||''),
    remarks:String(candidate.remarks||''),source:String(candidate.source||'web-test'),status:String(candidate.status||'confirmed'),
    holdExpiresAt:candidate.holdExpiresAt||null,createdAt:candidate.createdAt||Date.now(),updatedAt:Date.now()};
}
// Firebase transaction：喺同一個月份節點內再驗證先寫入，兩個客人同時搶同一位只會一個成功。
// 限制：排班/設定係交易外讀入，交易只保證預約之間唔撞；無 Auth 時亦唔係保安邊界。
function createBookingAtomic(database,context,candidate){
  const p=parseDate(candidate.date); if(!p)return Promise.resolve({ok:false,reasons:['日期唔啱']});
  const monthRef=database.ref(DB_PREFIX+'bookings/'+p.monthKey);
  const id=monthRef.push().key; let failure=null;
  return monthRef.transaction(current=>{
    const flat=flattenBookings(current||{},p.monthKey);
    const v=validateCandidate(Object.assign({},context,{bookings:flat}),candidate);
    if(!v.ok){failure=v.reasons;return;}
    const next=current&&typeof current==='object'?JSON.parse(JSON.stringify(current)):{};
    next[candidate.staffName]=next[candidate.staffName]||{};
    next[candidate.staffName][p.dayKey]=next[candidate.staffName][p.dayKey]||{};
    next[candidate.staffName][p.dayKey][id]=bookingRecord(candidate,context.settings);
    return next;
  }).then(result=>result.committed?{ok:true,id,monthKey:p.monthKey,dayKey:p.dayKey}:{ok:false,reasons:failure||['時段啱啱俾人訂咗，請重新揀']});
}
function updateBookingStatus(database,booking,status,extra){
  const path=DB_PREFIX+'bookings/'+booking.monthKey+'/'+booking.staffName+'/'+booking.dayKey+'/'+booking.id;
  return database.ref(path).update(Object.assign({status,updatedAt:Date.now()},extra||{}));
}
global.CPShared={DB_PREFIX,ALL_SHOPS,SHOP_TECH_TARGETS,SHOP_APPRENTICE_TARGETS,DEFAULT_BOOKING_SETTINGS,DEFAULT_SERVICES,
 migrateShopName,migratePShops,eligibleShops,normalizeName,normalizeRole,normalizeHolidays,normalizeTimesString,migrateEmployees,
 migrateDayOverride,escapeHtml,computeTechTargets,parseEmployeeTimes,timeToMinutes,minsToTime,extractTime,parseDate,formatDate,addDays,
 mergeSettings,servicesWithSettings,serviceDuration,employeeCanDo,computeSchedule,flattenBookings,normalizeStatus,isActiveBooking,
 validateCandidate,findAvailableSlots,summarizeBookingsByShop,bookingRecord,createBookingAtomic,updateBookingStatus};
if(typeof module!=='undefined'&&module.exports)module.exports=global.CPShared;
})(typeof window!=='undefined'?window:globalThis);
