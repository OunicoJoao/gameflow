/*
 * elementos.js
 * Peças de tela usadas em mais de um lugar: botões, caixas de marcar, ícones e opções.
 * O texto entra sempre como texto, nunca como HTML.
 */

/* global Cores */
/* exported Elementos */
const Elementos = (function () {
    "use strict";

    function criar(nome, classe, conteudo) {
        const elemento = document.createElement(nome);
        if (classe) elemento.className = classe;
        if (conteudo !== undefined) elemento.textContent = conteudo;
        return elemento;
    }

    // id: um dos <symbol> do index.html, sem o "i-". Com rótulo, o leitor de tela o anuncia.
    function criarIcone(id, { classe = "icone", rotulo } = {}) {
        const espaco = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(espaco, "svg");
        svg.setAttribute("class", classe);
        if (rotulo) {
            svg.setAttribute("role", "img");
            svg.setAttribute("aria-label", rotulo);
        } else svg.setAttribute("aria-hidden", "true");
        const uso = document.createElementNS(espaco, "use");
        uso.setAttribute("href", `#i-${id}`);
        svg.append(uso);
        return svg;
    }

    // "foco" identifica o botão depois que a tela é refeita, para o teclado não se perder
    function criarBotao({ classe, texto, rotulo, icone, foco, aoClicar }) {
        const botao = criar("button", classe);
        botao.type = "button";
        if (icone) botao.append(criarIcone(icone));
        if (texto) botao.append(texto);
        if (rotulo) botao.setAttribute("aria-label", rotulo);
        if (foco) botao.dataset.foco = foco;
        botao.addEventListener("click", aoClicar);
        return botao;
    }

    // Com texto, ele aparece ao lado do quadro; sem texto, o rótulo é só para o leitor de tela
    function criarCaixa({ feito, rotulo, foco, classe = "caixa", texto, aoClicar }) {
        const caixa = criarBotao({ classe, foco, aoClicar });
        caixa.setAttribute("role", "checkbox");
        caixa.setAttribute("aria-checked", String(feito));
        const quadro = criar("span", "quadro");
        quadro.append(criarIcone("certo"));
        caixa.append(quadro);
        if (texto) caixa.append(criar("span", "", texto));
        else caixa.setAttribute("aria-label", rotulo);
        return caixa;
    }

    /*
     * Dá a um elemento, e a tudo dentro dele, a cor de um jogo: pronta ou criada (veja cores.js).
     * As variáveis que muda estão explicadas no começo do css/style.css.
     */
    function pintar(elemento, cor) {
        if (Cores.ehPronta(cor)) {
            elemento.dataset.cor = cor;
            delete elemento.dataset.tom;
            elemento.style.removeProperty("--cor");
            elemento.style.removeProperty("--destaque");
            return;
        }
        const { fundo, destaque, tom } = Cores.estiloDe(cor);
        elemento.dataset.cor = "criada";
        elemento.dataset.tom = tom;
        elemento.style.setProperty("--cor", fundo);
        elemento.style.setProperty("--destaque", destaque);
    }

    // Botões de rádio: { id, nome }. Com "cor", a opção é um círculo pintado com ela; com "giro", uma seta.
    function criarOpcoes(destino, nome, opcoes) {
        destino.replaceChildren(...opcoes.map((opcao) => {
            const rotulo = criar("label");
            const campo = criar("input");
            campo.type = "radio";
            campo.name = nome;
            campo.value = opcao.id;
            const soDesenho = Boolean(opcao.cor) || opcao.giro !== undefined;
            const visual = criar("span", "", soDesenho ? undefined : opcao.nome);
            if (opcao.cor) pintar(visual, opcao.cor);
            if (opcao.giro !== undefined) {
                visual.append(criarIcone("direcao"));
                visual.firstChild.style.transform = `rotate(${opcao.giro}deg)`;
            }
            if (soDesenho) {
                campo.setAttribute("aria-label", opcao.nome);
                rotulo.title = opcao.nome;
            }
            rotulo.append(campo, visual);
            return rotulo;
        }));
    }

    // Deixa os filhos exatamente nesta ordem, sem mexer nos que já estão no lugar
    function acertarFilhos(pai, filhos) {
        const manter = new Set(filhos);
        [...pai.children].forEach((filho) => {
            if (!manter.has(filho)) filho.remove();
        });
        filhos.forEach((filho, i) => {
            if (pai.children[i] !== filho) pai.insertBefore(filho, pai.children[i] ?? null);
        });
    }

    /*
     * Guarda o que já foi desenhado para cada objeto. Como as regras nunca alteram um objeto (criam
     * outro), o mesmo objeto com o mesmo estado da tela pode usar o mesmo elemento. Sem isso, uma
     * lista de 500 itens seria refeita inteira a cada toque.
     */
    function criarMemoria() {
        let prontos = new WeakMap();
        return Object.freeze({
            usar(objeto, estado, criarNovo) {
                const pronto = prontos.get(objeto);
                if (pronto?.estado === estado) return pronto.elemento;
                const elemento = criarNovo();
                prontos.set(objeto, { estado, elemento });
                return elemento;
            },
            esquecer() {
                prontos = new WeakMap();
            }
        });
    }

    return Object.freeze({ criar, criarIcone, criarBotao, criarCaixa, pintar, criarOpcoes, acertarFilhos, criarMemoria });
})();
