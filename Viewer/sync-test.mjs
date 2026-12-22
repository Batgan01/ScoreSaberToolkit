import {chromium} from 'playwright-core'
import {copyFileSync,readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
process.chdir(import.meta.dirname)
const root=mkdtempSync('../obj/playlist-sync-')+'/'
const browser=await chromium.launch({channel:'chrome'})
try{
  const exe='ScoreSaberDownloader.exe',html='ScoreSaberToolkit.html'
  for(const name of [exe,html]) copyFileSync('../dist/'+name,root+name)
  mkdirSync(root+'Database')
  copyFileSync('../dist/Database/Default.json',root+'Database/Default.json')
  execFileSync(root+exe,[],{input:'6\n1\n0\n'})
  const page=await browser.newPage({locale:"ko-KR",offline:true})
  await page.goto(pathToFileURL(root+html).href)
  await page.click('#generatorTab')
  await page.waitForSelector('#status:has-text("DB")')
  await page.fill('[name=lo]','8.25')
  await page.click('#compareTab')
  const db=JSON.parse(readFileSync('../dist/Database/PPv3.json'))
  for(const n of [100,50]){
    db.maps=db.maps.slice(0,n)
    db.totalMaps=n
    db.updatedAt=new Date().toISOString()
    writeFileSync(root+'Database/PPv3.json',JSON.stringify(db))
    execFileSync(root+exe,[],{input:'0\n'})
    await page.waitForFunction(n=>document.querySelector('#status').textContent.includes('자동 · PPv3 · '+n+' 맵'),n,{timeout:10000})
    assert.equal(await page.inputValue('[name=lo]'),'8.25')
    const expected=db.maps.reduce((sum,m)=>sum+m.difficulties.filter(d=>d.status==='RANKED').length,0)
    assert.equal(await page.locator('#metrics b').first().textContent(),String(expected))
    console.log(await page.innerText('#status'))
  }
  mkdirSync(root+'Database/History')
  const ids=['PPv3_20261219_120000_0000000','PPv3_20261219_130000_0000000']
  for(const [i,id] of ids.entries()){
    db.updatedAt='2026-12-19T1'+(2+i)+':00:00.000Z'
    db.maps[0].difficulties.find(d=>d.status==='RANKED').stars+=1
    writeFileSync(root+'Database/History/'+id+'.json',JSON.stringify(db))
  }
  execFileSync(root+exe,[],{input:'0\n'})
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.click('#previous')
  await page.waitForFunction(()=>document.querySelector('#sources').textContent.includes('이력'))
  assert.equal(await page.inputValue('#sourceA'),ids[1])
  assert.equal(await page.locator('#metrics b').nth(2).innerText(),'1')
  await page.selectOption('#sourceB',ids[0])
  await page.waitForFunction(()=>document.querySelector('#sources').textContent.split('이력').length===3)
  await page.click('#swap')
  assert.equal(await page.locator('#metrics b').nth(1).innerText(),'1')
  console.log('History pair and swap passed')
  const publish=()=>execFileSync(root+exe,[],{input:'6\n2\n1\n6\n2\n2\n0\n',encoding:'utf8'})
  assert.equal(publish().split('Saved locally to').length,3)
  assert.equal(publish().split('Already in Shared.').length,3)
  // Advance Current so the published copy is now a historical choice.
  db.updatedAt=new Date(Date.now()+10000).toISOString()
  writeFileSync(root+'Database/PPv3.json',JSON.stringify(db))
  execFileSync(root+exe,[],{input:'0\n'})
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  const shared=page.locator('#sourceA option[value^=Shared_]')
  await shared.first().waitFor({state:'attached'})
  assert.equal(await shared.count(),1)
  const values=await page.locator('#sourceA option').evaluateAll(opts=>opts.map(o=>o.value))
  assert.deepEqual(values,['Default','PPv3',await shared.first().getAttribute('value'),ids[1],ids[0]])
  await page.click('#previous')
  assert.equal(await page.inputValue('#sourceA'),values[2])
  await page.selectOption('#sourceB',ids[1])
  await page.selectOption('#sourceA',await shared.first().getAttribute('value'))
  await page.selectOption('#sourceB',ids[1])
  await page.waitForFunction(()=>document.querySelector('#sources').textContent.includes('(Shared)'))
  assert.equal(await page.locator('#metrics b').nth(1).innerText(),'1')
  console.log('Shared export, deduplication and comparison passed')
  await page.click('#generatorTab')
  assert.equal(await page.inputValue('[name=lo]'),'8.25')
}finally{
  await browser.close()
  rmSync(root,{recursive:true})
}
