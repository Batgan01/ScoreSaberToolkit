import {buildPreviews} from './previews.mjs'
const siteBase='https://batgan01.github.io/ScoreSaberToolkit/'
import {starTimeline} from './timeline.mjs'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,renameSync,rmSync,readdirSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
process.chdir(import.meta.dirname)
const read=p=>readFileSync(p,'utf8')
const font='node_modules/@fontsource/inter/', zip='node_modules/fflate/'
const parts={
 css:read('style.css')+'\n'+read('compare.css')+read('detail.css'), script:'const siteBase='+JSON.stringify(siteBase)+';const english='+read('locales/en.json')+';\n'+read('i18n.js')+'\n;'+read('app.js')+'\n;'+read('timeline.mjs').replace('export function','function')+'\n;'+read('detail.js')+'\n;'+read('compare.js')+'\n;bindLanguage()',
 compare:read('compare.html')+read('detail.html'),library:read(zip+'umd/index.js'),
 licenses:[font,zip].map(p=>read(p+'LICENSE')).join('\n'),
 badge:readFileSync('badge.png','base64'),font:readFileSync(font+'files/inter-latin-700-normal.woff2','base64'),
 updateButton:'<button id="update" disabled title="Downloader로 Default 및 PPv3 갱신">↻ DB 갱신</button>'
}
const template=read('index.html')
const html=()=>template.replace(/@@(\w+)@@/g,(_,k)=>parts[k])
const viewer=html()
const dir='../dist/Database/'
parts.updateButton=''
const output='../docs/Data/'
mkdirSync(output,{recursive:true})
const manifest={current:{},history:[]}
function publish(path,content){
  const tmp=path+'.'+process.pid+'.tmp'
  try{
    writeFileSync(tmp,content)
    renameSync(tmp,path)
  }finally{rmSync(tmp,{force:true})}
}
let timeline,latest,baseline
for(const name of ['Default.json','PPv3.json',...readdirSync(dir).sort().filter(n=>/^PPv3_\d{8}_\d{6}_\d{7}(_\d+)?\.json$/.test(n))]){
  const id=name.slice(0,-5),realm=id.split('_')[0]
  const db=JSON.parse(read(dir+name))
  if(db.realm!==realm||db.schemaVersion!==1||!db.maps?.length||db.maps.length!==db.totalMaps||!Number.isFinite(Date.parse(db.updatedAt))) throw Error('Invalid DB: '+name)
  if(id===realm) manifest.current[id]=db.updatedAt
  else manifest.history.push({id,key:id})
  if(id==='Default') {baseline=db;timeline=starTimeline(db)}
  else if(id==='PPv3') latest=db
  else if(db.updatedAt<latest.updatedAt) timeline.add(db)
  publish(output+name+'.gz',gzipSync(JSON.stringify(db)))
}
timeline.add(latest)
buildPreviews('../docs/leaderboard',baseline,latest,timeline.result,siteBase)
const packed=gzipSync(JSON.stringify(timeline.result))
manifest.timeline=createHash('sha256').update(packed).digest('hex').slice(0,16)
publish(output+'History.json.gz',packed)
publish(output+'manifest.json',JSON.stringify(manifest,null,2)+'\n')
publish('../docs/index.html',html())
if(!process.argv.includes('--pages-only')) publish('../dist/ScoreSaberToolkit.html',viewer)
