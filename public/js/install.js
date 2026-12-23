// Install the staff app separately from customer cards. Only the URL is saved.
const shop=document.body.dataset.shop
const shortcut=document.querySelector('.shortcut')
if(shop&&shortcut){
  const standalone=navigator.standalone||matchMedia('(display-mode: standalone)').matches
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)
  const dialog=document.querySelector('#install-help')
  // Keep the dialog outside the fixed camera footer.
  document.body.append(dialog)
  const label=document.querySelector('#install-step')
  label.textContent=ios?'In Safari, open Share, choose Add to Home Screen, turn on Open as Web App if shown, then tap Add.':
    /Android/i.test(navigator.userAgent)?'In Chrome, open the ⋮ menu and tap Add to Home screen. Choose Install or Create shortcut.':
    'Bookmark this page with Ctrl+D (⌘D on Mac), or choose Install in your browser menu. On a phone, open this link in Safari or Chrome and choose Add to Home Screen.'
  let prompt
  shortcut.hidden=!!standalone
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e})
  window.addEventListener('appinstalled',()=>{shortcut.hidden=true;dialog.close()})
  document.querySelector('#install-staff').onclick=async()=>{
    if(prompt){
      const event=prompt
      prompt=null
      try{
        await event.prompt()
        if((await event.userChoice).outcome==='accepted'){shortcut.hidden=true;return}
      }catch{}
    }
    dialog.showModal()
  }
  document.querySelector('#close-install').onclick=()=>dialog.close()
  document.querySelector('#copy-scanner').onclick=async e=>{
    const link=location.origin+'/staff/'+shop+'/scan'
    try{await navigator.clipboard.writeText(link);e.target.textContent='Scanner link copied'}
    catch{window.prompt('Copy the scanner link',link)}
  }
}
