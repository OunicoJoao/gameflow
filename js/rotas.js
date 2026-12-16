/*
 * rotas.js
 * Os endereços do app, depois do # (docs/SPEC.md, seção 4). Cada tela tem o seu, então o botão
 * voltar do navegador e do celular funciona, e recarregar a página volta para a mesma tela.
 */

/* exported Rotas */
const Rotas = (function () {
    "use strict";

    const TELA = Object.freeze({
        INICIO: "inicio",
        TODOS: "todos",
        NOVO: "novo",
        JOGO: "jogo",
        TROFEUS: "trofeus",
        DLCS: "dlcs",
        NOVA_DLC: "nova-dlc",
        EDITAR: "editar"
    });

    function ler(hash) {
        const [parte, id, acao, ...resto] = String(hash ?? "").replace(/^#?\/?/, "").split("/").filter(Boolean);
        if (parte === "todos" && !id) return { tela: TELA.TODOS };
        if (parte === "novo" && !id) return { tela: TELA.NOVO };
        if (parte === "jogo" && id && resto.length === 0) {
            if (!acao) return { tela: TELA.JOGO, id: decodificar(id) };
            if (acao === "trofeus") return { tela: TELA.TROFEUS, id: decodificar(id) };
            if (acao === "dlcs") return { tela: TELA.DLCS, id: decodificar(id) };
            if (acao === "nova-dlc") return { tela: TELA.NOVA_DLC, id: decodificar(id) };
            if (acao === "editar") return { tela: TELA.EDITAR, id: decodificar(id) };
        }
        return { tela: TELA.INICIO };
    }

    // Um % solto no endereço faria o decodeURIComponent falhar
    function decodificar(id) {
        try {
            return decodeURIComponent(id);
        } catch {
            return id;
        }
    }

    function criar({ tela, id }) {
        if (tela === TELA.TODOS) return "#/todos";
        if (tela === TELA.NOVO) return "#/novo";
        if (tela === TELA.JOGO) return `#/jogo/${encodeURIComponent(id)}`;
        if (tela === TELA.TROFEUS) return `#/jogo/${encodeURIComponent(id)}/trofeus`;
        if (tela === TELA.DLCS) return `#/jogo/${encodeURIComponent(id)}/dlcs`;
        if (tela === TELA.NOVA_DLC) return `#/jogo/${encodeURIComponent(id)}/nova-dlc`;
        if (tela === TELA.EDITAR) return `#/jogo/${encodeURIComponent(id)}/editar`;
        return "#/";
    }

    return Object.freeze({ TELA, ler, criar });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Rotas;
}
