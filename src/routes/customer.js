import {readFileSync,existsSync} from 'node:fs'
import {sharedStore} from '../limits.js'
import {serverless,base} from '../config.js'
import {entry} from '../apple.js'
import {rateLimit} from 'express-rate-limit'
import {touchIcon} from '../images.js'
import {themes,esc} from '../../public/js/theme.js'
import qr from 'qrcode'
import {newId,sign,verify} from '../tokens.js'
import {seedFor} from '../images.js'
import {cookie} from '../config.js'
const templates={admin:readFileSync('views/admin.html','utf8')}
export const view=(res,name)=>res.send(templates[name])
export async function snapshot(db,token) {
  const id=verify(token)
  if(!id)return
  const row=await db.one(`SELECT c.stamps,c.card_number,c.completed_count,c.state,s.name,s.id as slug,
    s.theme,s.goal,s.accent_word,s.reward_text,s.revision,s.logo_url IS NOT NULL AS has_logo
    FROM cards c JOIN shops s ON s.id=c.shop_id WHERE c.id=?`,[id])
  if(row)return {...row,seed:seedFor(id)}
}
export function customer(app,db,w,apple) {
  const badge=existsSync('public/apple-wallet.svg')
  const landing=readFileSync('views/landing.html','utf8')
  const live=readFileSync('views/card.html','utf8')
  function page(html,d,token){
    const icon='/img/touch/'+d.slug+'/180.png?v='+d.revision
    const tags=`<link rel="apple-touch-icon" sizes="180x180" href="${icon}">
      <meta name="apple-mobile-web-app-title" content="${esc(d.name)}">
      <link rel="manifest" href="/c/${token}/manifest.webmanifest">`
    return html.replace('</head>',()=>tags+'</head>')
  }
  app.get('/img/touch/:slug/:size.png',async(req,res)=>{
    const {slug,size}=req.params
    if(!['180','192','512'].includes(size))return res.sendStatus(404)
    const shop=await db.one('SELECT name,theme,logo_url FROM shops WHERE id=?',[slug])
    if(!shop)return res.sendStatus(404)
    res.set('Cache-Control','public, max-age=86400').type('png').send(await touchIcon(shop,Number(size)))
  })
  app.get('/c/:token/manifest.webmanifest',async(req,res)=>{
    const {token}=req.params
    const d=await snapshot(db,token)
    if(!d)return res.sendStatus(404)
    const start='/c/'+token
    res.type('application/manifest+json').json({id:start,name:d.name+' loyalty card',short_name:d.name,
      start_url:start,scope:'/c/',display:'standalone',theme_color:themes[d.theme][0],background_color:themes[d.theme][0],
      icons:[192,512].map(n=>({src:'/img/touch/'+d.slug+'/'+n+'.png?v='+d.revision,sizes:n+'x'+n,type:'image/png'}))})
  })
  app.get('/join/:slug.png',async(req,res)=>{
    const shop=await db.one('SELECT id FROM shops WHERE id=?',[req.params.slug])
    if(!shop)return res.sendStatus(404)
    const link=base+'/s/'+shop.id
    if(req.query.download==='1')res.attachment(shop.id+'-join.png')
    res.type('png').send(await qr.toBuffer(link,{width:900,margin:4,errorCorrectionLevel:'M'}))
  })
  app.get('/s/:slug',rateLimit({...sharedStore(db,'join'),limit:120,windowMs:60000}),async(req,res)=>{
    // TODO: NFC tags will point to this URL later. For now the link is opened by typing it or scanning a normal QR.
    const {slug}=req.params
    const shop=await db.one('SELECT entry_mode FROM shops WHERE id=?',[slug])
    if(!shop)return res.status(404).send('Shop not found')
    const name='card_'+slug
    let token=req.cookies[name]
    const fresh=(await snapshot(db,token))?.slug!==slug
    if(fresh){
      const id=newId()
      await db.all('INSERT INTO cards(id,shop_id,updated_at) VALUES (?,?,?)',[id,slug,Date.now()])
      token=sign(id)
      res.cookie(name,token,{...cookie,sameSite:'lax',maxAge:365*86400000})
    }
    const query=req.query.manual==='1'||req.query.web==='1'?req.query:
      shop.entry_mode==='choice'?{manual:'1'}:shop.entry_mode==='web'?{web:'1'}:{}
    const flow=entry(req.get('user-agent')||'',query,fresh,apple.enabled)
    res.vary('User-Agent')
    if(flow==='pass')return res.redirect('/pass/'+token+'.pkpass')
    if(flow==='web')return res.redirect('/c/'+token)
    res.send(page(landing,await snapshot(db,token),token).replace('<body ', '<body data-entry="'+flow+'" '))
  })
  app.get('/api/landing/:slug',async(req,res)=>{
    const token=req.cookies['card_'+req.params.slug]
    const data=await snapshot(db,token)
    if(data?.slug!==req.params.slug)return res.sendStatus(404)
    const pending=w.enabled&&await db.one('SELECT job FROM wallet_jobs WHERE job=?',['shop:'+data.slug])
    res.json({...data,token,apple:apple.enabled,badge,wallet:w.enabled&&!pending,pending:!!pending})
  })
  app.get('/c/:token',async(req,res)=>{
    const data=await snapshot(db,req.params.token)
    if(!data)return res.status(404).send('Card not found')
    res.send(page(live,data,req.params.token))
  })
  app.get('/api/card/:token',async(req,res)=>{
    const data=await snapshot(db,req.params.token)
    if(!data)return res.sendStatus(404)
    res.json({...data,apple:apple.enabled,badge,poll:serverless})
  })
  app.get('/c/:token/qr.png',async(req,res)=>{
    if(!await snapshot(db,req.params.token))return res.sendStatus(404)
    res.type('png').send(await qr.toBuffer(req.params.token,{width:420,margin:4}))
  })
  app.get('/c/:token/save',async(req,res)=>{
    const id=verify(req.params.token)
    const c=id&&await db.one('SELECT * FROM cards WHERE id=?',[id])
    if(!c||!w.enabled)return res.sendStatus(404)
    const s=await db.one('SELECT * FROM shops WHERE id=?',[c.shop_id])
    res.redirect(w.save(s,c))
  })
}

