/*
 * sw.js
 * Service worker: guarda os arquivos do GameFlow no aparelho, para ele abrir sem internet.
 * Os dados da pessoa NÃO passam por aqui (ficam no IndexedDB, veja js/storage.js).
 *
 * Todos os arquivos são guardados juntos, por versão: nunca se mistura um arquivo novo com um
 * antigo. O navegador só percebe que há versão nova quando ESTE arquivo muda; por isso
 * "node scripts/versao.js" atualiza as duas linhas abaixo (a publicação no GitHub faz isso sozinha).
 */

const VERSAO = "54b54ee201ff";
const ARQUIVOS = [
    "./",
    "manifest.webmanifest",
    "css/style.css",
    "fonts/sofia-sans-extra-condensed-latin.woff2",
    "fonts/sofia-sans-latin.woff2",
    "img/apple-touch-icon.png",
    "img/icone-192.png",
    "img/icone-512.png",
    "img/icone-mascara-512.png",
    "img/icone.svg",
    "js/app.js",
    "js/arrastar.js",
    "js/backup.js",
    "js/capas.js",
    "js/carrossel.js",
    "js/cores.js",
    "js/elementos.js",
    "js/escolha.js",
    "js/guia.js",
    "js/juntar.js",
    "js/pwa.js",
    "js/regras.js",
    "js/rotas.js",
    "js/seletor-cor.js",
    "js/storage.js",
    "js/tela-backup.js",
    "js/tela-dlcs.js",
    "js/tela-guia.js",
    "js/tela-jogos.js",
    "js/tela-trofeus.js",
    "js/trofeus.js"
];

// O mesmo endereço (usuario.github.io) pode ter outros projetos: o nome inclui a pasta deste,
// para nunca apagar o que é de outro
const PREFIXO = `gameflow ${self.registration.scope} `;
const CACHE = PREFIXO + VERSAO;

/*
 * Capas que vêm de outros sites e que eles não deixam copiar (js/capas.js): guarda as últimas, para
 * aparecerem sem internet. Passa de uma versão para outra do app.
 */
const CAPAS = `${PREFIXO}capas`;
const MAXIMO_DE_CAPAS = 60;

const INICIO = new URL("./", self.registration.scope).href;
const PAGINAS = [INICIO, `${INICIO}index.html`];
const GUARDADOS = new Set(ARQUIVOS.map((arquivo) => new URL(arquivo, INICIO).href));

// Se um arquivo falhar, a instalação inteira falha e a versão anterior continua valendo
self.addEventListener("install", (evento) => {
    evento.waitUntil(caches.open(CACHE).then((cache) => (
        cache.addAll(ARQUIVOS.map((arquivo) => new Request(arquivo, { cache: "reload" })))
    )));
});

self.addEventListener("activate", (evento) => {
    evento.waitUntil(caches.keys().then((nomes) => Promise.all(
        nomes.filter((nome) => nome.startsWith(PREFIXO) && nome !== CACHE && nome !== CAPAS).map((nome) => caches.delete(nome))
    )));
});

// A versão nova espera a pessoa clicar em "Atualizar" (js/pwa.js) ou fechar o app
self.addEventListener("message", (evento) => {
    if (evento.data === "ativar") self.skipWaiting();
});

self.addEventListener("fetch", (evento) => {
    if (evento.request.method !== "GET") return;
    const url = new URL(evento.request.url);
    const endereco = url.origin + url.pathname;
    const procurado = PAGINAS.includes(endereco) ? INICIO : endereco;
    if (url.origin !== self.location.origin && evento.request.destination === "image") {
        evento.respondWith(buscarCapa(evento));
        return;
    }
    if (!GUARDADOS.has(procurado)) return; // não é do app: segue normalmente pela internet

    evento.respondWith(caches.open(CACHE)
        .then((cache) => cache.match(procurado))
        .then((resposta) => resposta || fetch(evento.request)));
});

// Primeiro a internet, para uma imagem que falhou uma vez não ficar presa; sem ela, a guardada
async function buscarCapa(evento) {
    const cache = await caches.open(CAPAS);
    try {
        const resposta = await fetch(evento.request);
        // De outro site, a resposta costuma ser "opaca": não dá para saber mais nada sobre ela
        if (resposta.ok || resposta.type === "opaque") evento.waitUntil(guardarCapa(cache, evento.request, resposta.clone()));
        return resposta;
    } catch (erro) {
        const guardada = await cache.match(evento.request);
        if (guardada) return guardada;
        throw erro;
    }
}

async function guardarCapa(cache, pedido, resposta) {
    try {
        await cache.delete(pedido); // volta para o fim da fila
        await cache.put(pedido, resposta);
        const pedidos = await cache.keys();
        await Promise.all(pedidos.slice(0, Math.max(0, pedidos.length - MAXIMO_DE_CAPAS)).map((antigo) => cache.delete(antigo)));
    } catch {
        // Sem espaço: a capa só não aparece sem internet
    }
}
