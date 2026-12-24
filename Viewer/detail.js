let timelineVersion, timelineRequest, localIds=[]
const localReads=new Map(), songDialog=$('songDetail')
function detailSources(ids){
  localIds=ids
  if(!webViewer) timelineRequest=null
}
function acceptLocalSnapshot(id,payload){
  localReads.get(id)?.resolve(payload)
}
function readLocalStars(id){
  if(!localReads.has(id)){
    const request=Promise.withResolvers()
    localReads.set(id,request)
    loadLocal(id,Date.now(),()=>request.reject(Error(id)))
  }
  return localReads.get(id).promise.finally(()=>localReads.delete(id))
}
// Standalone copies have classic scripts instead of the Pages archive.
async function localTimeline(){
  const latest=databases.get('PPv3')
  const timeline=starTimeline(databases.get('Default')||{maps:[]})
  for(const id of [...localIds].reverse()){
    if(!id.startsWith('PPv3_')) continue
    const db=unpack(await readLocalStars(id))
    if(!latest||db.updatedAt<latest.updatedAt) timeline.add(db)
  }
  if(latest) timeline.add(latest)
  return timeline.result
}
function getTimeline(){
  if(!timelineRequest){
    const request=webViewer?webJson('History',timelineVersion):localTimeline()
    const cached=request.then(data=>{
      if(data.version!==1||!data.entries||!Array.isArray(data.dates)||
         webViewer&&data.dates.at(-1)!==databases.get('PPv3').updatedAt) throw Error('History mismatch')
      return data
    }).catch(error=>{
      if(timelineRequest===cached) timelineRequest=null
      throw error
    })
    timelineRequest=cached
  }
  return timelineRequest
}
document.addEventListener('databasechange',()=>{
  timelineRequest=null
  if(songDialog.open) songDialog.close()
})
function songLink(m,d){
  return button(m.songName,event=>{
    event.stopPropagation()
    openSong(m,d)
  },'songLink')
}
function changeItem(kind,m,d){
  const item=node('div')
  item.append(t(kind)+' · ',songLink(m,d),' · '+m.levelAuthorName+' · '+d.characteristic+' '+d.difficulty+' · '+d.stars+' ★')
  return item
}
$('songClose').onclick=()=>songDialog.close()
songDialog.onclick=e=>{
  if(e.target!==songDialog)return
  const r=songDialog.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) songDialog.close()
}
// Reuse recent images even when the CDN requires revalidation.
const recentArt=new Map()
function clearArt(){
  const image=$('art').firstElementChild
  if(image&&!image.complete) image.removeAttribute('src')
  $('art').replaceChildren()
}
function showCover(url){
  clearArt()
  const art=$('art')
  art.textContent='♪'
  if(!/^https:\/\//i.test(url))return
  if(recentArt.has(url)){
    const cached=recentArt.get(url)
    recentArt.delete(url)
    recentArt.set(url,cached)
    art.replaceChildren(cached)
    return
  }
  const image=new Image()
  image.onload=()=>{
    if(image.parentNode!==art)return
    recentArt.set(url,image)
    if(recentArt.size>12) recentArt.delete(recentArt.keys().next().value)
  }
  image.alt=''
  image.decoding='async'
  image.onerror=()=>{if(image.parentNode===art) art.textContent='♪'}
  image.src=url
  art.replaceChildren(image)
}
songDialog.onclose=()=>{
  if(songDialog.open)return
  if(webViewer&&location.href!==viewerUrl.href)history.replaceState(null,'',viewerUrl)
  clearArt()
  $('songLevels').replaceChildren()
  $('starGraph').replaceChildren()
  $('starLog').replaceChildren()
}
const starText=value=>value==null?'—':value.toFixed(2)
function starDelta(a,b){
  if(a==null||b==null)return node('span','—')
  const diff=b-a
  return node('span',(diff>0?'+':'')+diff.toFixed(2),diff>0?'up':diff<0?'down':'')
}
const shareLevel=$('shareLevel')
function selectLeaderboard(id,available){
  $('scoreLink').href='https://scoresaber.com/leaderboard/'+id
  shareLevel.textContent=t('링크 복사')
  shareLevel.hidden=!available
  const url=new URL('leaderboard/'+id+'.html',webViewer?viewerUrl:siteBase)
  if(timelineVersion)url.searchParams.set('v',timelineVersion)
  if(webViewer){
    const target=available?url:viewerUrl
    if(location.href!==target.href)history.replaceState(null,'',target)
  }
  if(!available)return
  shareLevel.onclick=async()=>{
    const action=shareLevel.onclick
    try{
      await navigator.clipboard.writeText(url.href)
      if(action===shareLevel.onclick)shareLevel.textContent=t('복사됨')
    }catch{window.prompt(t('링크 복사'),url.href)}
  }
}
function openSharedLevel(){
  const match=/^#leaderboard\/(\d+)$/.exec(location.hash)
  if(!match)return
  const id=Number(match[1])
  for(const realm of ['PPv3','Default']){
    const entry=databases.get(realm)?.entries.find(({d})=>d.leaderboardId===id)
    if(entry){openSong(entry.m,entry.d);return}
  }
  $('sources').textContent=t('난이도를 찾을 수 없습니다.')
}
async function openSong(m,d){
  $('songTitle').textContent=[m.songName,m.songSubName].filter(Boolean).join(' ')
  $('artist').textContent=m.songAuthorName
  $('mapper').textContent=m.levelAuthorName+' · '+m.bpm+' BPM · #'+m.key
  $('beatLink').href='https://beatsaver.com/maps/'+encodeURIComponent(m.key)
  shareLevel.hidden=true
  $('scoreLink').href='https://scoresaber.com/leaderboard/'+d.leaderboardId
  showCover(m.coverUrl)
  $('starGraph').textContent=t('이력 불러오는 중…')
  $('starTip').textContent=''
  $('starLog').replaceChildren()
  const levels=node('div')
  $('songLevels').replaceChildren(levels)
  songDialog.showModal()
  songDialog.scrollTop=0
  let data
  try{data=await getTimeline()}
  catch{
    if(levels.isConnected&&songDialog.open) $('starGraph').replaceChildren(t('이력 오류')+' ',button(t('다시 시도'),()=>openSong(m,d)))
    return
  }
  if(!levels.isConnected||!songDialog.open)return
  const multiple=new Set(m.difficulties.map(x=>x.characteristic)).size>1
  for(const level of m.difficulties){
    const id=level.leaderboardId,entry=data.entries[id]
    if(!entry&&level!==d)continue
    const a=entry?.default,b=entry?.changes.at(-1)?.[1]
    const row=button('',()=>{
      for(const el of levels.children) el.setAttribute('aria-pressed',el===row)
      selectLeaderboard(id,a!=null||b!=null)
      renderStars(data.dates,entry)
    },'songRow')
    row.append(node('span',(multiple?level.characteristic+' · ':'')+level.difficulty.replace('ExpertPlus','Expert+')),
      node('span',starText(a)),node('span',starText(b)),starDelta(a,b))
    row.setAttribute('aria-pressed',false)
    levels.append(row)
    if(level===d)row.click()
  }
}
function renderStars(dates,entry){
  const graph=$('starGraph'),log=$('starLog'),tip=$('starTip')
  const baseline=entry?.default,changes=entry?.changes||[]
  const date=i=>dates[i].slice(0,19).replace('T',' ')
  log.replaceChildren()
  log.scrollTop=0
  tip.textContent=''
  graph.textContent=t('기록 없음')
  // Each horizontal step represents a change, regardless of elapsed time.
  const points=[]
  if(baseline!=null) points.push({value:baseline,index:null})
  for(const [index,value] of changes){
    if(points.at(-1)?.value!==value) points.push({value,index})
  }
  if(!points.length)return
  const rating=v=>v==null?t('삭제'):starText(v)+' ★'
  const observed=p=>p.index==null?'Default · '+t('이전 버전'):date(p.index)+' UTC'
  for(let i=points.length-1;i>=0;i--){
    const p=points[i],prev=points[i-1]?.value
    const row=node('div',null,'starEvent')
    const before=p.index==null?'Default':i?rating(prev):t('최초 기록')
    const stamp=node('small',p.index==null?'':date(p.index).slice(5,10).replace('-','/'))
    stamp.title=observed(p)
    row.append(node('span',before),node('span',i?'→':''),node('b',rating(p.value)),
      starDelta(prev,p.value),stamp)
    if(p.index==null)row.classList.add('original')
    log.append(row)
  }

  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const width=Math.max(290,graph.clientWidth-16)
  svg.setAttribute('viewBox','0 0 '+width+' 170')
  svg.setAttribute('aria-label',t('난이도 변화')+(baseline==null?' · PPv3':' · Default → PPv3'))
  function draw(tag,attrs,label){
    const el=document.createElementNS(svg.namespaceURI,tag)
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
    if(label!=null)el.textContent=label
    svg.append(el)
    return el
  }
  const last=points.length-1,step=(width-76)/(last||1)
  const x=i=>last?38+i*step:width/2
  const values=points.map(p=>p.value).filter(Number.isFinite)
  const min=Math.min(...values),max=Math.max(...values)
  const y=v=>v==null?130:max===min?84:130-92*(v-min)/(max-min)
  const purple='#c1adff',mint='#79efce',rose='#ff92a9',gray='#a4a8c0'
  function label(cx,cy,text,fill,size){
    draw('text',{x:cx,y:cy,fill,'text-anchor':'middle','font-size':size,'font-weight':700,
      stroke:'#11131e','stroke-width':4,'paint-order':'stroke'},text)
  }
  for(const h of [38,84,130])draw('path',{d:'M12 '+h+'H'+(width-24),stroke:'#292b3c'})
  const colors=points.map(({value,index},i)=>{
    const prev=points[i-1]?.value
    if(index==null)return purple
    if(value==null)return gray
    if(prev==null||value===prev)return '#f1f2fa'
    return value>prev?mint:rose
  })
  for(let i=1;i<=last;i++){
    const a=points[i-1].value,b=points[i].value
    if(a!=null&&b!=null)draw('line',{x1:x(i-1),y1:y(a),x2:x(i),y2:y(b),stroke:colors[i],'stroke-width':2.5})
  }
  const stride=Math.ceil(72/step)
  const hasLabel=i=>i===last||i===0||i%stride===0&&x(last)-x(i)>=72
  points.forEach(({value},i)=>{
    const cx=x(i),cy=y(value)
    if(i===last)draw('circle',{cx,cy,r:10,fill:colors[i],opacity:.18})
    draw('circle',{cx,cy,r:i===last?5:3.8,fill:colors[i],stroke:'#11131e','stroke-width':1.5})
    if(hasLabel(i))
      label(cx,cy-14,rating(value),colors[i],14)
  })
  if(last&&baseline!=null)label(x(0),158,'Default',purple,12)
  label(x(last),158,changes.length?t('현재'):'Default',gray,12)
  const cursor=draw('path',{d:'M0 30V140',stroke:'#ffffff66',visibility:'hidden','pointer-events':'none'})
  const popup=draw('g',{class:'starPopup',visibility:'hidden','pointer-events':'none'})
  const bubble=draw('rect',{width:66,height:22,rx:3,fill:'#000','fill-opacity':.72})
  const text=draw('text',{'text-anchor':'middle','font-size':12,fill:'#fff',x:33,y:15})
  popup.append(bubble,text)
  let hovered=-1
  const reset=()=>{
    hovered=-1
    popup.setAttribute('visibility','hidden')
    cursor.setAttribute('visibility','hidden')
    tip.textContent=(changes.length?'PPv3':'Default')+' · '+rating(points[last].value)
  }
  svg.onpointermove=e=>{
    const box=svg.getBoundingClientRect(),pos=(e.clientX-box.left)*width/box.width
    const i=Math.min(last,Math.max(0,Math.round((pos-38)/step)))
    if(hovered===i)return
    hovered=i
    popup.setAttribute('visibility',hasLabel(i)?'hidden':'visible')
    if(!hasLabel(i)){
      const cy=y(points[i].value)
      const left=Math.max(1,Math.min(width-67,x(i)-33))
      popup.setAttribute('transform','translate('+left+' '+(cy-32)+')')
      text.textContent=rating(points[i].value)
    }
    cursor.setAttribute('transform','translate('+x(i)+' 0)')
    cursor.setAttribute('visibility','visible')
    tip.textContent=observed(points[i])+' · '+rating(points[i].value)
  }
  svg.onpointerleave=reset
  reset()
  graph.replaceChildren(svg)
}
