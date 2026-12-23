// A portable design rehearsal. No API endpoints, real QR codes or credentials.
import qr from 'qrcode'
import fs from 'node:fs'
const read=p=>fs.readFileSync(p,'utf8')
const art=name=>'data:image/svg+xml;base64,'+fs.readFileSync('public/'+name+'.svg').toString('base64')
const styles=read('public/css/style.css').replace(/^@import.*$/m,'').replace('/grain.svg',art('grain'))
const source=['theme','card','motion'].map(s=>read('public/js/'+s+'.js').replace(/^import .*$/gm,'').replaceAll('export ','')).join('\n')
const sample=await qr.toDataURL('Noor Cafe preview only. No redeemable value.',{width:330,margin:4})
const body=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Noor Cafe · Interactive preview</title><style>${styles}
.demo{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin:24px 0}
.demo button{width:32px;height:32px;border-radius:100%;background:var(--swatch);border:3px solid var(--paper)}
.demo [aria-pressed=true]{outline:1px solid var(--text)}
#theme{font:italic 23px var(--serif)}#banner,#completed:not(:empty){margin:10px 0}
#count{font-weight:500;font-size:18px;display:block;width:max-content;margin:12px 0}
#demo-action{min-width:190px;min-height:50px}#demo-action:disabled{opacity:.75}
#restart{font-size:14px;text-decoration:underline}
@media(max-width:940px){.demo,.buttons{justify-content:center;margin:14px auto}.actions{margin-top:6px}.buttons{flex-direction:row}
#count,#banner,#completed:not(:empty){margin:10px auto}h1{font-size:44px}.display{margin-top:20px}}
.demo button{width:44px;height:44px;border-width:6px}
#switch{font-weight:600;color:var(--rust)}
#pass-view{width:min(100%,354px);margin:auto;letter-spacing:-.01em;font:15px/1.3 Arial,sans-serif}
#pass-view article{overflow:hidden;color:var(--pi);background:var(--pb);border-radius:20px;box-shadow:0 20px 45px -16px #3f160948;text-align:left}
.pass-top{padding:16px;display:flex;gap:10px;align-items:center;font-weight:bold;font-size:20px}
.pass-top span{border:2px solid;border-radius:50%;width:36px;height:36px;display:grid;place-items:center;font:24px Georgia}
.pass-strip{height:128px;position:relative;display:flex;align-items:center;padding:16px;isolation:isolate}
.pass-strip:before{content:"";inset:0;position:absolute;background:radial-gradient(circle at 40% 110%,var(--p1),transparent 50%),radial-gradient(circle at 90% 10%,var(--p2),transparent 49%);opacity:.45;z-index:-1}
.pass-strip b{display:block;font-size:32px}
.pass-strip .slots{position:absolute;left:68%;--ink:var(--pi);--bg:var(--pb);--a:var(--p1);--b:var(--p2);--size:clamp(27px,9vw,35px)!important;gap:6px}
.pass-strip .slot{font-size:9px}
.pass-strip .slot .mark{overflow:visible}
.pass-strip:after{content:"";position:absolute;bottom:0;right:0;height:23px;width:72%;background:repeating-radial-gradient(ellipse at 50% 410%,transparent 0 3px,var(--pi) 4px,transparent 5px);opacity:.22}
.pass-info{display:grid;grid-template-columns:1.4fr .8fr 1fr;gap:6px;padding:18px 15px;font-size:14px}
#pass-view label{display:block;font-weight:bold;font-size:10px;letter-spacing:.055em;margin-bottom:4px}
#pass-view img{background:white;border-radius:12px;display:block;margin:10px auto 22px;width:145px}
#pass-view small{text-align:center}
#push{margin:0 0 16px;padding:14px 20px;background:var(--panel);border:1px solid var(--line);border-radius:20px;font-size:14px;text-align:left}
#push b{display:block;margin-bottom:5px}
body.wallet-demo .stack,body.wallet-demo #flip{display:none}
@media(max-width:940px){.wallet-demo .intro{display:none}.wallet-demo .display{margin-top:0}.demo{gap:7px}.wallet-demo main{padding-top:16px}#pass-view img{width:120px}.wallet-demo .actions{margin-top:0}.wallet-demo #count{display:none}#restart{min-height:44px}}
</style>
<body class="landing"><header><div class="brand"><img src="/cup.svg" alt="">Noor Cafe</div>
<nav><button id="switch">Web card</button><button id="mode" aria-label="Toggle dark mode">☾</button></nav></header>
<main><section class="intro"><div class="eyebrow"><i></i>Loyalty club</div>
<h1>A little love<br>for <em>regulars.<svg viewBox="0 0 290 22"><path d="M3 19Q122 -8 285 12Q114 2 3 19" fill="currentColor"/></svg></em></h1>
<p id="offer">Collect 8 stamps and enjoy a free bun maska.</p></section>
${read('views/landing.html').match(/<section class="display">.*?<\/section>/s)[0]}
<template id="wallet-template"><div id="pass-view">
<div id="push" role="status"><b>Noor Cafe</b><span></span></div>
<article><div class="pass-top"><span>N</span>Noor Cafe</div>
<div class="pass-strip"><div><label>STAMPS</label><b id="pass-count"></b></div><div id="pass-marks"></div></div>
<div class="pass-info"><div><label>REWARD</label>Free bun maska</div><div><label>CARD</label><span id="pass-number"></span></div><div><label>STATUS</label><span id="pass-status"></span></div></div>
<img alt="Sample QR with no reward value" src="${sample}"></article>
<small>Apple Wallet preview · Sample QR</small></div></template>
<div class="actions"><div class="demo"></div><div id="banner" hidden>Reward unlocked</div><div id="count" aria-live="polite"></div>
<div class="buttons"><button id="demo-action" class="primary">Add a stamp</button><button id="restart">Reset</button></div>
<small id="completed"></small><small>Practice only. No stamps are saved.</small></div></main>
<script type="module">${source}
const $=s=>document.querySelector(s)
const mount=$('#mount'),action=$('#demo-action')
const initial={name:'Noor Cafe',accent_word:'Cafe',theme:'chai',goal:8,stamps:0,reward_text:'Free bun maska',seed:'preview',card_number:1,completed_count:0,state:'active'}
let d={...initial},timer
$('.display').append($('#wallet-template').content.cloneNode(true))
document.body.classList.add('wallet-demo')
$('#switch').onclick=()=>{
  const walletMode=document.body.classList.toggle('wallet-demo')
  $('#switch').textContent=walletMode?'Web card':'Wallet preview'
  $('#pass-view').hidden=!walletMode
}
function refresh(){
  const [bg,ink,a,b]=themes[d.theme]
  for(const [k,v] of Object.entries({pb:bg,pi:ink,p1:a,p2:b}))$('#pass-view').style.setProperty('--'+k,v)
  $('#pass-marks').innerHTML=slots(d)
  $('#pass-number').textContent=number(d.card_number)
  $('#pass-count').textContent=d.stamps+' / 8'
  $('#pass-status').textContent=d.stamps===8?'Reward ready':'Collecting'
  $('#push span').textContent=d.stamps===8?'Reward unlocked: Free bun maska':d.stamps?"Stamp added. You’re at "+d.stamps+' / 8':d.completed_count?'Your next card is ready.':'Add a stamp to try a Wallet update.'
  if(!reduced())$('#push').animate([{opacity:.3,transform:'translateY(-12px)'},{opacity:1,transform:'none'}],{duration:320})

  $('#count').textContent=d.stamps+' / 8 stamps'
  $('#completed').textContent=d.completed_count?d.completed_count+' card'+(d.completed_count===1?'':'s')+' completed':''
  $('#banner').hidden=d.stamps!==8
  action.textContent=d.stamps===8?'Redeem reward':'Add a stamp'
  document.querySelectorAll('.demo button').forEach(b=>b.setAttribute('aria-pressed',b.title===d.theme?'true':'false'))
  $('#theme').textContent=d.theme[0].toUpperCase()+d.theme.slice(1)
}
for(const name of ['chai','aurora','rose','mint']){
  const b=document.createElement('button')
  b.title=name
  b.setAttribute('aria-label',name)
  const [bg,ink,a,b2,c]=themes[name]
  b.style.setProperty('--swatch','linear-gradient(130deg,'+b2+','+a+','+c+')')
  b.onclick=()=>{d.theme=name;refresh();draw(mount,d,mount.querySelector('.flipped')!==null)}
  $('.demo').append(b)
}
$('.demo').insertAdjacentHTML('beforeend','<span id="theme"></span>')
$('#flip').onclick=()=>mount.firstElementChild.click()
$('#mode').onclick=()=>{
  const dark=document.documentElement.dataset.mode!=='dark'
  document.documentElement.dataset.mode=dark?'dark':'light'
  $('#mode').textContent=dark?'☀':'☾'
}
$('#restart').onclick=()=>{d={...initial,theme:d.theme};clearTimeout(timer);action.disabled=false;refresh();draw(mount,d)}
action.onclick=()=>{
  const old={...d},redeem=d.stamps===8
  if(redeem){d.card_number++;d.completed_count++;d.stamps=0}else d.stamps++
  d.state=d.stamps===8?'reward_ready':'active'
  refresh()
  if($('#pass-view').hidden)update(mount,d,old)
  else draw(mount,d,true)
  action.disabled=true
  timer=setTimeout(()=>action.disabled=false,!$('#pass-view').hidden||reduced()?210:redeem?1450:d.stamps===8?3050:850)
}
draw(mount,d)
shine(mount)
refresh()
</script></body></html>`
fs.writeFileSync('public/demo.html',body.replaceAll('/cup.svg',art('cup')))
