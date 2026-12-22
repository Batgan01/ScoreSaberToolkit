'use strict'
const languageKey='scoresaber-viewer.language'
let language=navigator.language.toLowerCase().startsWith('ko')?'ko':'en'
try{
  const saved=localStorage.getItem(languageKey)
  if(['ko','en'].includes(saved)) language=saved
}catch{}
function t(key,...args){
  const message=language==='en'?(english[key]??key):key
  return message.replace(/\{(\d+)\}/g,(_,i)=>args[i])
}
// Capture only the UI built before DB loading, never song data or user input.
function bindLanguage(){
  const bindings=[]
  for(const el of document.body.querySelectorAll(':not(script):not(style)')){
    for(const child of el.childNodes){
      if(child.nodeType!==Node.TEXT_NODE) continue
      const original=child.data,key=original.trim()
      if(Object.hasOwn(english,key)) bindings.push(()=>child.data=original.replace(key,t(key)))
    }
    for(const attr of ['title','placeholder','aria-label']){
      const key=el.getAttribute(attr)
      if(!key||(el.id==='compareTitle'&&attr==='placeholder')) continue
      if(attr==='aria-label'&&/ (최소|최대)$/.test(key)){
        bindings.push(()=>el.setAttribute(attr,t(key.slice(0,-3))+' '+t(key.slice(-2))))
        continue
      }
      if(Object.hasOwn(english,key)) bindings.push(()=>el.setAttribute(attr,t(key)))
    }
  }
  const buttons=document.querySelectorAll('#language button')
  function update(){
    document.documentElement.lang=language
    for(const b of buttons) b.setAttribute('aria-pressed',b.dataset.lang===language)
    for(const apply of bindings) apply()
    document.dispatchEvent(new Event('languagechange'))
  }
  for(const b of buttons) b.onclick=()=>{
    language=b.dataset.lang
    try{localStorage.setItem(languageKey,language)}catch{}
    update()
  }
  update()
}
