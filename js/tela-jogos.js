/*
 * tela-jogos.js
 * "Todos os jogos": a grade com busca, a ordem dos jogos e quais deles aparecem na tela inicial.
 * As regras ficam em regras.js. Quem grava é o app.js, pelas funções recebidas em criar().
 */

/* global Regras, Rotas, Arrastar, Elementos */
/* exported TelaJogos */
const TelaJogos = (function () {
    "use strict";

    const { criar: criarElemento, criarIcone, criarBotao, acertarFilhos, criarMemoria } = Elementos;

    const $ = (id) => document.getElementById(id);

    /*
     * obterJogos() e obterOrdem(): os jogos e a ordem escolhida pela pessoa (null: automática)
     * obterDlcs(id): as DLCs de um jogo, que não aparecem aqui sozinhas
     * mudarOrdem(mudanca, aviso): grava a lista de ids que mudanca(ids) devolver; null volta à automática
     * mostrarNoInicio(ids, visivel, aviso): põe ou tira jogos da tela inicial
     * criarCapa(jogo): o elemento da capa
     */
    function criar({ obterJogos, obterDlcs, obterOrdem, mudarOrdem, mostrarNoInicio, criarCapa }) {
        const grade = $("grade");
        const busca = $("busca");
        const memoria = criarMemoria();
        let organizando = false;

        // ---------- Peças ----------

        function criarOlho(jogo) {
            const olho = criarBotao({
                classe: "olho",
                icone: jogo.visivel ? "olho" : "olho-fechado",
                rotulo: `Mostrar ${jogo.nome} na tela inicial`,
                foco: `olho:${jogo.id}`,
                aoClicar: () => mostrarNoInicio([jogo.id], !jogo.visivel, jogo.visivel ? "Fora da tela inicial" : "De volta à tela inicial")
            });
            olho.setAttribute("aria-pressed", String(jogo.visivel));
            olho.title = jogo.visivel ? "Tirar da tela inicial" : "Mostrar na tela inicial";
            return olho;
        }

        function detalhesDe(jogo) {
            return `${Regras.nomeDaSituacao(jogo)} · ${Regras.progresso(jogo).texto}`;
        }

        function criarCartao(jogo) {
            const item = criarElemento("li", "jogo");
            item.classList.toggle("escondido", !jogo.visivel);
            const link = criarElemento("a");
            link.href = Rotas.criar({ tela: Rotas.TELA.JOGO, id: jogo.id });
            link.dataset.foco = `abrir:${jogo.id}`;
            link.append(criarCapa(jogo), criarElemento("strong", "", jogo.nome), criarElemento("small", "", detalhesDe(jogo)));
            const dlcs = obterDlcs(jogo.id).length;
            if (dlcs) link.append(criarElemento("small", "", `${dlcs} ${dlcs === 1 ? "DLC" : "DLCs"}`));
            if (!jogo.visivel) link.append(criarElemento("small", "jogo-fora", "Fora da tela inicial"));
            item.append(link, criarOlho(jogo));
            return item;
        }

        function criarLinha(jogo) {
            const linha = criarElemento("li", "linha-organizar linha-jogo");
            linha.dataset.jogo = jogo.id;
            linha.classList.toggle("escondido", !jogo.visivel);
            const textos = criarElemento("span", "linha-jogo-textos");
            textos.append(criarElemento("strong", "", jogo.nome), criarElemento("small", "", jogo.visivel ? Regras.nomeDaSituacao(jogo) : "Fora da tela inicial"));
            const setas = criarElemento("span", "setas");
            [["subir", "Subir", -1], ["descer", "Descer", 1]].forEach(([icone, nome, passo]) => setas.append(criarBotao({
                classe: "botao-icone", icone, rotulo: `${nome} ${jogo.nome}`, foco: `${icone}:${jogo.id}`,
                aoClicar: () => mudarOrdem((ids) => Regras.moverNaOrdem(ids, jogo.id, passo), "Ordem alterada")
            })));
            linha.append(criarIcone("pegar"), criarCapa(jogo), textos, criarOlho(jogo), setas);
            return linha;
        }

        // ---------- Tela ----------

        function desenhar() {
            const jogos = Regras.ordenarJogos(obterJogos(), obterOrdem());
            const termo = organizando ? "" : busca.value;
            const achados = Regras.buscarJogos(jogos, termo, (jogo) => [jogo, ...obterDlcs(jogo.id)].map((cada) => cada.nome));
            const visiveis = jogos.filter((jogo) => jogo.visivel).length;

            const comFoco = document.activeElement;
            const chave = grade.contains(comFoco) ? comFoco.dataset.foco : null;

            busca.hidden = organizando;
            $("busca-vazia").hidden = achados.length > 0;
            $("busca-vazia").textContent = achados.length ? "" : `Nenhum jogo com “${termo.trim()}”.`;
            $("todos-conta").textContent = visiveis === jogos.length
                ? "Todos aparecem na tela inicial."
                : `${visiveis} de ${jogos.length} na tela inicial.`;
            $("todos-mostrar").hidden = visiveis === jogos.length;

            const botao = $("todos-organizar");
            botao.hidden = jogos.length < 2;
            botao.setAttribute("aria-pressed", String(organizando));
            $("todos-organizar-texto").textContent = organizando ? "Concluir" : "Organizar";
            $("todos-ajuda").hidden = !organizando;
            $("todos-automatica").hidden = !organizando || !obterOrdem();

            grade.classList.toggle("grade", !organizando);
            grade.classList.toggle("lista-de-jogos", organizando);
            acertarFilhos(grade, achados.map((jogo) => memoria.usar(jogo, `${organizando} ${obterDlcs(jogo.id).length}`, () => (organizando ? criarLinha(jogo) : criarCartao(jogo)))));

            if (chave && document.activeElement !== comFoco) {
                [...grade.querySelectorAll("[data-foco]")].find((elemento) => elemento.dataset.foco === chave)?.focus({ preventScroll: true });
            }
        }

        // Chamada ao chegar na tela. Vindo do início, a busca recomeça vazia.
        function entrar({ limparBusca }) {
            organizando = false;
            if (limparBusca) busca.value = "";
        }

        busca.addEventListener("input", desenhar);

        $("todos-organizar").addEventListener("click", () => {
            organizando = !organizando;
            desenhar();
        });

        $("todos-automatica").addEventListener("click", async () => {
            await mudarOrdem(() => null, "Ordem automática");
            $("todos-organizar").focus(); // o botão clicado sumiu
        });

        $("todos-mostrar").addEventListener("click", async () => {
            const escondidos = obterJogos().filter((jogo) => !jogo.visivel).map((jogo) => jogo.id);
            await mostrarNoInicio(escondidos, true, "Todos na tela inicial");
            $("todos-organizar").focus();
        });

        Arrastar.iniciar(grade, {
            item: ".linha-jogo",
            alvo: ".linha-jogo",
            pode: (linha, clicado) => organizando && !clicado.closest("button"),
            aoPassar(linha, alvo) {
                const depois = Boolean(linha.compareDocumentPosition(alvo) & Node.DOCUMENT_POSITION_FOLLOWING);
                if (depois) alvo.after(linha);
                else alvo.before(linha);
            },
            async aoSoltar(linha) {
                const posicao = [...grade.children].indexOf(linha);
                await mudarOrdem((ids) => Regras.colocarNaOrdem(ids, linha.dataset.jogo, posicao), "Ordem alterada");
                desenhar(); // se não mudou ou não gravou, devolve a linha ao lugar
            },
            aoCancelar: desenhar
        });

        return Object.freeze({ desenhar, entrar });
    }

    return Object.freeze({ criar });
})();
