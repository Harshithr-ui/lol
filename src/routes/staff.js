import {sharedStore} from '../limits.js'
import {rateLimit as limit,ipKeyGenerator} from 'express-rate-limit'
import {readFileSync} from 'node:fs'
const scanner=readFileSync('node_modules/html5-qrcode/html5-qrcode.min.js')
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import z from 'zod'
import {cookie,signing} from '../config.js'
import {today} from '../db.js'
import qr from 'qrcode'
import sharp from 'sharp'
import {base} from '../config.js'
import {esc,themes} from '../../public/js/theme.js'
import {digest} from '../tokens.js'
const pinPage=readFileSync('views/staff.html','utf8')
const scanPage=readFileSync('views/scanner.html','utf8')
const install=readFileSync('views/install.html','utf8')
const staffRoot=id=>'/staff/'+id+'/'
function staffPage(res,html,shop){
  const root=shop?staffRoot(shop.id):''
  const label=shop?esc(shop.name):'Shop'
  const tags=shop?`<link rel="manifest" href="${root}manifest.webmanifest">
    <link rel="apple-touch-icon" sizes="180x180" href="${root}icon-180.png?v=${shop.revision}">
    <meta name="apple-mobile-web-app-title" content="${label} Scan">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="theme-color" content="${themes[shop.theme][0]}">`:''
  const content=html.replace('<!--INSTALL-->',shop?install:'').replace('</head>',()=>tags+'</head>')
    .replaceAll('{{slug}}',shop?.id||'').replaceAll('{{shop}}',()=>label)
  res.set('X-Robots-Tag','noindex, nofollow').send(content)
}
import {session} from './api.js'
export const slug=z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(48)
export const pin=z.string().regex(/^\d{4,8}$/)
export function staff(app,db) {
  app.get('/staff',async(req,res)=>{
    if(slug.safeParse(req.query.shop).success)return res.redirect(staffRoot(req.query.shop)+'scan')
    const active=await session(req,db)
    if(active)return res.redirect(staffRoot(active.id)+'scan')
    staffPage(res,pinPage)
  })
  app.get('/staff/:slug/manifest.webmanifest',async(req,res)=>{
    const s=await db.one('SELECT id,name,theme,revision FROM shops WHERE id=?',[req.params.slug])
    if(!s)return res.sendStatus(404)
    const path=staffRoot(s.id)
    res.type('application/manifest+json').json({id:path+'scan',name:s.name+' · Staff scanner',
      short_name:s.name.slice(0,12)+' Scan',start_url:path+'scan',scope:path,display:'standalone',
      theme_color:themes[s.theme][0],background_color:themes[s.theme][0],
      icons:[192,512].map(size=>({src:path+'icon-'+size+'.png?v='+s.revision,sizes:size+'x'+size,type:'image/png'}))})
  })
  app.get('/staff/:slug/icon-:size.png',async(req,res)=>{
    const {slug:id,size}=req.params
    if(!['180','192','512'].includes(size))return res.sendStatus(404)
    const s=await db.one('SELECT theme,name FROM shops WHERE id=?',[id])
    if(!s)return res.sendStatus(404)
    const [bg,ink,a]=themes[s.theme]
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
      <defs><linearGradient id="tone" x2="1" y2="1"><stop stop-color="${bg}"/><stop offset="1" stop-color="${a}"/></linearGradient></defs>
      <rect width="100" height="100" fill="url(#tone)"/>
      <path d="M19 35V25Q19 19 25 19H35M65 19H75Q81 19 81 25V35M81 65V75Q81 81 75 81H65M35 81H25Q19 81 19 75V65" stroke="${ink}" stroke-linecap="round" stroke-width="5" fill="none"/>
      <text x="50" y="65" font-size="46" font-family="Georgia,serif" fill="${ink}" text-anchor="middle">${esc([...s.name][0])}</text></svg>`
    res.type('png').set('Cache-Control','public,max-age=3600').send(await sharp(Buffer.from(svg)).png().toBuffer())
  })
  // The bookmark always opens the guarded scanner. The URL contains no PIN or session.
  app.get(['/staff/:slug','/staff/:slug/pin','/staff/:slug/scan'],async(req,res)=>{
    const s=await db.one('SELECT id,name,theme,revision FROM shops WHERE id=?',[req.params.slug])
    if(!s)return res.sendStatus(404)
    const unlocked=(await session(req,db))?.id===s.id
    const target=staffRoot(s.id)+(unlocked?'scan':'pin')
    if(req.path!==target)return res.redirect(target)
    staffPage(res,unlocked?scanPage:pinPage,s)
  })
  app.get('/staff-setup/:slug.png',async(req,res)=>{
    const s=await db.one('SELECT id FROM shops WHERE id=?',[req.params.slug])
    if(!s)return res.sendStatus(404)
    res.type('png').send(await qr.toBuffer(base+staffRoot(s.id)+'scan',{width:660,margin:4}))
  })
  app.get('/scanner.js',(_,res)=>res.type('js').send(scanner))
  app.get('/api/staff',async(req,res)=>{
    const s=await session(req,db)
    if(!s)return res.json({shops:await db.all('SELECT id,name FROM shops ORDER BY name')})
    const {total}=await db.one("SELECT count(*) AS total FROM stamp_log WHERE shop_id=? AND action='stamp' AND at>=?",[s.id,today()])
    res.json({id:s.id,name:s.name,expiresAt:jwt.decode(req.cookies.staff).exp*1000,theme:s.theme,staff_style:!!s.staff_style,total:Number(total)})
  })
  const attempts=limit({...sharedStore(db,'pin'),windowMs:900000,limit:5,skipSuccessfulRequests:true,
    keyGenerator:req=>[ipKeyGenerator(req.ip),req.body.shop].join('/'),
    message:{error:'Too many attempts. Try again in 15 minutes.'}})
  app.post('/api/login',(req,res,next)=>{
    req.body=z.object({shop:slug,pin}).strict().parse(req.body)
    next()
  },attempts,async(req,res)=>{
    const s=await db.one('SELECT * FROM shops WHERE id=?',[req.body.shop])
    if(!s||!await bcrypt.compare(req.body.pin,s.pin_hash))return res.status(401).json({error:'Incorrect PIN'})
    const token=jwt.sign({shop:s.id,pin:digest(s.pin_hash)},signing,{audience:'staff',expiresIn:'12h'})
    res.cookie('staff',token,{...cookie,maxAge:43200000}).json({ok:true,scanner:staffRoot(s.id)+'scan'})
  })
  app.post('/api/logout',(req,res)=>res.clearCookie('staff',cookie).json({ok:true}))
}


