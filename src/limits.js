import {digest} from './tokens.js'

// Express rate-limit Store. The upsert is shared across concurrent Postgres instances.
// Use a keyed digest so raw IPs and shop identifiers never enter the throttle table.
export function sharedStore(db,prefix){
  if(!db.pg)return {}
  const id=k=>digest('throttle:'+prefix+':'+k)
  return {store:{
    init(options){this.windowMs=options.windowMs},
    async increment(key){
      const now=Date.now()
      const row=await db.one(`INSERT INTO rate_buckets(bucket,hits,expires) VALUES(?,1,?)
        ON CONFLICT(bucket) DO UPDATE SET
        hits=CASE WHEN rate_buckets.expires<=? THEN 1 ELSE rate_buckets.hits+1 END,
        expires=CASE WHEN rate_buckets.expires<=? THEN excluded.expires ELSE rate_buckets.expires END
        RETURNING hits,expires`,[id(key),now+this.windowMs,now,now])
      return {totalHits:row.hits,resetTime:new Date(Number(row.expires))}
    },
    async decrement(key){await db.all('UPDATE rate_buckets SET hits=hits-1 WHERE bucket=? AND hits>0',[id(key)])},
    async resetKey(key){await db.all('DELETE FROM rate_buckets WHERE bucket=?',[id(key)])}
  }}
}
