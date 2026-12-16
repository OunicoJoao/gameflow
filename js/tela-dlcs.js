/*
 * tela-dlcs.js
 * As DLCs de um jogo nos três lugares em que aparecem: a aba DLCs (celular), a lateral do jogo
 * (computador) e a tela inicial. Cada uma leva à página da DLC, que é a mesma tela do jogo.
 */

/* global Regras, Guia, Rotas, Elementos */
/* exported TelaDlcs */
const TelaDlcs = (function () {
    "use strict";

    const { criar: criarElemento, criarIcone, escreverNome, pintar, acertarFilhos, criarMemoria } = Elementos;

    const $ = (id) => document.getElementById(id);

    // criarCapa(jogo): o elemento da capa
    function criar({ criarCapa }) {
        // Uma memória para cada lugar: a mesma DLC tem um elemento em cada um
        const cartoes = criarMemoria();
        const linhas = criarMemoria();
        const botoes = criarMemoria();

        function criarLink(dlc, classe) {
            const link = criarElemento("a", classe);
            link.href = Rotas.criar({ tela: Rotas.TELA.JOGO, id: dlc.id });
            return link;
        }

        function criarCartao(dlc) {
            const { porcentagem, texto } = Regras.progresso(dlc);
            const { rotulo, texto: passo } = Guia.resumo(dlc);
            const link = criarLink(dlc, "cartao-dlc");
            pintar(link, dlc.cor);
            const textos = criarElemento("span", "cartao-dlc-textos");
            const nome = criarElemento("strong", "titulo");
            escreverNome(nome, dlc.nome);
            const progresso = criarElemento("span", "cartao-dlc-progresso");
            const barra = criarElemento("span", "barra");
            const feito = criarElemento("div");
            feito.style.width = `${porcentagem}%`;
            barra.append(feito);
            progresso.append(barra, criarElemento("span", "", texto));
            textos.append(
                nome,
                criarElemento("span", "", Regras.nomeDaSituacao(dlc)),
                progresso,
                criarElemento("span", "proximo-rotulo", rotulo),
                criarElemento("span", "cartao-dlc-passo", passo)
            );
            link.append(criarCapa(dlc), textos);
            return link;
        }

        function criarLinha(dlc) {
            const { total, texto } = Regras.progresso(dlc);
            const link = criarLink(dlc, "linha-dlc");
            const textos = criarElemento("span");
            textos.append(criarElemento("strong", "", dlc.nome), criarElemento("small", "", total ? `${texto} troféus` : texto));
            link.append(criarCapa(dlc), textos, criarIcone("avancar"));
            return link;
        }

        function criarBotaoDoInicio(dlc) {
            const link = criarLink(dlc, "botao-dlc");
            pintar(link, dlc.cor);
            const textos = criarElemento("span");
            textos.append(criarElemento("strong", "", dlc.nome), criarElemento("small", "", "DLC"));
            link.append(criarCapa(dlc), textos);
            return link;
        }

        // Na tela do jogo principal: a aba e a lateral mostram a mesma lista
        function desenhar(jogo, dlcs) {
            acertarFilhos($("dlcs-lista"), dlcs.map((dlc) => cartoes.usar(dlc, "", () => criarCartao(dlc))));
            acertarFilhos($("lateral-lista"), dlcs.map((dlc) => linhas.usar(dlc, "", () => criarLinha(dlc))));
            $("dlcs-vazio").hidden = dlcs.length > 0;
            $("lateral-titulo").hidden = dlcs.length === 0;
            const nova = Rotas.criar({ tela: Rotas.TELA.NOVA_DLC, id: jogo.id });
            $("dlcs-nova").href = nova;
            $("lateral-nova").href = nova;
        }

        function desenharNoInicio(dlcs) {
            $("inicio-dlcs").hidden = dlcs.length === 0;
            acertarFilhos($("inicio-dlcs"), dlcs.map((dlc) => botoes.usar(dlc, "", () => criarBotaoDoInicio(dlc))));
        }

        return Object.freeze({ desenhar, desenharNoInicio });
    }

    return Object.freeze({ criar });
})();
