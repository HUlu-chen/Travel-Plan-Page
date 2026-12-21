const TABLES = Object.freeze({ bills: "ledger_bills", travelers: "ledger_travelers" });
const json = (value, status=200) => new Response(JSON.stringify(value), {status, headers: {"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const validCollection = value => Object.prototype.hasOwnProperty.call(TABLES,value);
const clean = value => String(value ?? "").trim().slice(0,160);

async function snapshot(db, tripId, collections) {
  const result={version:1,settings:null,bills:[],travelers:[],todos:[],tickets:[],updatedAt:new Date().toISOString()};
  for (const name of collections) {
    const table=TABLES[name];
    const rows=await db.prepare(`SELECT payload FROM ${table} WHERE trip_id = ? ORDER BY created_at, id`).bind(tripId).all();
    result[name]=(rows.results||[]).map(row=>JSON.parse(row.payload));
  }
  return result;
}
export async function onRequest({request,env,params}) {
  const tripId=clean(params.tripId);
  if(!tripId) return json({error:"trip_id_required"},400);
  if(!env.DB) return json({error:"D1 binding DB is missing"},500);
  const url=new URL(request.url);
  const collections=[...new Set((url.searchParams.get("collections")||"bills,travelers").split(",").filter(validCollection))];
  if(!collections.length) return json({error:"no_supported_collections"},400);
  try {
    if(request.method==="GET") return json(await snapshot(env.DB,tripId,collections));
    if(request.method!=="POST") return json({error:"method_not_allowed"},405);
    const body=await request.json();
    if(!Array.isArray(body.changes)) return json({error:"changes_must_be_array"},400);
    const statements=[];
    for(const change of body.changes) {
      const collection=change.collection, table=TABLES[collection], id=clean(change.id);
      if(!table || !collections.includes(collection) || !id || !["upsert","delete"].includes(change.op)) return json({error:"invalid_change"},400);
      if(change.op==="delete") {
        statements.push(env.DB.prepare(`DELETE FROM ${table} WHERE trip_id=? AND id=?`).bind(tripId,id));
        continue;
      }
      const value=change.value||{}, payload=JSON.stringify({...value,id}), now=new Date().toISOString();
      if(collection==="bills") {
        statements.push(env.DB.prepare(`INSERT INTO ledger_bills (id,trip_id,payer,amount,currency,category,note,participants,created_at,updated_at,payload)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(trip_id,id) DO UPDATE SET payer=excluded.payer,amount=excluded.amount,currency=excluded.currency,category=excluded.category,note=excluded.note,participants=excluded.participants,updated_at=excluded.updated_at,payload=excluded.payload`)
          .bind(id,tripId,value.payerId||"",Number(value.baseAmountCents||0),value.currency||"CNY",value.category||"其他",String(value.note||"").slice(0,160),JSON.stringify(value.participantIds||[]),value.createdAt||now,value.updatedAt||now,payload));
      } else {
        statements.push(env.DB.prepare(`INSERT INTO ledger_travelers (id,trip_id,created_at,updated_at,payload)
          VALUES (?,?,?,?,?) ON CONFLICT(trip_id,id) DO UPDATE SET updated_at=excluded.updated_at,payload=excluded.payload`)
          .bind(id,tripId,value.createdAt||now,value.updatedAt||now,payload));
      }
    }
    if(statements.length) await env.DB.batch(statements);
    return json(await snapshot(env.DB,tripId,collections));
  } catch(error) {
    return json({error:"database_operation_failed",detail:error.message},500);
  }
}