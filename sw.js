// SkyNav service worker — เก็บตัวแอปและแผนที่ไว้ใช้ตอนไม่มีอินเทอร์เน็ต
// วางไฟล์นี้ไว้โฟลเดอร์เดียวกับ index.html
const SHELL = 'skynav-shell', TILES = 'skynav-tiles';
const TILE_HOST = /(^|\.)(arcgisonline\.com|opentopomap\.org|tiles\.openaip\.net)$/;
const noCors = new Set();   // โฮสต์ที่ไม่รองรับ CORS (จำไว้จะได้ไม่ลองซ้ำ)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// OpenTopoMap มีหลายซับโดเมน (a/b/c) ให้ใช้คีย์เดียวกันในแคช
const tileKey = url => url.replace(/^https:\/\/[abc]\.tile\.opentopomap\.org\//, 'https://tile.opentopomap.org/');

async function tile(req){
  const cache = await caches.open(TILES), key = tileKey(req.url);
  const hit = await cache.match(key);
  if(hit) return hit;
  const host = new URL(req.url).hostname;
  let res;
  try{
    if(!noCors.has(host)){
      try{ res = await fetch(req.url, {mode:'cors', credentials:'omit'}); }
      catch(e){ if(self.navigator.onLine) noCors.add(host); else throw e; }
    }
    if(!res) res = await fetch(req.url, {mode:'no-cors', credentials:'omit'});
  }catch{
    return new Response('', {status:504, statusText:'offline'});
  }
  if(res.ok || res.type === 'opaque') cache.put(key, res.clone()).catch(() => {});
  return res;
}

// ไฟล์ไลบรารี: ใช้จากแคชก่อน
async function shell(req){
  const cache = await caches.open(SHELL), hit = await cache.match(req);
  if(hit) return hit;
  const res = await fetch(req);
  if(res.ok) cache.put(req, res.clone()).catch(() => {});
  return res;
}

// หน้าแอป: ลองเน็ตก่อน (อัปเดตได้) ถ้าช้าเกิน 3 วิ หรือออฟไลน์ ใช้ตัวที่เก็บไว้
async function page(req){
  const cache = await caches.open(SHELL);
  const net = fetch(req, {cache: 'no-cache'}).then(res => { if(res.ok) cache.put(req, res.clone()).catch(() => {}); return res; });
  const cached = await cache.match(req, {ignoreSearch:true});
  if(!cached) return net.catch(() => new Response('ออฟไลน์ และยังไม่มีแอปเก็บไว้ในเครื่อง',
    {status:503, headers:{'Content-Type':'text/plain; charset=utf-8'}}));
  return Promise.race([net, new Promise(r => setTimeout(() => r(cached), 3000))]).catch(() => cached);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(req.mode === 'navigate') return e.respondWith(page(req));
  if(TILE_HOST.test(url.hostname)) return e.respondWith(tile(req));
  if(url.hostname === 'unpkg.com') return e.respondWith(shell(req));
});
