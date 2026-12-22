import {readFileSync,writeFileSync,renameSync,rmSync,readdirSync,mkdirSync} from 'node:fs'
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
const viewer=html()
const dir='../dist/Database/'
const pack=db=>gzipSync(JSON.stringify(db)).toString('base64')
parts.updateButton=''
function buildLite(){
  const lite={current:{},history:[]}
  function snapshot(name,realm){
    const db=JSON.parse(read(dir+name))
    if(db.realm!==realm||db.schemaVersion!==1||!db.maps?.length||db.maps.length!==db.totalMaps||!Number.isFinite(Date.parse(db.updatedAt))) throw Error('Invalid DB: '+name)
    return {updatedAt:db.updatedAt,payload:pack(db)}
  }
  for(const realm of ['Default','PPv3'])lite.current[realm]=snapshot(realm+'.json',realm)
  for(const name of readdirSync(dir).sort()){
    if(/^PPv3_\d{8}_\d{6}_\d{7}(_\d+)?\.json$/.test(name))
      lite.history.push({id:name.slice(0,-5),realm:'PPv3',...snapshot(name,'PPv3')})
  }
  console.log('Lite + Pages',lite.current.Default.updatedAt,lite.current.PPv3.updatedAt,lite.history.length,'historical snapshots')
  parts.data=JSON.stringify(lite)
  return html()
}
mkdirSync('../docs',{recursive:true})
const standalone=buildLite()
function publish(path,content){
  const tmp=path+'.'+process.pid+'.tmp'
  try{
    writeFileSync(tmp,content)
    renameSync(tmp,path)
  }finally{rmSync(tmp,{force:true})}
}
publish('../dist/ScoreSaberToolkit.html',viewer)
publish('../docs/index.html',standalone)
if(!process.argv.includes('--pages-only')){
  mkdirSync('../Lite',{recursive:true})
  publish('../Lite/ScoreSaberToolkit.html',standalone)
}
