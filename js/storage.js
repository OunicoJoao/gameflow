/*
 * storage.js
 * Única porta para os dados salvos (docs/SPEC.md, seção 6). Usa o IndexedDB, e não o localStorage,
 * porque o GameFlow divide o endereço com outros projetos e o espaço do localStorage é um só.
 *
 * Todas as funções devolvem promessas, que falham se o navegador não conseguir ler ou gravar.
 */

/* exported Armazenamento */
const Armazenamento = (function () {
    "use strict";

    const BANCO = "gameflow";
    const VERSAO = 1;
    const JOGOS = "jogos";
    const IMAGENS = "imagens";
    const CONFIG = "config";

    let conexao = null;
    const canal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(BANCO);

    function abrir() {
        conexao ??= new Promise((resolver, rejeitar) => {
            const pedido = indexedDB.open(BANCO, VERSAO);
            pedido.onupgradeneeded = () => {
                const banco = pedido.result;
                banco.createObjectStore(JOGOS, { keyPath: "id" });
                banco.createObjectStore(IMAGENS, { keyPath: "id" });
                banco.createObjectStore(CONFIG, { keyPath: "chave" });
            };
            pedido.onsuccess = () => {
                const banco = pedido.result;
                // Outra aba com uma versão mais nova do app precisa atualizar o banco
                banco.onversionchange = () => {
                    banco.close();
                    conexao = null;
                };
                banco.onclose = () => {
                    conexao = null;
                };
                resolver(banco);
            };
            pedido.onerror = () => rejeitar(pedido.error);
        }).catch((erro) => {
            conexao = null; // permite tentar de novo
            throw erro;
        });
        return conexao;
    }

    // Faz uma operação e só termina quando ela estiver mesmo gravada. Ou tudo é gravado, ou nada.
    async function operar(colecoes, modo, acao) {
        const banco = await abrir();
        return new Promise((resolver, rejeitar) => {
            const transacao = banco.transaction(colecoes, modo);
            const pedido = acao(transacao);
            transacao.oncomplete = () => resolver(pedido?.result);
            transacao.onerror = () => rejeitar(transacao.error);
            transacao.onabort = () => rejeitar(transacao.error ?? new Error("Gravação cancelada"));
        });
    }

    function avisarOutrasAbas() {
        canal?.postMessage("mudou");
    }

    // ---------- Jogos ----------

    // Devolve os jogos como foram gravados; quem usa confere com Regras.normalizarJogo
    function carregarJogos() {
        return operar(JOGOS, "readonly", (transacao) => transacao.objectStore(JOGOS).getAll());
    }

    // imagem: { id, blob } quando a capa é nova; vai junto com o jogo, na mesma gravação
    async function salvarJogo(jogo, imagem = null) {
        await operar([JOGOS, IMAGENS], "readwrite", (transacao) => {
            if (imagem) transacao.objectStore(IMAGENS).put(imagem);
            transacao.objectStore(JOGOS).put(jogo);
        });
        avisarOutrasAbas();
    }

    // A imagem da capa fica até o app ser aberto de novo, porque a exclusão pode ser desfeita
    async function excluirJogo(id) {
        await operar(JOGOS, "readwrite", (transacao) => {
            transacao.objectStore(JOGOS).delete(id);
        });
        avisarOutrasAbas();
    }

    // Muitas mudanças de uma vez (importar um backup): ou todas são gravadas, ou nenhuma
    async function gravarPlano({ salvar, excluir = [], imagens = [], config = [] }) {
        await operar([JOGOS, IMAGENS, CONFIG], "readwrite", (transacao) => {
            imagens.forEach((imagem) => transacao.objectStore(IMAGENS).put(imagem));
            salvar.forEach((jogo) => transacao.objectStore(JOGOS).put(jogo));
            excluir.forEach((id) => transacao.objectStore(JOGOS).delete(id));
            config.forEach((item) => transacao.objectStore(CONFIG).put(item));
        });
        avisarOutrasAbas();
    }

    // ---------- Configurações ----------

    async function lerConfig(chave) {
        const registro = await operar(CONFIG, "readonly", (transacao) => transacao.objectStore(CONFIG).get(chave));
        return registro?.valor ?? null;
    }

    function salvarConfig(chave, valor) {
        return operar(CONFIG, "readwrite", (transacao) => {
            transacao.objectStore(CONFIG).put({ chave, valor });
        });
    }

    // ---------- Imagens ----------

    async function lerImagem(id) {
        const registro = await operar(IMAGENS, "readonly", (transacao) => transacao.objectStore(IMAGENS).get(id));
        return registro?.blob ?? null;
    }

    // Apaga as imagens que nenhum jogo usa. Só deve ser chamada ao abrir o app.
    function limparImagens() {
        return operar([JOGOS, IMAGENS], "readwrite", (transacao) => {
            const imagens = transacao.objectStore(IMAGENS);
            transacao.objectStore(JOGOS).getAll().onsuccess = (evento) => {
                const emUso = new Set(evento.target.result.map((jogo) => jogo.capa?.imagem));
                imagens.getAllKeys().onsuccess = (chaves) => {
                    chaves.target.result.filter((id) => !emUso.has(id)).forEach((id) => imagens.delete(id));
                };
            };
        });
    }

    // ---------- Outras abas e proteção ----------

    function aoMudarEmOutraAba(acao) {
        canal?.addEventListener("message", acao);
    }

    // Pede ao navegador para não apagar os dados quando faltar espaço no aparelho
    function proteger() {
        navigator.storage?.persist?.().catch(() => {});
    }

    return Object.freeze({
        carregarJogos,
        salvarJogo,
        excluirJogo,
        gravarPlano,
        lerConfig,
        salvarConfig,
        lerImagem,
        limparImagens,
        aoMudarEmOutraAba,
        proteger
    });
})();
