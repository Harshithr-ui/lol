// Keep the official English SVG unchanged. An offline install can retry this step.
import AdmZip from 'adm-zip'
import fs from 'node:fs'
try {
  const response=await fetch('https://developers.google.com/static/wallet/download-assets/add-to-wallet-svg.zip',{signal:AbortSignal.timeout(15000)})
  if(!response.ok) throw Error()
  const zip=new AdmZip(Buffer.from(await response.arrayBuffer()))
  const entries=zip.getEntries().filter(e=>!e.entryName.includes('__MACOSX') && /\.svg$/i.test(e.name))
  const file=entries.find(e=>/en[_-]?us/i.test(e.entryName))||entries.find(e=>/(^|[\W_])en([\W_]|$)/i.test(e.entryName))
  if(!file)throw Error()
  fs.writeFileSync('public/google-wallet.svg',file.getData())
} catch {
  console.warn('Google button unavailable. Run npm run button when online or add the official asset manually.')
}
