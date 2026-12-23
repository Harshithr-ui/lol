import bcrypt from 'bcryptjs'
import {database,cooldown,production,serverless} from './config.js'

// All SQL uses ? placeholders. Serialize local transactions, including reads.
export async function openDB(url=database, seed=!production) {
  const pg = Boolean(url)
  let db
  if(pg) {
    const {Pool}=(await import('pg')).default
    db=new Pool({connectionString:url,max:serverless?3:10,connectionTimeoutMillis:8000,idleTimeoutMillis:5000,allowExitOnIdle:true})
    db.on('error',()=>console.warn('Idle database connection dropped'))
  } else {
    if(serverless&&url!=='')throw Error('PostgreSQL is required for persistent deployments')
    const SQLite=(await import('node:sqlite')).DatabaseSync
    db=new SQLite(url===''?':memory:':'data/cards.sqlite')
    db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000')
  }
  function handle(client) {
    async function all(sql,args=[]) {
      if(pg) {
        let i=0
        return (await client.query(sql.replace(/\?/g,()=>'$'+(++i)),args)).rows
      }
      const stmt=client.prepare(sql)
      if (/^\s*(SELECT|WITH)| RETURNING /i.test(sql)) return stmt.all(...args)
      stmt.run(...args)
      return []
    }
    return {all, one:async (...args)=>(await all(...args))[0]}
  }
  let tail=Promise.resolve()
  function local(job) {
    const run=tail.then(job)
    tail=run.catch(()=>{})
    return run
  }
  function tx(job) {
    async function run() {
      const client=pg?await db.connect():db
      const q=handle(client)
      try {
        await q.all(pg?'BEGIN':'BEGIN IMMEDIATE')
        const value=await job(q)
        await q.all('COMMIT')
        return value
      } catch(error) {
        await q.all('ROLLBACK').catch(()=>{})
        throw error
      } finally { if(pg) client.release() }
    }
    return pg?run():local(run)
  }
  const all=(...args)=>pg?handle(db).all(...args):local(()=>handle(db).all(...args))
  const one=async (...args)=>(await all(...args))[0]
  // Serialize schema upgrades at cold start. Skip DDL on already migrated databases.
  async function migrate({all,one}){
    if(pg){
      await all('SELECT pg_advisory_xact_lock(34711527)')
      await all('CREATE TABLE IF NOT EXISTS noor_migrations(version int PRIMARY KEY)')
      if(await one('SELECT version FROM noor_migrations WHERE version=3'))return
    }
    const time=pg?'timestamptz':'text'
    const serial=pg?'bigserial':'integer'
    await all(`CREATE TABLE IF NOT EXISTS shops (
      id text PRIMARY KEY, name text NOT NULL, accent_word text, theme text DEFAULT 'aurora',
      logo_url text, goal int NOT NULL DEFAULT 8 CHECK(goal BETWEEN 6 AND 12),
      reward_text text NOT NULL,pin_hash text NOT NULL, lat double precision,lng double precision,
      cooldown_minutes int DEFAULT 60, revision int DEFAULT 1, created_at ${time} DEFAULT CURRENT_TIMESTAMP)`)
    await all(`CREATE TABLE IF NOT EXISTS cards (
      id text PRIMARY KEY, shop_id text NOT NULL REFERENCES shops(id), card_number int DEFAULT 1,
      stamps int DEFAULT 0, state text DEFAULT 'active', completed_count int DEFAULT 0,
      last_stamp_at ${time},created_at ${time} DEFAULT CURRENT_TIMESTAMP)`)
    await all(`CREATE TABLE IF NOT EXISTS stamp_log (
      id ${serial} PRIMARY KEY,card_id text REFERENCES cards(id),shop_id text,action text,
      reason text, at ${time} DEFAULT CURRENT_TIMESTAMP)`)
    await all('CREATE INDEX IF NOT EXISTS log_shop ON stamp_log(shop_id,at)')
    await all('CREATE INDEX IF NOT EXISTS shop_cards ON cards(shop_id)')
    await all('CREATE TABLE IF NOT EXISTS wallet_jobs (job text PRIMARY KEY, version text, due bigint, attempts int DEFAULT 0)')
    // Upgrade existing installations without dropping shop or card records.
    async function column(table,name,definition) {
      if(pg)return all('ALTER TABLE '+table+' ADD COLUMN IF NOT EXISTS '+name+' '+definition)
      if(!(await all('SELECT name FROM pragma_table_info(?)',[table])).some(c=>c.name===name))
        await all('ALTER TABLE '+table+' ADD COLUMN '+name+' '+definition)
    }
    await column('shops','address','text')
    await column('cards','updated_at','bigint NOT NULL DEFAULT 0')
    await all('UPDATE cards SET updated_at=? WHERE updated_at=0',[Date.now()])
    await all('CREATE TABLE IF NOT EXISTS apple_clock (id int PRIMARY KEY,tick bigint NOT NULL)')
    await all('INSERT INTO apple_clock(id,tick) VALUES (1,0) ON CONFLICT DO NOTHING')
    await all('CREATE TABLE IF NOT EXISTS apple_devices (device_id text PRIMARY KEY,push_token text NOT NULL)')
    await all(`CREATE TABLE IF NOT EXISTS apple_registrations (
      device_id text REFERENCES apple_devices(device_id) ON DELETE CASCADE,
      pass_type_id text NOT NULL,serial text REFERENCES cards(id) ON DELETE CASCADE,
      registered_at bigint NOT NULL,PRIMARY KEY (device_id,pass_type_id,serial))`)
    await all('CREATE INDEX IF NOT EXISTS apple_serial ON apple_registrations(serial)')
    await all(`CREATE TABLE IF NOT EXISTS apple_jobs (
      device_id text,pass_type_id text,serial text,version bigint NOT NULL,due bigint NOT NULL,
      attempts int NOT NULL DEFAULT 0,PRIMARY KEY(device_id,pass_type_id,serial),
      FOREIGN KEY(device_id,pass_type_id,serial) REFERENCES apple_registrations(device_id,pass_type_id,serial) ON DELETE CASCADE)`)
    await column('shops','owner_hash','text')
    await column('shops','entry_mode',"text NOT NULL DEFAULT 'auto'")
    await column('shops','staff_style','int NOT NULL DEFAULT 0')
    await all('CREATE UNIQUE INDEX IF NOT EXISTS owner_hash_idx ON shops(owner_hash)')
    await all('CREATE TABLE IF NOT EXISTS rate_buckets(bucket text PRIMARY KEY,hits int NOT NULL,expires bigint NOT NULL)')
    await all('CREATE INDEX IF NOT EXISTS rate_expiry ON rate_buckets(expires)')
    if(pg)await all('INSERT INTO noor_migrations(version) VALUES (3)')
  }
  try{await tx(migrate)}catch(error){if(pg)await db.end();else db.close();throw error}
  if(seed && !await one('SELECT id FROM shops WHERE id=?',['noor-cafe'])) {
    await all('INSERT INTO shops (id,name,accent_word,theme,goal,reward_text,pin_hash,cooldown_minutes) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      ['noor-cafe','Noor Cafe','Cafe','chai',8,'Free bun maska',await bcrypt.hash('4321',12),cooldown])
  }
  return {all,one,tx,pg,close:()=>pg?db.end():db.close()}
}
// Midnight in India, stored as a UTC instant for both database engines.
export function today() {
  const offset=19800000
  return new Date(Math.floor((Date.now()+offset)/86400000)*86400000-offset).toISOString()
}


// A transaction-scoped clock orders overlapping updates, including new registrations.
// Advance the same card by a full HTTP second so Last-Modified never hides a stamp.
export async function nextTag(q,previous=0) {
  const floor=Math.max(Date.now(),Number(previous)+1000)
  const {tick}=await q.one('UPDATE apple_clock SET tick=CASE WHEN tick>=? THEN tick+1 ELSE ? END WHERE id=1 RETURNING tick',[floor,floor])
  return Number(tick)
}
