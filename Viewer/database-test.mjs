import {chromium} from 'playwright-core'
import {copyFileSync,readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
process.chdir(import.meta.dirname)
const root=mkdtempSync(join(tmpdir(),'toolkit-db-'))+'/'
const browser=await chromium.launch({channel:'chrome'})
try{
  const html='ScoreSaberToolkit.html',exe='ScoreSaberDownloader.exe'
  const page=await browser.newPage({offline:true,locale:'en-US'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(7000)
  copyFileSync('../Lite/'+html,root+'Lite.html')
  await page.goto(pathToFileURL(root+'Lite.html').href)
  await page.waitForSelector('#results tr')
  assert.equal(await page.locator('#update').count(),0)
  assert(await page.isVisible('#load'))
  const ids=await page.locator('#sourceA option').evaluateAll(opts=>opts.slice(2).map(o=>o.value))
  for(const id of ids){
    await page.selectOption('#sourceA',id)
    await page.waitForSelector('#results tr')
    assert.match(await page.innerText('#sources'),/Built-in/)
  }
  console.log('Standalone Lite: '+ids.length+' historical versions')
  for(const file of [html,exe]) copyFileSync('../dist/'+file,root+file)
  mkdirSync(root+'Database/Shared',{recursive:true})
  const url=pathToFileURL(root+html).href
  function write(realm,shared,day){
    const db=JSON.parse(readFileSync('../dist/Database/'+realm+'.json'))
    db.updatedAt='2026-01-0'+day+'T00:00:00.000Z'
    db.maps=db.maps.slice(0,day*10)
    db.totalMaps=db.maps.length
    const name=shared&&realm==='PPv3'?'PPv3_2026010'+day+'_000000_0000000':realm
    writeFileSync(root+'Database/'+(shared?'Shared/':'')+name+'.json',JSON.stringify(db))
  }
  async function check(expected){
    execFileSync(root+exe,[],{input:'0\n'})
    await page.goto(url)
    await page.waitForFunction(want=>['Default','PPv3'].every((realm,i)=>databases.get(realm)?.totalMaps===want[i]),expected)
    assert(await page.isVisible('#update'))
    assert.equal(await page.locator('#snapshot').textContent(),'')
    console.log(await page.innerText('#sources'))
  }
  write('Default',true,2)
  write('PPv3',true,2)
  await check([20,20])
  write('Default',false,1)
  write('PPv3',false,3)
  await check([20,30])
  write('Default',false,4)
  write('PPv3',true,4)
  await check([40,40])
  await page.waitForSelector('#sourceA option[value^=Local_]',{state:'attached'})
  await page.click('#previous')
  assert.match(await page.innerText('#sources'),/2026-01-03/)
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  rmSync(root,{recursive:true})
}
