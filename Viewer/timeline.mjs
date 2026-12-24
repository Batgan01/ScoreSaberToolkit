export function starTimeline(baseline){
  const entries=Object.create(null),dates=[]
  function record(id,index,value){
    const row=entries[id]??={default:null,changes:[]}
    if(index<0) row.default=value
    else if(row.changes.at(-1)?.[1]!==value) row.changes.push([index,value])
  }
  let previous=new Set()
  function add(db,index=dates.length){
    if(index>=0) dates.push(db.updatedAt)
    const ranked=new Set()
    for(const m of db.maps) for(const d of m.difficulties){
      if(d.status!=='RANKED') continue
      ranked.add(d.leaderboardId)
      record(d.leaderboardId,index,d.stars)
    }
    if(index>=0){
      for(const id of previous) if(!ranked.has(id)) record(id,index,null)
      previous=ranked
    }
  }
  add(baseline,-1)
  return {add,result:{version:1,dates,entries}}
}
