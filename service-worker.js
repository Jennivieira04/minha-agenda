const CACHE = "minha-agenda-static-v1";
const ARQUIVOS = [
    "./index.html",
    "./style.css",
    "./script.js",
    "./manifest.json",
    "./icon-192.png",
    "./icon-512.png"
];

const urls = new Set(ARQUIVOS.map(arquivo =>
    new URL(arquivo, self.registration.scope).href
));

self.addEventListener("install", evento => {
    evento.waitUntil(
        caches.open(CACHE).then(cache => cache.addAll(ARQUIVOS))
    );
});

self.addEventListener("activate", evento => {
    evento.waitUntil(
        caches.keys().then(chaves =>
            Promise.all(chaves.filter(chave =>
                chave.startsWith("minha-agenda-static-") && chave !== CACHE
            ).map(chave => caches.delete(chave)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", evento => {
    const pedido = evento.request;
    if (pedido.method !== "GET") return;

    const url = new URL(pedido.url);
    if (url.origin !== self.location.origin) return;

    const navegacao = pedido.mode === "navigate" &&
        (url.pathname === new URL("./", self.registration.scope).pathname ||
         url.pathname === new URL("./index.html", self.registration.scope).pathname);

    if (!navegacao && !urls.has(url.href)) return;

    const chave = navegacao
        ? new URL("./index.html", self.registration.scope).href
        : pedido;

    evento.respondWith(
        fetch(pedido).then(async resposta => {
            if (!resposta.ok) throw new Error("Falha de rede");
            const cache = await caches.open(CACHE);
            await cache.put(chave, resposta.clone());
            return resposta;
        }).catch(async () => {
            const salvo = await caches.match(chave, { cacheName: CACHE });
            return salvo || Response.error();
        })
    );
});
