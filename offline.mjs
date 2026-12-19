import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const assets = ['/', '/mark.svg', ...readdirSync('dist/assets').map((name) => '/assets/' + name)]
const version = createHash('sha256')
  .update(JSON.stringify(assets))
  .update(readFileSync('dist/index.html'))
  .update(readFileSync('dist/mark.svg'))
  .update(readFileSync('public/_headers'))
  .digest('hex')
  .slice(0, 16)
writeFileSync(
  'dist/sw.js',
  `
const cacheName='tandem-static-${version}'
const assets=${JSON.stringify(assets)}
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets.map(path=>new Request(path,{cache:'reload'})))))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith('tandem-static-')&&key!==cacheName)await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const request=event.request
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==self.location.origin||url.search||!assets.includes(url.pathname))return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    if(url.pathname==='/'){
      try{
        const response=await fetch(request)
        if(response.ok)return response
      }catch{}
    }
    return (await cache.match(url.pathname))||fetch(request)
  })())
})
`,
)
