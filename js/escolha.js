/*
 * escolha.js
 * Lista de seleção com o visual do app, no lugar do <select> do navegador: cada opção pode ter
 * ícone e descrição, e listas longas ganham uma busca e filtros.
 *
 * O painel é um "popover": aparece por cima de tudo (inclusive das folhas), sem ser cortado por
 * elas, e o navegador já o fecha com Esc ou com um toque fora.
 */

/* global Elementos */
/* exported Escolha */
const Escolha = (function () {
    "use strict";

    const { criar: criarElemento, criarIcone, criarBotao } = Elementos;
    const BUSCA_A_PARTIR_DE = 8; // opções
    const ALTURA_MAXIMA = 430;
    const FOLGA = 8;             // até o botão e até a borda da tela

    let quantas = 0;

    function semAcento(texto) {
        return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    }

    /*
     * lugar: elemento vazio onde a lista entra
     * rotulo: elemento com o nome do campo, para o leitor de tela
     * filtros: [{ id, nome, passa(opcao) }]; o primeiro é o inicial e deve deixar passar tudo
     * aoMudar(id): a pessoa escolheu outra opção
     * Cada opção é { id, nome, detalhe?, icone?: { id, classe, rotulo }, fixa? }. As fixas
     * aparecem em qualquer filtro.
     */
    function criar(lugar, { rotulo, dicaDaBusca = "Buscar", filtros = [], aoMudar = () => {} }) {
        const prefixo = `escolha-${++quantas}`;
        let opcoes = [];
        let visiveis = [];
        let valor = "";
        let destaque = 0;
        let [filtro] = filtros;

        const botao = criarElemento("button", "escolha");
        botao.type = "button";
        botao.id = `${prefixo}-botao`;
        rotulo.id ||= `${prefixo}-rotulo`;
        botao.setAttribute("aria-labelledby", `${rotulo.id} ${prefixo}-valor`);
        botao.setAttribute("aria-haspopup", "listbox");
        botao.setAttribute("aria-expanded", "false");
        const atual = criarElemento("span", "escolha-valor");
        atual.id = `${prefixo}-valor`;
        botao.append(atual, criarIcone("abrir"));

        const painel = criarElemento("div", "escolha-painel");
        painel.popover = "auto";
        const busca = criarElemento("input", "escolha-busca");
        busca.type = "text";
        busca.placeholder = dicaDaBusca;
        busca.autocomplete = "off";
        busca.setAttribute("role", "combobox");
        busca.setAttribute("aria-label", dicaDaBusca);
        busca.setAttribute("aria-expanded", "true");
        busca.setAttribute("aria-controls", `${prefixo}-lista`);
        const lista = criarElemento("div", "escolha-lista");
        lista.id = `${prefixo}-lista`;
        lista.tabIndex = -1;
        lista.setAttribute("role", "listbox");
        lista.setAttribute("aria-labelledby", rotulo.id);
        const nada = criarElemento("p", "escolha-nada", "Nada encontrado.");
        nada.setAttribute("role", "status");
        const barraDeFiltros = criarElemento("div", "filtros escolha-filtros");
        barraDeFiltros.setAttribute("role", "group");
        barraDeFiltros.setAttribute("aria-label", "Filtrar");
        painel.append(busca, barraDeFiltros, lista, nada);

        botao.popoverTargetElement = painel; // abre e fecha sem precisar de código
        lugar.replaceChildren(botao, painel);

        // ---------- Desenho ----------

        function conteudoDe(opcao, comDetalhe) {
            const textos = criarElemento("span", "escolha-textos");
            textos.append(criarElemento("strong", "", opcao.nome));
            if (comDetalhe && opcao.detalhe) textos.append(criarElemento("span", "", opcao.detalhe));
            return [opcao.icone && criarIcone(opcao.icone.id, opcao.icone), textos].filter(Boolean);
        }

        function desenharBotao() {
            const opcao = opcoes.find((outra) => outra.id === valor) ?? opcoes[0];
            atual.replaceChildren(...(opcao ? conteudoDe(opcao, false) : []));
        }

        function desenharLista() {
            const palavras = semAcento(busca.value).split(/\s+/).filter(Boolean);
            visiveis = opcoes.filter((opcao) => {
                if (filtro && !opcao.fixa && !filtro.passa(opcao)) return false;
                const textos = semAcento(`${opcao.nome} ${opcao.detalhe ?? ""}`);
                return palavras.every((palavra) => textos.includes(palavra));
            });
            lista.replaceChildren(...visiveis.map((opcao, i) => {
                const item = criarElemento("div", "escolha-opcao");
                item.id = `${prefixo}-opcao-${i}`;
                item.setAttribute("role", "option");
                item.setAttribute("aria-selected", String(opcao.id === valor));
                item.append(...conteudoDe(opcao, true));
                if (opcao.id === valor) item.append(criarIcone("certo"));
                return item;
            }));
            lista.hidden = visiveis.length === 0;
            nada.hidden = visiveis.some((opcao) => !opcao.fixa);
        }

        function desenharFiltros() {
            barraDeFiltros.hidden = filtros.length === 0 || opcoes.length < BUSCA_A_PARTIR_DE;
            barraDeFiltros.replaceChildren(...filtros.map((opcao) => {
                const etiqueta = criarBotao({ classe: "etiqueta", texto: opcao.nome, aoClicar: (evento) => filtrar(opcao, evento) });
                etiqueta.setAttribute("aria-pressed", String(opcao === filtro));
                return etiqueta;
            }));
        }

        function filtrar(novo, evento) {
            filtro = novo;
            desenharFiltros();
            desenharLista();
            lista.scrollTop = 0;
            destacar(visiveis.findIndex((opcao) => !opcao.fixa));
            // Com o mouse, dá para continuar digitando; com o teclado, o foco fica no filtro
            const peloTeclado = evento.detail === 0;
            if (peloTeclado) barraDeFiltros.children[filtros.indexOf(novo)].focus();
            else focarNoPainel();
        }

        // A opção em que o teclado está; o foco de verdade continua na busca ou na lista
        function destacar(novo, { rolar = true } = {}) {
            lista.children[destaque]?.classList.remove("em-destaque");
            destaque = Math.max(0, Math.min(novo, visiveis.length - 1));
            const item = lista.children[destaque];
            item?.classList.add("em-destaque");
            if (rolar) item?.scrollIntoView({ block: "nearest" });
            [busca, lista].forEach((elemento) => {
                if (item) elemento.setAttribute("aria-activedescendant", item.id);
                else elemento.removeAttribute("aria-activedescendant");
            });
        }

        // Abre para o lado com mais espaço. No celular, o teclado diminui a área visível.
        function posicionar() {
            const { left, width, top, bottom } = botao.getBoundingClientRect();
            const area = window.visualViewport;
            const inicio = area?.offsetTop ?? 0;
            const fim = inicio + (area?.height ?? window.innerHeight);
            const abaixo = fim - bottom - FOLGA * 2;
            const acima = top - inicio - FOLGA * 2;
            const paraBaixo = abaixo >= Math.min(ALTURA_MAXIMA, acima);
            Object.assign(painel.style, {
                left: `${left}px`,
                width: `${width}px`,
                maxHeight: `${Math.max(140, Math.min(ALTURA_MAXIMA, paraBaixo ? abaixo : acima))}px`,
                top: paraBaixo ? `${bottom + FOLGA}px` : "auto",
                bottom: paraBaixo ? "auto" : `${document.documentElement.clientHeight - top + FOLGA}px`
            });
        }

        // ---------- Abrir, escolher e fechar ----------

        function aberta() {
            return painel.matches(":popover-open");
        }

        function escolher(indice) {
            const opcao = visiveis[indice];
            if (!opcao) return;
            const mudou = valor !== opcao.id;
            valor = opcao.id;
            desenharBotao();
            painel.hidePopover();
            botao.focus();
            if (mudou) aoMudar(valor);
        }

        painel.addEventListener("beforetoggle", (evento) => {
            if (evento.newState !== "open") return;
            peloTab = false;
            busca.value = "";
            busca.hidden = opcoes.length < BUSCA_A_PARTIR_DE;
            desenharFiltros();
            desenharLista();
            posicionar();
        });

        painel.addEventListener("toggle", (evento) => {
            const abriu = evento.newState === "open";
            botao.setAttribute("aria-expanded", String(abriu));
            if (!abriu) return;
            destacar(visiveis.findIndex((opcao) => opcao.id === valor));
            focarNoPainel();
        });

        // Com o dedo, focar a busca abriria o teclado por cima da lista
        function focarNoPainel() {
            const comMouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
            (comMouse && !busca.hidden ? busca : lista).focus({ preventScroll: true });
        }

        /*
         * O Tab passa pela busca e pelos filtros; ao sair do painel por ele, a lista fecha. Com o
         * mouse não: o clique no botão a fecharia aqui e a abriria de novo logo em seguida.
         */
        let peloTab = false;
        painel.addEventListener("focusout", (evento) => {
            if (peloTab && evento.relatedTarget && !painel.contains(evento.relatedTarget) && aberta()) painel.hidePopover();
        });

        function acompanhar() {
            if (aberta()) posicionar();
        }

        window.addEventListener("resize", acompanhar);
        window.visualViewport?.addEventListener("resize", acompanhar);
        window.visualViewport?.addEventListener("scroll", acompanhar);

        botao.addEventListener("keydown", (evento) => {
            if (evento.key !== "ArrowDown" && evento.key !== "ArrowUp") return;
            evento.preventDefault();
            if (!aberta()) painel.showPopover();
        });

        busca.addEventListener("input", () => {
            desenharLista();
            lista.scrollTop = 0;
            destacar(0);
        });

        painel.addEventListener("keydown", (evento) => {
            if (evento.isComposing) return;
            peloTab = evento.key === "Tab";
            const noFiltro = barraDeFiltros.contains(evento.target);
            if (noFiltro && evento.key === "Enter") return; // aciona o próprio filtro
            const passo = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[evento.key];
            if (passo) destacar(destaque + passo);
            else if (evento.key === "Enter") escolher(destaque);
            else if (evento.key === "Escape") {
                // Fecha só a lista, e não a folha que está embaixo
                painel.hidePopover();
                botao.focus();
            } else if (evento.key === "Home" && evento.target !== busca) destacar(0);
            else if (evento.key === "End" && evento.target !== busca) destacar(visiveis.length - 1);
            else return;
            evento.preventDefault();
            evento.stopPropagation();
        });

        painel.addEventListener("pointerdown", () => {
            peloTab = false;
        });

        lista.addEventListener("pointermove", (evento) => {
            const item = evento.target.closest(".escolha-opcao");
            if (item && evento.pointerType === "mouse") destacar([...lista.children].indexOf(item), { rolar: false });
        });

        lista.addEventListener("click", (evento) => {
            const item = evento.target.closest(".escolha-opcao");
            if (item) escolher([...lista.children].indexOf(item));
        });

        // Tocar no nome do campo leva ao botão, como em um <select>
        rotulo.addEventListener("click", () => botao.focus());

        return Object.freeze({
            definir(novas, novoValor) {
                opcoes = novas;
                [filtro] = filtros;
                valor = novas.some((opcao) => opcao.id === novoValor) ? novoValor : novas[0]?.id ?? "";
                desenharBotao();
            },
            valor: () => valor
        });
    }

    return Object.freeze({ criar });
})();
