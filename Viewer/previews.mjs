import {mkdirSync,writeFileSync} from 'node:fs'

const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const fmt=n=>n==null?'Removed':n.toFixed(2)
export function preview(m,d,entry,base){
  const id=d.leaderboardId
  if(!Number.isSafeInteger(id)||id<=0) throw Error('Invalid leaderboard ID')
  const a=entry.default,b=entry.changes.at(-1)?.[1]??null
  const delta=a==null||b==null?0:Number((b-a).toFixed(2))
  const accent=b==null?'#9ca3af':a==null?'#60a5fa':delta>0?'#43b581':delta<0?'#ed4245':'#9ca3af'
  const change=b==null?fmt(a)+' ★ → Removed':a==null?'New · '+fmt(b)+' ★':
    (delta>0?'▲':delta<0?'▼':'◆')+' '+fmt(a)+' ★ → '+fmt(b)+' ★  ('+(delta>0?'+':'')+fmt(delta)+')'
  const mode=d.characteristic==='Standard'?'':d.characteristic+' '
  const title=m.songName+' ['+mode+d.difficulty.replace('ExpertPlus','Expert+')+']'
  const values=[...(a==null?[]:[a]),...entry.changes.map(c=>c[1])].map(fmt).filter((v,i,list)=>!i||list[i-1]!==v)
  const trail=values.length>6?[values[0],'…',...values.slice(-4)]:values
  const credits=[m.songAuthorName&&'by '+m.songAuthorName,
    m.levelAuthorName&&'mapped by '+m.levelAuthorName].filter(Boolean).join('\n')
  const history=trail.length>2?'Difficulty History\n'+trail.join(' → '):''
  const description=[change,credits,history].filter(Boolean).join('\n\n')
  const meta={'og:type':'website','og:title':title,
    'og:description':description,'og:url':base+'leaderboard/'+id+'.html'}
  if(/^https:\/\//i.test(m.coverUrl)){
    meta['og:image']=m.coverUrl
    meta['og:image:alt']=m.songName+' cover'
  }
  const target='../index.html#leaderboard/'+id
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${escape(title)}</title>
<meta name="theme-color" content="${accent}">
<meta name="twitter:card" content="summary">
${Object.entries(meta).map(([key,value])=>'<meta property="'+key+'" content="'+escape(value)+'">').join('\n')}
</head><body><a href="${target}">${escape(title)}</a>
<script>location.replace("${target}")</script></body></html>`
}
export function buildPreviews(folder,baseline,latest,timeline,base){
  mkdirSync(folder,{recursive:true})
  const seen=new Set()
  for(const db of [latest,baseline])for(const m of db.maps)for(const d of m.difficulties){
    const id=d.leaderboardId
    if(d.status!=='RANKED'||seen.has(id))continue
    const html=preview(m,d,timeline.entries[id],base)
    writeFileSync(folder+'/'+id+'.html',html)
    seen.add(id)
  }
}
