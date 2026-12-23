import {randomBytes} from 'node:crypto'
import {session} from './api.js'
import {sharedStore} from '../limits.js'
import {changed} from '../apns.js'
import z from 'zod'
import bcrypt from 'bcryptjs'
import sharp from 'sharp'
import {rateLimit as limit} from 'express-rate-limit'
import {adminKey,cooldown,serverless,base} from '../config.js'
import {equal,digest} from '../tokens.js'
import {slug,pin} from './staff.js'
import {view} from './customer.js'
import {today} from '../db.js'

const text=z.string().trim().min(1).max(40)
const form=z.object({
  entry_mode:z.enum(['auto','choice','web']).optional(),staff_style:z.boolean().optional(),
  address:z.string().trim().max(180).optional(),id:slug,original:slug.nullable(),name:text,accent_word:z.string().trim().max(40),
  goal:z.number().int().min(6).max(12),reward_text:text,theme:z.enum(['chai','rose','mint','aurora']),
  pin:pin.or(z.literal('')),lat:z.number().min(-90).max(90).nullable(),lng:z.number().min(-180).max(180).nullable(),
  logo:z.string().max(1500000).nullable(),cooldown_minutes:z.number().int().min(0).max(10080)
}).strict().refine(d=>(d.lat===null)===(d.lng===null)&&!!(d.original||d.pin))
async function decodeLogo(data) {
  if(!/^data:image\/(png|jpeg|webp);base64,/.test(data))return null
  try {
    const src=sharp(Buffer.from(data.split(',')[1],'base64'),{limitInputPixels:16000000})
    if(!['png','jpeg','webp'].includes((await src.metadata()).format))return null
    const image=await src.rotate().resize(660,660).png().toBuffer()
    return 'data:image/png;base64,'+image.toString('base64')
  } catch {return null}
}
export function admin(app,db,w,apple){
  app.get('/admin',(_,res)=>view(res,'admin'))
  app.use('/api/admin',limit({...sharedStore(db,'owner'),limit:10,windowMs:900000,skipSuccessfulRequests:true,message:{error:'Please wait 15 minutes.'}}),
    async(req,res,next)=>{
      const key=req.get('X-Admin-Key')||''
      req.operator=equal(digest(key),digest(adminKey))
      if(!req.operator){
        const shop=key&&await db.one('SELECT id FROM shops WHERE owner_hash=?',[digest('owner:'+key)])
        if(!shop)return res.status(401).json({error:'Check your owner key.'})
        req.owned=shop.id
      }
      next()
    })
  app.post('/api/admin/owner-key',async(req,res)=>{
    if(!req.operator)return res.sendStatus(403)
    const {id}=z.object({id:slug}).strict().parse(req.body)
    const key=randomBytes(32).toString('base64url')
    const updated=await db.one('UPDATE shops SET owner_hash=? WHERE id=? RETURNING id',[digest('owner:'+key),id])
    if(!updated)return res.sendStatus(404)
    res.json({key})
  })
  app.post('/api/admin/sync',async(req,res)=>{
    if(req.body?.id){
      const id=slug.parse(req.body.id)
      if(!req.operator&&id!==req.owned)return res.sendStatus(403)
      if(!await db.one('SELECT id FROM shops WHERE id=?',[id]))return res.sendStatus(404)
      await w.queue(db,'shop:'+id)
    }
    await app.locals.drain()
    res.status(204).end()
  })
  app.post('/api/staff/theme',async(req,res)=>{
    const staff=await session(req,db)
    if(!staff?.staff_style)return res.status(403).json({error:'The owner controls this theme.'})
    const {theme}=z.object({theme:form.shape.theme}).strict().parse(req.body)
    const allowed=await db.tx(async q=>{
      const row=await q.one('SELECT theme,staff_style,pin_hash FROM shops WHERE id=?'+(db.pg?' FOR UPDATE':''),[staff.id])
      if(!row?.staff_style||row.pin_hash!==staff.pin_hash)return false
      if(row.theme===theme)return true
      await q.all('UPDATE shops SET theme=?,revision=revision+1 WHERE id=?',[theme,staff.id])
      await w.queue(q,'shop:'+staff.id)
      const cards=await q.all('SELECT id,updated_at FROM cards WHERE shop_id=?'+(db.pg?' FOR UPDATE':''),[staff.id])
      for(const card of cards){
        await changed(q,card,apple)
        await w.queue(q,'card:'+card.id)
      }
      return true
    })
    if(!allowed)return res.status(403).json({error:'Permission changed. Please sign in again.'})
    res.json({ok:true,sync:serverless&&(w.enabled||apple.enabled)})
  })
  app.get('/api/admin',async(req,res)=>{
    const scope=req.operator?[]:[req.owned]
    const shops=await db.all(`SELECT id,name,address,entry_mode,staff_style,owner_hash IS NOT NULL AS has_owner,accent_word,goal,theme,reward_text,lat,lng,cooldown_minutes,revision,
      logo_url IS NOT NULL AS has_logo,
      (SELECT count(*) FROM cards WHERE shop_id=s.id) AS cards,
      (SELECT count(*) FROM stamp_log WHERE shop_id=s.id AND action='stamp' AND at>=?) AS stamps,
      (SELECT count(*) FROM stamp_log WHERE shop_id=s.id AND action='redeem') AS rewards
      FROM shops s ${req.operator?'':'WHERE s.id=?'} ORDER BY name`,[today(),...scope])
    const log=await db.all(`SELECT shop_id,action,reason,at FROM stamp_log ${req.operator?'':'WHERE shop_id=?'} ORDER BY id DESC LIMIT 50`,scope)
    const pending=req.operator?await db.one('SELECT (SELECT count(*) FROM wallet_jobs)+(SELECT count(*) FROM apple_jobs) AS total'):null
    res.json({shops,log,cooldown,origin:base,wallet:w.enabled,apple:apple.enabled,operator:req.operator,pending:pending?.total})
  })
  app.post('/api/admin',async(req,res)=>{
    const d=form.parse(req.body)
    if(!req.operator&&(d.original!==req.owned||d.id!==req.owned))
      return res.status(403).json({error:'This key only manages its own shop.'})
    const hash=d.pin?await bcrypt.hash(d.pin,12):null
    const logo=d.logo?await decodeLogo(d.logo):null
    if(d.logo&&!logo)return res.status(400).json({error:'Choose a smaller PNG, JPEG or WebP image.'})
    const error=await db.tx(async q=>{
      const old=d.original?await q.one('SELECT * FROM shops WHERE id=?'+(db.pg?' FOR UPDATE':''),[d.original]):null
      if(d.original&&!old)return 'Shop no longer exists.'
      if(old&&d.id!==old.id)return 'Shop links are permanent. Create a new shop for a different link.'
      if(!old&&await q.one('SELECT id FROM shops WHERE id=?',[d.id]))return 'That slug is already in use.'
      const cards=old?await q.all('SELECT id,stamps,state,updated_at FROM cards WHERE shop_id=?'+(db.pg?' FOR UPDATE':''),[old.id]):[]
      if(old&&old.goal!==d.goal&&cards.some(c=>c.stamps>=d.goal||c.state==='reward_ready'))
        return 'Redeem outstanding rewards or choose a goal above all current stamp totals.'
      const params=[d.name,d.accent_word,d.goal,d.theme,d.reward_text,d.lat,d.lng,d.cooldown_minutes,
        hash||old?.pin_hash,d.logo===null?old?.logo_url??null:logo,d.id]
      if(!old){
        await q.all('INSERT INTO shops(name,accent_word,goal,theme,reward_text,lat,lng,cooldown_minutes,pin_hash,logo_url,id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',params)
      }else await q.all(`UPDATE shops SET name=?,accent_word=?,goal=?,theme=?,reward_text=?,lat=?,lng=?,cooldown_minutes=?,
        pin_hash=?,logo_url=?,revision=revision+1 WHERE id=?`,params)
      const address=d.address??old?.address??''
      await q.all('UPDATE shops SET address=?,entry_mode=?,staff_style=? WHERE id=?',
        [address,d.entry_mode??old?.entry_mode??'auto',Number(d.staff_style??old?.staff_style??0),d.id])
      const altered=old&&(['name','goal','theme','reward_text','lat','lng','cooldown_minutes'].some(k=>old[k]!==d[k])||
        address!==(old.address||'')||params[9]!==old.logo_url)
      if(!old||altered)await w.queue(q,'shop:'+d.id)
      if(altered)for(const c of cards){
        await changed(q,c,apple)
        await w.queue(q,'card:'+c.id)
      }
    })
    if(error)return res.status(409).json({error})
    res.json({ok:true,sync:serverless&&(w.enabled||apple.enabled)})
  })
}
