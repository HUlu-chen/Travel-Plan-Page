CREATE TABLE IF NOT EXISTS ledger_bills (
 id TEXT NOT NULL, trip_id TEXT NOT NULL, payer TEXT NOT NULL, amount INTEGER NOT NULL,
 currency TEXT NOT NULL, category TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
 participants TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 payload TEXT NOT NULL, PRIMARY KEY (trip_id,id)
);
CREATE TABLE IF NOT EXISTS ledger_travelers (
 id TEXT NOT NULL, trip_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 payload TEXT NOT NULL, PRIMARY KEY (trip_id,id)
);
CREATE TABLE IF NOT EXISTS trip_todos (
 id TEXT NOT NULL, trip_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 payload TEXT NOT NULL, PRIMARY KEY (trip_id,id)
);
CREATE TABLE IF NOT EXISTS trip_tickets (
 id TEXT NOT NULL, trip_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 payload TEXT NOT NULL, PRIMARY KEY (trip_id,id)
);
CREATE INDEX IF NOT EXISTS idx_ledger_bills_trip ON ledger_bills(trip_id,created_at);
INSERT OR IGNORE INTO ledger_travelers (id,trip_id,created_at,updated_at,payload) VALUES
 ('person-chenchen','xuyuanpoxian-dayang-20270116','2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z','{"id":"person-chenchen","name":"沉沉","initial":"沉","color":"#D96C42"}'),
 ('person-lilin','xuyuanpoxian-dayang-20270116','2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z','{"id":"person-lilin","name":"李琳","initial":"李","color":"#217D91"}'),
 ('person-xiaoliu','xuyuanpoxian-dayang-20270116','2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z','{"id":"person-xiaoliu","name":"小刘","initial":"刘","color":"#5C8E62"}'),
 ('person-luluzi','xuyuanpoxian-dayang-20270116','2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z','{"id":"person-luluzi","name":"璐璐子","initial":"璐","color":"#8B6AA8"}');
