import {readFileSync,writeFileSync,readdirSync,existsSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
process.chdir(import.meta.dirname)
const read=p=>readFileSync(p,'utf8')
const font='node_modules/@fontsource/inter/', zip='node_modules/fflate/'
const parts={
 css:read('style.css')+'\n'+read('compare.css'), script:'const english='+read('locales/en.json')+';\n'+read('i18n.js')+'\n;'+read('app.js')+'\n;'+read('compare.js')+'\n;bindLanguage()',
 compare:read('compare.html'),library:read(zip+'umd/index.js'),
 licenses:[font,zip].map(p=>read(p+'LICENSE')).join('\n'),
 badge:readFileSync('badge.png','base64'),font:readFileSync(font+'files/inter-latin-700-normal.woff2','base64'),
 updateButton:'<button id="update" disabled title="Downloader로 Default 및 PPv3 갱신">↻ DB 갱신</button>',
 data:''
}
const template=read('index.html')
const html=()=>template.replace(/@@(\w+)@@/g,(_,k)=>parts[k])
writeFileSync('../dist/ScoreSaberToolkit.html',html())
const dir='../dist/Database/', shared=dir+'Shared/'
const pack=db=>gzipSync(JSON.stringify(db)).toString('base64')
const stamp=utc=>utc.slice(0,19)+utc.slice(19).replace(/[.Z]/g,'').padEnd(7,'0')
parts.updateButton=''
function buildLite(output,includeLocal=false){
  const lite={current:{},history:[]}
  const seen=new Set()
  function include(path,realm,current){
    if(!existsSync(path))return
    const db=JSON.parse(read(path))
    if(db.realm!==realm||db.schemaVersion!==1||!db.maps?.length||db.maps.length!==db.totalMaps||!Number.isFinite(Date.parse(db.updatedAt))) throw Error('Invalid DB: '+path)
    const key=realm+stamp(db.updatedAt)
    if(seen.has(key))return
    seen.add(key)
    const entry={updatedAt:db.updatedAt,payload:pack(db)}
    const previous=lite.current[realm]
    if(current&&(!previous||stamp(entry.updatedAt)>stamp(previous.updatedAt))){
      lite.current[realm]=entry
      if(previous)lite.history.push({...previous,realm})
    }else lite.history.push({...entry,realm})
  }
  if(includeLocal)for(const realm of ['Default','PPv3'])include(dir+realm+'.json',realm,true)
  include(shared+'Default.json','Default',true)
  for(const folder of includeLocal?[shared,dir+'History/']:[shared]){
    if(existsSync(folder))for(const name of readdirSync(folder).sort()){
      if(/^PPv3_\d{8}_\d{6}_\d{7}(_\d+)?\.json$/.test(name))include(folder+name,'PPv3',folder===shared)
    }
  }
  if(!lite.current.Default||!lite.current.PPv3)throw Error('Missing Default or PPv3 database')
  console.log(output,lite.current.Default.updatedAt,lite.current.PPv3.updatedAt,lite.history.length,'historical snapshots')
  parts.data=JSON.stringify(lite)
  writeFileSync(output,html())
}
mkdirSync('../docs',{recursive:true})
buildLite('../docs/index.html')
if(!process.argv.includes('--pages-only')){
  mkdirSync('../Lite',{recursive:true})
  buildLite('../Lite/ScoreSaberToolkit.html',true)
}
