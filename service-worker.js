const CACHE = "minha-agenda-static-v2";
const BASE = new URL("./", self.registration.scope);
const SDK = "https://www.gstatic.com/firebasejs/12.11.0/";
const ARQUIVOS = [
    "./index.html", "./style.css?v=2", "./script.js?v=2", "./sync.js?v=2",
    "./manifest.json", "./icon-192.png", "./icon-512.png",
    SDK+"firebase-app-compat.js", SDK+"firebase-auth-compat.js", SDK+"firebase-firestore-compat.js"
].map(a=>new URL(a,BASE).href);
const urls = new Set(ARQUIVOS);
self.addEventListener("install", e => {
    // Não ativa a atualização se algum arquivo necessário para abrir offline falhar.
    e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ARQUIVOS)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate", e => {
    e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>
        k.startsWith("minha-agenda-static-") && k!==CACHE).map(k=>caches.delete(k))))
        .then(()=>self.clients.claim()));
});
self.addEventListener("fetch", e => {
    if(e.request.method!=="GET") return;
    const url=new URL(e.request.url);
    const navegacao=e.request.mode==="navigate" && url.origin===BASE.origin &&
        (url.pathname===BASE.pathname || url.pathname===new URL("./index.html",BASE).pathname);
    // Nunca coloca requisições privadas do Authentication ou Firestore no cache HTTP.
    if(!navegacao && !urls.has(url.href)) return;
    const chave=navegacao?new URL("./index.html",BASE).href:url.href;
    e.respondWith((async()=>{
        const cache=await caches.open(CACHE);
        if(!navegacao) {
            const salvo=await cache.match(chave);
            if(salvo) return salvo;
        }
        try {
            const r=await fetch(e.request);
            if(!r.ok) throw Error("Rede");
            await cache.put(chave,r.clone());
            return r;
        } catch(e) { return await cache.match(chave) || Response.error(); }
    })());
});
