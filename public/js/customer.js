import {themes} from './theme.js'
import {update} from './motion.js'
import {draw,shine} from './card.js'
const $=s=>document.querySelector(s)
const live=document.body.classList.contains('live')
const slug=location.pathname.split('/')[2]
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)
const mount=$('#mount')
let data
function appearance(d){
  const preference=live&&$('#personal').value
  return preference&&Object.hasOwn(themes,preference)?{...d,theme:preference}:d
}
function mode(dark){
  document.documentElement.dataset.mode=dark?'dark':'light'
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>m.content=dark?'#191410':'#fcf8ef')
  $('#mode').textContent=dark?'☀':'☾'
}
mode(localStorage.mode?localStorage.mode==='dark':matchMedia('(prefers-color-scheme: dark)').matches)
$('#mode').onclick=()=>{mode(document.documentElement.dataset.mode!=='dark');localStorage.mode=document.documentElement.dataset.mode}
$('#help').onclick=()=>$('dialog').showModal()
$('#close').onclick=()=>$('dialog').close()
$('#flip').onclick=()=>mount.firstElementChild?.click()
async function get(){
  const response=await fetch((live?'/api/card/':'/api/landing/')+slug)
  if(!response.ok)throw Error()
  return response.json()
}
function info(d){
  document.title=d.name+' · Loyalty club'
  $('.brand span').textContent=d.name
  if(d.has_logo)$('.brand img').src='/img/logo/'+d.slug+'.png?r='+d.revision
  const reward=d.reward_text.replace(/^free /i,'')
  $('#terms').textContent='At '+d.goal+' stamps, ask staff to redeem your reward. Your next card starts automatically.'
  $('#offer').textContent=live?d.reward_text+' · '+d.goal+' stamps':'Collect '+d.goal+' stamps and enjoy '+(/^free /i.test(d.reward_text)?'a free '+reward:d.reward_text)+'.'
  if(live){
    $('#code').src='/c/'+slug+'/qr.png'
    $('#count').textContent=d.stamps+' / '+d.goal+' stamps'
    $('#banner').hidden=d.state!=='reward_ready'
    $('#completed').textContent=d.completed_count?d.completed_count+' card'+(d.completed_count===1?'':'s')+' completed':''
  }
}
function iphone(d){
  const token=live?slug:d.token
  const link='/c/'+token
  const pass='/pass/'+token+'.pkpass'
  const failed=new URLSearchParams(location.search).get('wallet')==='unavailable'
  $('#iphone').hidden=false
  $('dialog li').textContent='Keep this card in Wallet or save it to your Home Screen.'
  if(failed)$('#notice').textContent='Wallet is unavailable right now. This QR still works at checkout.'
  if(live&&d.apple&&!failed){
    $('#apple').hidden=false
    $('#apple').href=pass
  }
  if(!live){
    $('#open').href=link
    $('#wallet').textContent=d.apple?'Add to Apple Wallet':'Open my card'
    $('#wallet').href=d.apple?pass:link
    if(!d.apple)$('#open').hidden=true
    $('.actions small').textContent='No app needed. Save this card for your next visit.'
  }
  if(d.badge&&d.apple&&!failed){
    const button=live?$('#apple'):$('#wallet')
    const badge=new Image()
    badge.alt='Add to Apple Wallet'
    badge.onload=()=>{button.classList.add('native-badge');button.replaceChildren(badge)}
    badge.src='/apple-wallet.svg'
  }
  const dismissed='install:'+d.slug
  const installed=navigator.standalone||matchMedia('(display-mode: standalone)').matches
  $('#install').hidden=installed||localStorage.getItem(dismissed)==='1'
  $('#dismiss').onclick=()=>{
    $('#install').hidden=true
    localStorage.setItem(dismissed,'1')
  }
  $('#copy').onclick=async()=>{
    const url=new URL(link,location.origin).href
    try{
      await navigator.clipboard.writeText(url)
      $('#copy span').textContent='Link copied'
      setTimeout(()=>$('#copy span').textContent='Copy my card link',2000)
    }catch{window.prompt('Copy your private card link',url)}
  }
}
async function start(){
  data=await get()
  const flow=document.body.dataset.entry
  if(!live&&flow?.startsWith('ipad-')&&/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1){
    location.replace(flow==='ipad-pass'?'/pass/'+data.token+'.pkpass':'/c/'+data.token)
    return
  }
  info(data)
  if(live){
    const style=$('#personal')
    const key='theme:'+data.slug
    style.value=localStorage.getItem(key)||''
    style.onchange=()=>{
      localStorage.setItem(key,style.value)
      draw(mount,appearance(data),true)
    }
  }
  draw(mount,appearance(data),live)
  shine(mount)
  if(!live&&!matchMedia('(prefers-reduced-motion: reduce)').matches)mount.animate([{opacity:0,transform:'translateY(24px) rotate(-7deg)'},{opacity:1,transform:'none'}],{duration:850,easing:'cubic-bezier(.2,.8,.3,1)'})
  if(ios)iphone(data)
  if(!live&&!ios){
    $('#open').href='/c/'+data.token
    const add=$('#wallet')
    const button=new Image()
    button.alt='Add to Google Wallet'
    button.onload=()=>{
      add.classList.add('official')
      add.replaceChildren(button)
      if(data.wallet)add.href='/c/'+data.token+'/save'
    }
    button.onerror=()=>{
      if(data.wallet){
        add.textContent='Wallet button unavailable'
        $('#notice').textContent='Open your web card while the shop finishes Wallet setup.'
      }
    }
    button.src='/google-wallet.svg'
    if(!data.wallet){
      add.hidden=true
      $('#open').classList.add('primary')
      $('.actions small').textContent=data.pending?'Your Wallet pass is syncing. Your web card is ready.':'No app needed. Save your card link after opening it.'
    }
  }
  if(live){
    function receive(d){
      if(d.card_number<data.card_number||d.card_number===data.card_number&&d.stamps<data.stamps)return
      if(data.stamps===d.stamps&&data.card_number===d.card_number&&data.revision===d.revision)return
      const previous=data
      data=d
      info(d)
      update(mount,appearance(d),appearance(previous))
    }
    function poll(){
      let running=false
      async function refresh(){
        if(running||document.hidden)return
        running=true
        try{receive(await get());$('#notice').textContent=''}
        catch{$('#notice').textContent='Reconnecting to your card…'}
        finally{running=false}
      }
      document.addEventListener('visibilitychange',refresh)
      setInterval(refresh,4000)
    }
    if(data.poll||!window.EventSource)return poll()
    const events=new EventSource('/c/'+slug+'/events')
    events.onmessage=e=>receive(JSON.parse(e.data))
    events.onerror=()=>{events.close();poll()}
  }
}
start().catch(()=>$('#notice').textContent='Couldn’t open your card. Enable cookies and refresh.')




