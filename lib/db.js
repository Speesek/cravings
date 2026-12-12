// Storage: Supabase (production) or a local SQLite file (development and tests).
const env = process.env;

function now() { return new Date().toISOString(); }

/* ---------------- Supabase (PostgREST over fetch, no SDK) ---------------- */
let noFast = false; // set if the "fast" column isn't in the database yet (schema.sql not re-run)
function supabase() {
  const base = String(env.SUPABASE_URL).trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "") + "/rest/v1";
  const K = String(env.SUPABASE_SERVICE_KEY).trim();
  // Works with both key styles: legacy service_role JWTs ("eyJ...") and newer secret keys ("sb_secret_...")
  const H = { apikey: K, "Content-Type": "application/json", ...(K.startsWith("eyJ") ? { Authorization: "Bearer " + K } : {}) };
  const q = v => '"' + String(v).replace(/"/g, '\\"') + '"';
  const inList = arr => "in.(" + arr.map(q).join(",") + ")";
  async function call(method, path, body, prefer) {
    const r = await fetch(base + path, { method, headers: { ...H, ...(prefer ? { Prefer: prefer } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error("db " + method + " " + path.split("?")[0] + " " + r.status + " " + (await r.text()).slice(0, 200));
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }
  async function chunked(ids, fn) { const out = []; for (let i = 0; i < ids.length; i += 150) out.push(...await fn(ids.slice(i, i + 150))); return out; }
  return {
    kind: "supabase",
    async getCells(ids) { if (!ids.length) return []; return chunked(ids, c => call("GET", "/cells?select=*&id=" + encodeURIComponent(inList(c)))); },
    async markCell(id, count) { await call("POST", "/cells?on_conflict=id", [{ id, scanned_at: now(), place_count: count }], "resolution=merge-duplicates"); },
    async ensureCell(id) { await call("POST", "/cells?on_conflict=id", [{ id }], "resolution=ignore-duplicates"); },
    async addPlaces(rows) { if (rows.length) await call("POST", "/places?on_conflict=place_id", rows, "resolution=ignore-duplicates"); },
    async placesIn(cells) { if (!cells.length) return []; return chunked(cells, c => call("GET", "/places?select=*&cell=" + encodeURIComponent(inList(c)))); },
    async placesToBuild(cells, limit) {
      const f = cells ? "&cell=" + encodeURIComponent(inList(cells.slice(0, 150))) : "";
      return call("GET", "/places?select=*&status=eq.new&order=created_at.asc&limit=" + limit + f);
    },
    async updatePlace(pid, fields) {
      const go = f => call("PATCH", "/places?place_id=eq." + encodeURIComponent(pid), f);
      if (noFast && "fast" in fields) { const { fast, ...rest } = fields; return go(rest); }
      try { await go(fields); }
      catch (e) { if ("fast" in fields && /fast/.test(e.message) && /PGRST204|column/i.test(e.message)) { noFast = true; const { fast, ...rest } = fields; await go(rest); } else throw e; }
    },
    async getChain(slug) { const r = await call("GET", "/chains?select=*&slug=eq." + encodeURIComponent(slug)); return r[0] || null; },
    async upsertChain(row) { await call("POST", "/chains?on_conflict=slug", [row], "resolution=merge-duplicates"); },
    async replaceDishes(owner, list) {
      const key = owner.place_id ? "place_id" : "chain", val = owner.place_id || owner.chain;
      await call("DELETE", "/dishes?" + key + "=eq." + encodeURIComponent(val) + "&source=neq.player");
      if (list.length) await call("POST", "/dishes", list.map(d => ({ ...d, [key]: val })));
    },
    async addDish(row) { await call("POST", "/dishes", [row]); },
    async dishesFor(pids, chains) {
      const a = pids.length ? await chunked(pids, c => call("GET", "/dishes?select=place_id,chain,name,descr,tags,family,source&place_id=" + encodeURIComponent(inList(c)))) : [];
      const b = chains.length ? await chunked(chains, c => call("GET", "/dishes?select=place_id,chain,name,descr,tags,family,source&chain=" + encodeURIComponent(inList(c)))) : [];
      return a.concat(b);
    },
    async getDoc(path) { const r = await call("GET", "/docs?select=data&path=eq." + encodeURIComponent(path)); return r[0] ? r[0].data : null; },
    async setDoc(path, uid, data) { await call("POST", "/docs?on_conflict=path", [{ path, uid, data, updated_at: now() }], "resolution=merge-duplicates"); },
    async voteDocs(limit) { return call("GET", "/docs?select=uid,data&path=like." + encodeURIComponent("votes/*") + "&order=updated_at.desc&limit=" + limit); },
    async docsLike(prefix, limit) { return call("GET", "/docs?select=path,data&path=like." + encodeURIComponent(prefix + "*") + "&order=updated_at.desc&limit=" + limit); },
    async placesToRefresh(before, limit, cells) { return call("GET", "/places?select=*&status=in.(ready,nomenu)&built_at=lt." + encodeURIComponent(before) + "&order=built_at.asc&limit=" + limit + (cells ? "&cell=" + encodeURIComponent(inList(cells)) : "")); },
    async placeCells(pids) { if (!pids.length) return []; return chunked(pids, c => call("GET", "/places?select=place_id,lat,lng&place_id=" + encodeURIComponent(inList(c)))); },
    async bump(k, by = 1) { return +(await call("POST", "/rpc/bump", { p_k: k, p_by: by })); },
    async count(k) { const r = await call("GET", "/counters?select=n&k=eq." + encodeURIComponent(k)); return r[0] ? r[0].n : 0; }
  };
}

/* ---------------- SQLite (node:sqlite, built into Node 22+) ---------------- */
async function sqlite() {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(env.DB_FILE || ":memory:");
  db.exec(`
    create table if not exists cells(id text primary key, scanned_at text, place_count int default 0);
    create table if not exists places(place_id text primary key, cell text not null, lat real not null, lng real not null,
      status text not null default 'new', kind text, family text, chain text, site_name text, price_band int default 0,
      tries int default 0, built_at text, created_at text default (datetime('now')), fast integer default 0);
    create table if not exists chains(slug text primary key, name text not null, status text not null default 'new', built_at text);
    create table if not exists dishes(id integer primary key autoincrement, place_id text, chain text, name text not null,
      descr text default '', tags text not null, family text not null, source text not null default 'menu', created_at text default (datetime('now')));
    create table if not exists docs(path text primary key, uid text not null, data text not null, updated_at text);
    create table if not exists counters(k text primary key, n int not null default 0);`);
  const ph = n => Array(n).fill("?").join(",");
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  return {
    kind: "sqlite", raw: db,
    async getCells(ids) { return ids.length ? all(`select * from cells where id in (${ph(ids.length)})`, ...ids) : []; },
    async markCell(id, count) { run(`insert into cells(id,scanned_at,place_count) values(?,?,?) on conflict(id) do update set scanned_at=excluded.scanned_at, place_count=excluded.place_count`, id, now(), count); },
    async ensureCell(id) { run(`insert or ignore into cells(id) values(?)`, id); },
    async addPlaces(rows) { const st = db.prepare(`insert or ignore into places(place_id,cell,lat,lng) values(?,?,?,?)`); for (const r of rows) st.run(r.place_id, r.cell, r.lat, r.lng); },
    async placesIn(cells) { return cells.length ? all(`select * from places where cell in (${ph(cells.length)})`, ...cells) : []; },
    async placesToBuild(cells, limit) {
      return cells ? all(`select * from places where status='new' and cell in (${ph(cells.length)}) order by created_at limit ?`, ...cells, limit)
        : all(`select * from places where status='new' order by created_at limit ?`, limit);
    },
    async updatePlace(pid, f) { const k = Object.keys(f); if (k.length) run(`update places set ${k.map(x => x + "=?").join(",")} where place_id=?`, ...k.map(x => typeof f[x] === "boolean" ? +f[x] : f[x]), pid); },
    async getChain(slug) { return all(`select * from chains where slug=?`, slug)[0] || null; },
    async upsertChain(r) { run(`insert into chains(slug,name,status,built_at) values(?,?,?,?) on conflict(slug) do update set name=excluded.name,status=excluded.status,built_at=excluded.built_at`, r.slug, r.name, r.status, r.built_at || null); },
    async replaceDishes(owner, list) {
      const key = owner.place_id ? "place_id" : "chain", val = owner.place_id || owner.chain;
      run(`delete from dishes where ${key}=? and source!='player'`, val);
      const st = db.prepare(`insert into dishes(${key},name,descr,tags,family,source) values(?,?,?,?,?,?)`);
      for (const d of list) st.run(val, d.name, d.descr || "", d.tags, d.family, d.source || "menu");
    },
    async addDish(r) { run(`insert into dishes(place_id,chain,name,descr,tags,family,source) values(?,?,?,?,?,?,?)`, r.place_id || null, r.chain || null, r.name, r.descr || "", r.tags, r.family, r.source || "player"); },
    async dishesFor(pids, chains) {
      const a = pids.length ? all(`select place_id,chain,name,descr,tags,family,source from dishes where place_id in (${ph(pids.length)})`, ...pids) : [];
      const b = chains.length ? all(`select place_id,chain,name,descr,tags,family,source from dishes where chain in (${ph(chains.length)})`, ...chains) : [];
      return a.concat(b);
    },
    async getDoc(path) { const r = all(`select data from docs where path=?`, path)[0]; return r ? JSON.parse(r.data) : null; },
    async setDoc(path, uid, data) { run(`insert into docs(path,uid,data,updated_at) values(?,?,?,?) on conflict(path) do update set data=excluded.data, updated_at=excluded.updated_at`, path, uid, JSON.stringify(data), now()); },
    async voteDocs(limit) { return all(`select uid,data from docs where path like 'votes/%' order by updated_at desc limit ?`, limit).map(r => ({ uid: r.uid, data: JSON.parse(r.data) })); },
    async docsLike(prefix, limit) { return all(`select path,data from docs where path like ? order by updated_at desc limit ?`, prefix + "%", limit).map(r => ({ path: r.path, data: JSON.parse(r.data) })); },
    async placesToRefresh(before, limit, cells) { return cells ? all(`select * from places where status in ('ready','nomenu') and built_at < ? and cell in (${ph(cells.length)}) order by built_at limit ?`, before, ...cells, limit) : all(`select * from places where status in ('ready','nomenu') and built_at < ? order by built_at limit ?`, before, limit); },
    async placeCells(pids) { return pids.length ? all(`select place_id,lat,lng from places where place_id in (${ph(pids.length)})`, ...pids) : []; },
    async bump(k, by = 1) { run(`insert into counters(k,n) values(?,?) on conflict(k) do update set n=n+excluded.n`, k, by); return all(`select n from counters where k=?`, k)[0].n; },
    async count(k) { const r = all(`select n from counters where k=?`, k)[0]; return r ? r.n : 0; }
  };
}

let _db = null;
export async function getDb() {
  if (_db) return _db;
  _db = env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY && !env.DB_FILE ? supabase() : await sqlite();
  return _db;
}
export function resetDbForTests() { _db = null; }
