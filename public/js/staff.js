import './install.js'
import {staffMotion} from './motion.js'
import {themes} from './theme.js'
const $=s=>document.querySelector(s)
const overlay=$('#overlay'),shopId=document.body.dataset.shop
const unlock=()=>location.replace('/staff/'+shopId+'/pin')
let scanner,session,last='',time=0,busy=false
async function post(path,body={}) {
  const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  if(response.status===401){unlock();throw Error('Session ended')}
  const result=await response.json()
  if(result.sync)fetch('/api/staff/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}).catch(()=>{})
  return result
}
$('#logout').onclick=async()=>{
  busy=true
  try{await post('logout');unlock()}
  catch{$('#status').textContent='Connect to sign out and try again.'}
}
function total(){$('#today').textContent=session.total+' stamps today'}
function reset(){
  overlay.hidden=true
  busy=false
  $('#status').textContent='Point the camera at a card'
}
async function scan(token){
  if(document.hidden||document.querySelector('dialog[open]')||busy||token===last&&Date.now()-time<3000)return
  last=token
  time=Date.now()
  busy=true
  try{
    const r=await post('stamp',{token:token.slice(0,201)})
    if(r.error&&!r.ready){
      $('#status').textContent=r.error
      setTimeout(reset,2100)
      return
    }
    if(!r.error){session.total++;total()}
    show(r,token)
  }catch{$('#status').textContent='Connection lost. Check the card before retrying.';setTimeout(reset,3500)}
}
function show(r,token){
  const [bg,ink]=themes[session.theme]
  overlay.style.background=r.ready?'#ffd16e':bg
  overlay.style.color=r.ready?'#4a2700':ink
  $('#result').textContent=r.ready?'Reward ready':r.stamps+' of '+r.goal
  $('#detail').textContent=[r.error,r.ready?r.reward:''].filter(Boolean).join(' · ')
  $('#redeem').hidden=$('#cancel').hidden=!r.ready
  overlay.hidden=false
  staffMotion(overlay)
  if(!r.ready){setTimeout(reset,1600);return}
  $('#cancel').onclick=reset
  $('#redeem').onclick=async()=>{
    $('#redeem').disabled=$('#cancel').disabled=true
    try{
      const result=await post('redeem',{token})
      if(result.error)$('#detail').textContent=result.error
      else{
        $('#result').textContent='Redeemed'
        $('#detail').textContent='A fresh card is ready'
        $('#redeem').hidden=$('#cancel').hidden=true
        time=Date.now()
        setTimeout(reset,1600)
      }
    }catch{$('#detail').textContent='Check the card before retrying.'}
    finally{$('#redeem').disabled=$('#cancel').disabled=false}
  }
}
async function camera(){
  $('#retry').hidden=true
  try{
    scanner??=new Html5Qrcode('camera',{formatsToSupport:[Html5QrcodeSupportedFormats.QR_CODE],verbose:false})
    await scanner.start({facingMode:'environment'},{fps:10},scan)
    reset()
  }catch{
    $('#status').textContent='Camera unavailable. Use HTTPS and allow camera access.'
    $('#retry').hidden=false
  }
}
$('#retry').onclick=camera
let expiry
async function checkSession(){
  const state=await (await fetch('/api/staff',{cache:'no-store'})).json()
  if(state.id!==shopId){unlock();return false}
  clearTimeout(expiry)
  expiry=setTimeout(unlock,Math.max(1000,state.expiresAt-Date.now()+500))
  session=state
  return true
}
async function start(){
  if(!await checkSession())return
  $('#scan').hidden=false
  $('#name').textContent=session.name
  $('#shop-title').textContent=session.name
  $('#join').src='/join/'+session.id+'.png'
  $('#change-theme').hidden=!session.staff_style
  $('#new-theme').value=session.theme
  total()
  await camera()
}
function disconnected(){
  $('#scan').hidden=false
  $('#status').textContent='Reconnect to use the scanner.'
  $('#retry').hidden=false
  $('#retry').textContent='Reconnect'
  $('#retry').onclick=()=>location.reload()
}
start().catch(disconnected)
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
document.addEventListener('visibilitychange',async()=>{
  if(document.hidden||!session)return
  try{
    if(!await checkSession())return
    total()
    const video=$('#camera video')
    if(video?.srcObject?.active===false)location.reload()
    else if(video?.paused)await video.play()
  }catch{disconnected()}
})


$('#tools').onclick=()=>{
  if(!overlay.hidden)return
  $('#shop-tools').showModal()
}
$('#close').onclick=()=>$('#shop-tools').close()
$('#change-theme').onsubmit=async event=>{
  event.preventDefault()
  const theme=$('#new-theme').value
  const button=$('#change-theme button')
  button.disabled=true
  try{
    const result=await post('staff/theme',{theme})
    if(result.ok)session.theme=theme
    $('#theme-result').textContent=result.ok?'Theme saved for '+session.name:result.error
  }catch{$('#theme-result').textContent='Could not save. Please try again.'}
  finally{button.disabled=false}
}
