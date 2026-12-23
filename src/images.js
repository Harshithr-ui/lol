import sharp from 'sharp'
import {themes,number,angle,mark,rough,esc} from '../public/js/theme.js'
import {digest} from './tokens.js'
export const seedFor=id=>digest('rotation:'+id).slice(0,12)
const cache=new Map()
const svg=(w,h,s)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${s}</svg>`)
export async function logo(shop) {
  const [bg,ink]=themes[shop.theme]
  const picture=shop.logo_url?sharp(Buffer.from(shop.logo_url.split(',')[1],'base64')).resize(660,660):
    sharp(svg(660,660,`<rect width="660" height="660" fill="${bg}"/><circle cx="330" cy="330" r="295" fill="none" stroke="${ink}" stroke-width="5"/><text x="330" y="475" text-anchor="middle" fill="${ink}" font-family="Georgia,serif" font-size="440">${esc([...shop.name][0])}</text>`))
  return picture.composite([{input:svg(660,660,'<circle cx="330" cy="330" r="330"/>'),blend:'dest-in'}]).png().toBuffer()
}
export async function hero(shop,stamps,n,seed) {
  const {theme,goal}=shop
  const [bg,ink,...colors]=themes[theme]
  const cols=Math.ceil(goal/2)
  const gradients=colors.map((c,i)=>`<radialGradient id="g${i}"><stop stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')
  const mesh=[[100,320],[490,-50],[780,300],[990,12]].map(([x,y],i)=>`<ellipse cx="${x}" cy="${y}" rx="530" ry="310" fill="url(#g${i})"/>`).join('')
  const circles=Array.from({length:goal},(_,i)=>{
    const last=i===goal-1
    const x=340+(i%cols+.5)*620/cols
    const y=i<cols?104:232
    const symbol=last?`<text x="50" y="57" text-anchor="middle" font-size="23" font-weight="bold" fill="${bg}">FREE</text>`:i<stamps?mark([...shop.name][0],angle(seed,i)):''
    return `<g transform="translate(${x-47} ${y-47}) scale(.94)" color="${ink}"><circle cx="50" cy="50" r="48" stroke="${ink}" stroke-width="2" fill="${last?ink:'none'}"/>${symbol}</g>`
  }).join('')
  return sharp(svg(1032,336,`<defs>${gradients}${rough}<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".7"/></filter></defs>
    <rect width="100%" height="100%" fill="${bg}"/><g opacity="${theme==='rose' ? 0.16 : 0.46}">${mesh}</g>
    <rect width="100%" height="100%" filter="url(#grain)" opacity=".08"/>
    <g font-family="sans-serif" fill="${ink}"><text x="80" y="95" font-size="29">${number(n)}</text>
    <text x="77" y="197" font-size="82" font-family="Georgia,serif">${stamps} / ${goal}</text>
    <text x="82" y="255" font-size="22" letter-spacing="3">${stamps===goal?'UNLOCKED':'STAMPS'}</text>
    <path d="M313 55V281" stroke="${ink}"/>${circles}</g>`)).png().toBuffer()
}
export function images(app,db,demo) {
  if(demo) app.get('/gallery',(_,res)=>res.sendFile('gallery.html',{root:'views'}))
  app.get(['/img/hero/:slug/:count.png','/img/logo/:slug.png'],async(req,res)=>{
    const {slug,count}=req.params
    const preset=slug.slice(5)
    const shop=demo && slug.startsWith('demo-') && Object.hasOwn(themes,preset)?
      {name:'Noor Cafe',theme:preset,goal:8}:await db.one('SELECT * FROM shops WHERE id=?',[slug])
    if(!shop) return res.sendStatus(404)
    const {v='1-0-active',s='sample'}=req.query
    if(typeof v!=='string'||!/^\d{1,9}-\d{1,2}-(active|reward_ready)$/.test(v)||typeof s!=='string'||!/^[-\w]{1,12}$/.test(s)||
      (count!==undefined&&(!/^\d{1,2}$/.test(count)||+count>shop.goal))) return res.sendStatus(400)
    const key=[slug,shop.revision,count,v,s].join('/')
    if(!cache.has(key)){
      const png=count===undefined?await logo(shop):await hero(shop,+count,+v.split('-')[0],s)
      if(cache.size>=64)cache.delete(cache.keys().next().value)
      cache.set(key,png)
    }
    res.set('Cache-Control','public,max-age=300').type('png').send(cache.get(key))
  })
}



// Apple lays the primary field over the leading edge. Keep that area quiet.
export const appleSizes={icon:[38,38],logo:[50,50],strip:[375,144]}
function strip(shop,card) {
  const [bg,ink,a,b,c]=themes[shop.theme]
  const cols=Math.ceil(shop.goal/2)
  const seed=seedFor(card.id)
  const unit=Math.min(43,197/cols)
  const circles=Array.from({length:shop.goal},(_,i)=>{
    const x=252+((i%cols)-(cols-1)/2)*unit
    const y=i<cols?49:95
    const filled=i<card.stamps
    const last=i===shop.goal-1
    const symbol=filled?mark([...shop.name][0],angle(seed,i)).replace(' filter="url(#rough)"',''):
      last?`<path fill="${ink}" d="M50 19 Q53 47 79 50 Q53 53 50 81 Q47 53 21 50 Q47 47 50 19"/>`:''
    return `<g transform="translate(${x} ${y}) scale(${unit*.0089}) translate(-50 -50)" color="${ink}">
      <circle cx="50" cy="50" r="47" fill="${filled?ink:'none'}" fill-opacity=".09" stroke="${ink}" stroke-width="3"/>${symbol}</g>`
  }).join('')
  const lights=[a,b,c].map((color,i)=>`<radialGradient id="m${i}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`).join('')
  const lines=Array.from({length:13},(_,i)=>`<path d="M 120 ${145+i*2} Q 248 ${97+i*4} 395 ${142-i*2}"/>`).join('')
  return svg(1125,432,`<g transform="scale(3)"><defs>${lights}</defs>
    <rect width="375" height="144" fill="${bg}"/>
    <g opacity="${shop.theme==='rose'?0.15:0.46}">
    <ellipse cx="130" cy="135" rx="156" ry="93" fill="url(#m0)"/>
    <ellipse cx="352" cy="6" rx="147" ry="87" fill="url(#m1)"/>
    <ellipse cx="229" cy="40" rx="91" ry="70" fill="url(#m2)"/></g>
    <g fill="none" stroke="${ink}" opacity=".27" stroke-width=".4">${lines}</g>
    ${circles}</g>`)
}
export async function touchIcon(shop,size=180,art) {
  return sharp(art||await logo(shop)).resize(size,size).flatten({background:themes[shop.theme][0]}).png().toBuffer()
}
export async function appleArtwork(shop,card) {
  const art=await logo(shop)
  const ribbon=await sharp(strip(shop,card)).png().toBuffer()
  const files={}
  await Promise.all([1,2,3].map(async scale=>{
    const suffix=scale===1?'.png':'@'+scale+'x.png'
    files['icon'+suffix]=await touchIcon(shop,38*scale,art)
    files['logo'+suffix]=await sharp(art).resize(50*scale).png().toBuffer()
    files['strip'+suffix]=await sharp(ribbon).resize(375*scale,144*scale).png().toBuffer()
  }))
  return files
}
