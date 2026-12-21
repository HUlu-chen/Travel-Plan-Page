const TRIP = "xuyuanpoxian-dayang-20270116";
const PEOPLE = [
  {id: "person-chenchen", name: "沉沉", initial: "沉", color: "#BB657A"},
  {id: "person-lilin", name: "李琳", initial: "李", color: "#53836C"},
  {id: "person-xiaoliu", name: "小刘", initial: "小", color: "#5C769D"},
  {id: "person-luluzi", name: "璐璐子", initial: "璐", color: "#9168A4"}
];
const DAYS = ["1月16日","1月17日","1月18日","1月19日"];
const CATEGORIES = ["交通","门票","餐饮","购物","住宿","其他"];
const HEADERS = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json = (object,status=200) => new Response(JSON.stringify(object),{status,headers:HEADERS});
const fail = (error,status=400) => json({error},status);
const validPeople = ids => Array.isArray(ids) && ids.length > 0 && ids.length <= PEOPLE.length &&
  new Set(ids).size === ids.length && ids.every(id => PEOPLE.some(p => p.id === id));

function makeBill(value,id,updatedAt) {
  const {originalAmountCents: amount, currency, rate, category, day, payerIds, participantIds} = value || {};
  const note = typeof value?.note === "string" ? value.note.trim() : "";
  if (!note || [...note].length > 80 || /[\u0000-\u001f\u007f]/u.test(note)) return "请填写 1 至 80 个字的消费内容。";
  if (!validPeople(payerIds) || !validPeople(participantIds)) return "请从四位同行人中选择付款人和分摊人。";
  if (!DAYS.includes(day) || !CATEGORIES.includes(category)) return "请检查消费日期和分类。";
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 99999999) return "请输入 0.01 至 999999.99 之间的金额。";
  if (!["SGD","CNY"].includes(currency)) return "请选择新币或人民币。";
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1000 || (currency === "CNY" && rate !== 1)) return "请检查汇率。";
  const units = Math.round(rate * 10000);
  if (units / 10000 !== rate || !Number.isSafeInteger(amount * units + 5000)) return "汇率最多保留四位小数，请检查数值。";
  const baseAmountCents = Math.floor((amount * units + 5000) / 10000);
  if (baseAmountCents < 1) return "折合人民币不足一分钱，请检查金额和汇率。";
  return {
    id, note, day, orderedAt: "2027-01-" + (16 + DAYS.indexOf(day)) + "T12:00",
    originalAmountCents: amount, baseAmountCents, currency, rate, category,
    payerId: payerIds[0], payerIds, participantIds, createdAt: updatedAt, updatedAt
  };
}

// A conditional write and the returned snapshot share one D1 transaction.
// Stale edits cannot overwrite newer entries or resurrect deleted ones.
function statement(db,change) {
  const {collection,id,op,expectedUpdatedAt: prev,value} = change || {};
  if (collection !== "bills" || !["upsert","delete"].includes(op) ||
      typeof id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id))
    return "账单编号或操作无效。";
  if (prev !== null && (typeof prev !== "string" || prev.length !== 24 || !Number.isFinite(Date.parse(prev)) ||
      new Date(prev).toISOString() !== prev)) return "账单版本无效，请刷新后重试。";
  if (op === "delete") {
    if (!prev) return "请先刷新需要删除的账单。";
    return db.prepare("DELETE FROM ledger_bills WHERE trip_id=? AND id=? AND updated_at=?").bind(TRIP,id,prev);
  }
  const now = new Date(Math.max(Date.now(),prev ? Date.parse(prev)+1 : 0)).toISOString();
  const bill = makeBill(value,id,now);
  if (typeof bill === "string") return bill;
  const fields = [bill.payerId,bill.baseAmountCents,bill.currency,bill.category,bill.note,JSON.stringify(bill.participantIds)];
  const payload = JSON.stringify(bill);
  if (prev === null)
    return db.prepare(`INSERT INTO ledger_bills
      (trip_id,id,payer,amount,currency,category,note,participants,created_at,updated_at,payload)
      VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(trip_id,id) DO NOTHING`)
      .bind(TRIP,id,...fields,now,now,payload);
  return db.prepare(`UPDATE ledger_bills SET payer=?, amount=?, currency=?, category=?, note=?,
      participants=?, updated_at=?, payload=json_set(?, '$.createdAt', created_at)
      WHERE trip_id=? AND id=? AND updated_at=?`).bind(...fields,now,payload,TRIP,id,prev);
}

export async function ledgerAPI(request, env) {
  const path = new URL(request.url).pathname;
  if (path !== "/api/trip/" + TRIP && path !== "/api/trip/" + TRIP + "/") return fail("没有这个账本。",404);
  if (!["GET","POST"].includes(request.method)) return fail("该操作不可用。",405);
  const db = env?.DB;
  if (!db) return fail("共享账本暂时无法连接，请稍后重试。",503);
  try {
    const read = db.prepare("SELECT payload FROM ledger_bills WHERE trip_id=? ORDER BY created_at DESC, id DESC").bind(TRIP);
    let snapshot;
    if (request.method === "POST") {
      if (request.headers.get("Sec-Fetch-Site") === "cross-site") return fail("请在旅程网页中记账。",403);
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") || "")) return fail("请提交 JSON 数据。",415);
      if (Number(request.headers.get("Content-Length")) > 8192) return fail("单笔账单内容过长。",413);
      let bytes = 0, raw = "";
      const decoder = new TextDecoder();
      const reader = request.body?.getReader();
      while (reader) {
        const {done, value} = await reader.read();
        if (done) break;
        if ((bytes += value.byteLength) > 8192) {
          await reader.cancel();
          return fail("单笔账单内容过长。",413);
        }
        raw += decoder.decode(value,{stream:true});
      }
      let data;
      try { data = JSON.parse(raw + decoder.decode()); }
      catch { return fail("无法读取账单，请检查后重试。"); }
      if (!Array.isArray(data?.changes) || data.changes.length !== 1) return fail("每次请提交一笔账单。");
      const write = statement(db,data.changes[0]);
      if (typeof write === "string") return fail(write);
      const [result,current] = await db.batch([write,read]);
      if (result.meta.changes !== 1) return fail("这笔账单已发生变化，请刷新后确认。",409);
      snapshot = current;
    } else {
      snapshot = await read.all();
    }
    const bills = snapshot.results.map(row => JSON.parse(row.payload));
    return json({version:1, travelers:PEOPLE, bills, updatedAt:new Date().toISOString()});
  } catch {
    return fail("暂时无法同步，请刷新账本核对后再试。",503);
  }
}

export function onRequest({request, env}) {return ledgerAPI(request, env);}
