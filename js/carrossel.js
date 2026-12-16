/*
 * carrossel.js
 * Rolagem lateral com um item no centro. Não sabe o que são os itens: quem usa entrega os
 * elementos e recebe o aviso de qual ficou no centro.
 *
 * Com o dedo, quem rola é o próprio navegador (scroll-snap no CSS). Aqui entram o arrastar com
 * o mouse, as setas do teclado e o toque em um item vizinho.
 */

/* exported Carrossel */
const Carrossel = (function () {
    "use strict";

    const DISTANCIA_MOUSE = 6;    // pixels até o mouse começar a arrastar
    const PUXAO = 40;             // arrastar mais que isto já passa para o vizinho
    const ESPERA_DO_FIM = 500;    // para navegadores sem o evento "scrollend"

    /*
     * trilho: o elemento que rola; os filhos são os itens
     * aoMudar(indice): outro item chegou ao centro
     */
    function criar(trilho, { aoMudar }) {
        let indice = 0;
        let quadro = 0;
        let indo = null; // destino de uma animação: até chegar, o caminho não conta

        function itens() {
            return [...trilho.children];
        }

        // Quanto rolar para o item ficar no centro
        function posicaoDe(item) {
            return item.offsetLeft + item.offsetWidth / 2 - trilho.clientWidth / 2;
        }

        function maisPerto() {
            let melhor = 0;
            let menor = Infinity;
            itens().forEach((item, i) => {
                const distancia = Math.abs(posicaoDe(item) - trilho.scrollLeft);
                if (distancia < menor) {
                    menor = distancia;
                    melhor = i;
                }
            });
            return melhor;
        }

        // Só o item do centro entra na ordem do Tab; as setas levam aos outros
        function marcar() {
            itens().forEach((item, i) => {
                item.classList.toggle("no-centro", i === indice);
                item.tabIndex = i === indice ? 0 : -1;
            });
        }

        function definir(novo) {
            if (novo === indice) return;
            indice = novo;
            marcar();
            aoMudar(indice);
        }

        function irPara(destino, { suave = true } = {}) {
            const lista = itens();
            const alvo = lista[Math.max(0, Math.min(destino, lista.length - 1))];
            if (!alvo) return;
            const parado = matchMedia("(prefers-reduced-motion: reduce)").matches;
            definir(lista.indexOf(alvo));
            indo = indice;
            trilho.scrollTo({ left: posicaoDe(alvo), behavior: suave && !parado ? "smooth" : "instant" });
        }

        // Troca os itens e já começa com um deles no centro, sem animação
        function mostrar(elementos, inicial) {
            trilho.replaceChildren(...elementos);
            indice = Math.max(0, Math.min(inicial, elementos.length - 1));
            marcar();
            irPara(indice, { suave: false });
        }

        trilho.addEventListener("scroll", () => {
            cancelAnimationFrame(quadro);
            quadro = requestAnimationFrame(() => {
                if (!trilho.clientWidth) return;
                const perto = maisPerto();
                if (indo === null) definir(perto);
                else if (perto === indo) indo = null;
            });
        }, { passive: true });

        // A pessoa assumiu a rolagem no meio de uma animação
        ["pointerdown", "wheel"].forEach((tipo) => {
            trilho.addEventListener(tipo, () => {
                indo = null;
            }, { passive: true });
        });

        // Girar o celular ou mudar a janela muda as medidas
        let largura = 0;
        new ResizeObserver(() => {
            if (!trilho.clientWidth || trilho.clientWidth === largura) return;
            largura = trilho.clientWidth;
            irPara(indice, { suave: false });
        }).observe(trilho);

        // ---------- Teclado ----------

        trilho.addEventListener("keydown", (evento) => {
            const ultimo = trilho.children.length - 1;
            const destino = { ArrowLeft: indice - 1, ArrowRight: indice + 1, Home: 0, End: ultimo }[evento.key];
            if (destino === undefined || evento.ctrlKey || evento.altKey || evento.metaKey) return;
            evento.preventDefault();
            const alvo = Math.max(0, Math.min(destino, ultimo));
            irPara(alvo);
            trilho.children[alvo].focus({ preventScroll: true });
        });

        // ---------- Mouse ----------

        let mao = null;       // { ponteiro, x, rolagem, indice }
        let arrastou = false;

        trilho.addEventListener("pointerdown", (evento) => {
            arrastou = false;
            if (evento.pointerType !== "mouse" || evento.button !== 0) return;
            mao = { ponteiro: evento.pointerId, x: evento.clientX, rolagem: trilho.scrollLeft, indice };
        });

        trilho.addEventListener("pointermove", (evento) => {
            if (!mao || evento.pointerId !== mao.ponteiro) return;
            const andou = evento.clientX - mao.x;
            if (!arrastou) {
                if (Math.abs(andou) < DISTANCIA_MOUSE) return;
                arrastou = true;
                trilho.setPointerCapture(mao.ponteiro);
                trilho.classList.add("arrastando");
            }
            trilho.scrollTo({ left: mao.rolagem - andou, behavior: "instant" });
        });

        function soltar(evento) {
            if (!mao || evento.pointerId !== mao.ponteiro) return;
            const { x, indice: partida } = mao;
            mao = null;
            if (!arrastou) return;
            const andou = evento.clientX - x;
            let destino = maisPerto();
            if (destino === partida && Math.abs(andou) > PUXAO) destino -= Math.sign(andou);
            irPara(destino);

            // O encaixe do CSS volta só no fim da animação; antes, ele a interromperia
            const encaixar = () => {
                clearTimeout(espera);
                trilho.removeEventListener("scrollend", encaixar);
                if (!mao) trilho.classList.remove("arrastando");
            };
            const espera = setTimeout(encaixar, ESPERA_DO_FIM);
            trilho.addEventListener("scrollend", encaixar);
        }

        trilho.addEventListener("pointerup", soltar);
        trilho.addEventListener("pointercancel", soltar);
        trilho.addEventListener("dragstart", (evento) => evento.preventDefault());

        // ---------- Toque nos itens ----------

        trilho.addEventListener("click", (evento) => {
            if (arrastou) {
                // O clique que o navegador gera ao soltar o mouse
                evento.preventDefault();
                arrastou = false;
                return;
            }
            const clicado = itens().findIndex((item) => item.contains(evento.target));
            if (clicado < 0 || clicado === indice || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
            evento.preventDefault(); // um vizinho vem para o centro antes de abrir
            irPara(clicado);
        });

        return Object.freeze({ mostrar, irPara, indice: () => indice });
    }

    return Object.freeze({ criar });
})();
