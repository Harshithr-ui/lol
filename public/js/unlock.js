import './install.js'
const $=s=>document.querySelector(s)
const shop=document.body.dataset.shop
const select=$('#shop'),pin=$('#pin'),message=$('#error')
let busy=false
if(matchMedia('(prefers-color-scheme:dark)').matches)document.documentElement.dataset.mode='dark'
if(!shop){
  select.hidden=false
  fetch('/api/staff').then(r=>r.json()).then(state=>{
    if(state.id)return location.replace('/staff/'+state.id+'/scan')
    for(const s of state.shops)select.add(new Option(s.name,s.id))
    if(!select.length)message.textContent='Create a shop in the owner dashboard first.'
  }).catch(()=>message.textContent='Check your connection and refresh.')
}
for(const key of '123456789⌫0→'){
  const b=document.createElement('button')
  b.type=key==='→'?'submit':'button'
  b.textContent=key
  if(key==='→')b.setAttribute('aria-label','Unlock scanner')
  if(key==='⌫')b.setAttribute('aria-label','Delete last digit')
  if(b.type==='button')b.onclick=()=>{
    if(busy)return
    message.textContent=''
    if(key==='⌫')pin.value=pin.value.slice(0,-1)
    else if(pin.value.length<8)pin.value+=key
  }
  $('#pad').append(b)
}
$('#login').onsubmit=async e=>{
  e.preventDefault()
  if(busy||!(shop||select.value))return
  busy=true
  message.textContent='Checking PIN…'
  try{
    const result=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({shop:shop||select.value,pin:pin.value})})
    const data=await result.json()
    if(data.ok){location.replace(data.scanner);return}
    message.textContent=data.error
  }catch{message.textContent='Could not sign in. Check your connection.'}
  finally{pin.value='';busy=false}
}
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
