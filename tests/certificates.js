import forge from 'node-forge'
// Throwaway test issuer and leaf. Neither is trusted by Apple or written to disk.
export function certificates(settings){
  function generate(subject,parent) {
    const keys=forge.pki.rsa.generateKeyPair(2048)
    const cert=forge.pki.createCertificate()
    cert.publicKey=keys.publicKey
    cert.serialNumber=parent?'02':'01'
    cert.validity.notBefore=new Date(Date.now()-60000)
    cert.validity.notAfter=new Date(Date.now()+3600000)
    cert.setSubject(subject)
    cert.setIssuer(parent?parent.cert.subject.attributes:subject)
    cert.setExtensions([{name:'basicConstraints',cA:!parent}])
    cert.sign(parent?.keys.privateKey||keys.privateKey,forge.md.sha256.create())
    return {cert,keys}
  }
  const ca=generate([{name:'commonName',value:'Temporary local issuer'}])
  const leaf=generate([{name:'commonName',value:'Local pass'},{shortName:'OU',value:settings.team},
    {type:'0.9.2342.19200300.100.1.1',value:settings.type}],ca)
  return {...settings,cert:forge.pki.certificateToPem(leaf.cert),
    key:forge.pki.privateKeyToPem(leaf.keys.privateKey),wwdr:forge.pki.certificateToPem(ca.cert)}
}
