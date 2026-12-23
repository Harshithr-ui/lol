import {base} from './config.js'

export function appleSettings(env=process.env, origin=base){
  const pem=value=>value?.replaceAll('\\n','\n')
  const settings={origin,team:env.APPLE_TEAM_ID,type:env.APPLE_PASS_TYPE_ID,
    cert:pem(env.APPLE_SIGNER_CERT_PEM),key:pem(env.APPLE_SIGNER_KEY_PEM),
    passphrase:env.APPLE_SIGNER_KEY_PASSPHRASE,wwdr:pem(env.APPLE_WWDR_PEM)}
  settings.enabled=Boolean(env.APPLE_WALLET_ENABLED==='true'&&origin.startsWith('https://')&&
    settings.team&&settings.type&&settings.cert&&settings.key&&settings.wwdr)
  return settings
}
export function entry(ua,query,fresh,enabled){
  if(/bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|Slackbot|Discordbot|LinkedIn|iMessage/i.test(ua))return 'manual'
  if(query.manual==='1')return 'manual'
  if(query.web==='1')return 'web'
  if(/iPhone|iPad|iPod/i.test(ua))return fresh&&enabled?'pass':'web'
  if(/Macintosh/i.test(ua))return fresh&&enabled?'ipad-pass':'ipad-web'
  return 'landing'
}

import {sign,digest,equal} from './tokens.js'
import {themes,number,esc} from '../public/js/theme.js'

// The registration secret is distinct from both the public QR and the signing key.
export const passAuth=serial=>digest('passkit:v1:'+serial)
export function authorized(header,serial){
  return typeof header==='string'&&equal(header,'ApplePass '+passAuth(serial))
}
const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(c=>parseInt(c,16)).join(', ')+')'
export function passJSON(shop,card,settings) {
  const {origin,team,type}=settings
  const [bg,ink]=themes[shop.theme]
  const token=sign(card.id),link=origin+'/c/'+token
  const ready=card.state==='reward_ready'
  const field=(key,label,value)=>({key,label,value})
  const backFields=[
    field('how','HOW IT WORKS','Show this QR to the staff after you pay.'),
    field('terms','TERMS',`Collect ${shop.goal} stamps for ${shop.reward_text}. Redeem at ${shop.name}. `+
      (shop.cooldown_minutes?'Allow '+shop.cooldown_minutes+' minutes between stamps.':'One stamp per eligible purchase.')),
    field('completed','CARDS COMPLETED',String(card.completed_count))
  ]
  if(shop.address)backFields.push(field('address','SHOP ADDRESS',shop.address))
  backFields.push({...field('live','YOUR CARD',link),attributedValue:'<a href="'+esc(link)+'">Open live card</a>'})
  const pass={
    formatVersion:1,serialNumber:card.id,passTypeIdentifier:type,teamIdentifier:team,
    description:shop.name+' loyalty card',organizationName:shop.name,logoText:shop.name,
    backgroundColor:rgb(bg),foregroundColor:rgb(ink),labelColor:rgb(ink),
    webServiceURL:origin+'/passkit',authenticationToken:passAuth(card.id),
    storeCard:{
      primaryFields:[{...field('stamps','STAMPS',card.stamps+' / '+shop.goal),
        changeMessage:card.stamps||card.card_number===1?"Stamp added. You're at %@":"New card. You're at %@"}],
      secondaryFields:[field('reward','REWARD',shop.reward_text)],
      auxiliaryFields:[field('card','CARD',number(card.card_number)),{
        ...field('status','STATUS',ready?'Reward unlocked: '+shop.reward_text:'Collecting'),changeMessage:'%@'
      }],backFields
    },
    barcodes:[{format:'PKBarcodeFormatQR',message:token,messageEncoding:'iso-8859-1',altText:card.id.slice(-6)}]
  }
  if(shop.lat!=null&&shop.lng!=null){
    pass.locations=[{latitude:shop.lat,longitude:shop.lng,relevantText:'Your card is ready. Show it at the counter.'}]
    pass.maxDistance=100
  }
  return pass
}

import {createHash,createPrivateKey,X509Certificate} from 'node:crypto'
import forge from 'node-forge'
import {zipSync} from 'fflate'
import {appleArtwork} from './images.js'

// Wallet requires a detached PKCS#7 signature over the exact manifest bytes.
function signature(manifest,settings) {
  const cert=new X509Certificate(settings.cert)
  const issuer=new X509Certificate(settings.wwdr)
  const key=createPrivateKey({key:settings.key,passphrase:settings.passphrase||undefined})
  if(!cert.checkPrivateKey(key)||!cert.verify(issuer.publicKey))throw Error('Certificate mismatch')
  for(const c of [cert,issuer]){
    if(Date.parse(c.validFrom)>Date.now()||Date.parse(c.validTo)<Date.now())throw Error('Certificate outside validity period')
  }
  const leaf=forge.pki.certificateFromPem(settings.cert)
  const uid=leaf.subject.getField({type:'0.9.2342.19200300.100.1.1'})?.value
  if(uid!==settings.type||leaf.subject.getField('OU')?.value!==settings.team)throw Error('Pass identity mismatch')
  const p7=forge.pkcs7.createSignedData()
  p7.content=forge.util.createBuffer(manifest.toString('binary'))
  p7.addCertificate(leaf)
  p7.addCertificate(settings.wwdr)
  const oids=forge.pki.oids
  p7.addSigner({
    key:key.export({type:'pkcs1',format:'pem'}).toString(),certificate:leaf,digestAlgorithm:oids.sha256,
    authenticatedAttributes:[{type:oids.contentType,value:oids.data},{type:oids.messageDigest},
      {type:oids.signingTime,value:new Date()}]
  })
  p7.sign({detached:true})
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(),'binary')
}

export async function signedPass(row,settings) {
  const files=await appleArtwork(row,row)
  files['pass.json']=Buffer.from(JSON.stringify(passJSON(row,row,settings)))
  // SHA-1 is required for individual files by the Wallet package format.
  const hashes=Object.fromEntries(Object.entries(files).map(([name,data])=>
    [name,createHash('sha1').update(data).digest('hex')]))
  files['manifest.json']=Buffer.from(JSON.stringify(hashes))
  files.signature=signature(files['manifest.json'],settings)
  return Buffer.from(zipSync(files,{level:0}))
}
export const passRow=(db,id)=>db.one(`SELECT c.*,s.name,s.logo_url,s.theme,s.goal,s.reward_text,
  s.cooldown_minutes,s.lat,s.lng,s.address FROM cards c JOIN shops s ON s.id=c.shop_id WHERE c.id=?`,[id])

