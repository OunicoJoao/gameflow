/*
 * seletor-cor.js
 * Janela de criar e editar uma cor ou um gradiente: quadro de saturação e brilho, faixa de matiz
 * e código da cor, com uma prévia da tela. As contas ficam em cores.js.
 */

/* global Cores, Elementos */
/* exported SeletorDeCor */
const SeletorDeCor = (function () {
    "use strict";

    const { TIPO } = Cores;
    const PASSO = 0.02;       // das setas do teclado, no quadro
    const PASSO_GRANDE = 0.1; // com Shift

    const $ = (id) => document.getElementById(id);
    const limitar = (n) => Math.max(0, Math.min(1, n));

    /*
     * abrirFolha(dialogo): como em tela-guia.js
     * aoSalvar(cor, editando): recebe a cor pronta; responde se guardou
     */
    function criar({ abrirFolha, aoSalvar }) {
        const folha = $("folha-cor");
        const quadro = $("cor-quadro");
        const alca = $("cor-alca");
        const matiz = $("cor-matiz");
        const codigo = $("cor-codigo");

        let id = "";
        let editando = false;
        let tipo = TIPO.SOLIDA;
        // Em matiz, saturação e brilho: no preto e no cinza, o código sozinho perderia o matiz
        let pontas = [];
        let ponta = 0; // no gradiente, qual das duas está sendo escolhida

        // No CSS, 90 graus é para a direita, que é como a seta está desenhada
        Elementos.criarOpcoes($("cor-direcoes"), "direcao", Cores.DIRECOES.map((opcao) => ({ ...opcao, giro: opcao.id - 90 })));

        // ---------- Desenho ----------

        function corAtual() {
            const [de, ate] = pontas.map(Cores.deHsv);
            if (tipo === TIPO.SOLIDA) return { id, tipo, valor: de };
            return { id, tipo, de, ate, direcao: Number($("cor-direcoes").querySelector("input:checked").value) };
        }

        function desenhar({ escreverCodigo = true } = {}) {
            const { h, s, v } = pontas[ponta];
            const hex = Cores.deHsv(pontas[ponta]);
            quadro.style.setProperty("--matiz", `hsl(${h} 100% 50%)`);
            alca.style.left = `${s * 100}%`;
            alca.style.top = `${(1 - v) * 100}%`;
            alca.style.background = hex;
            alca.setAttribute("aria-valuenow", String(Math.round(s * 100)));
            alca.setAttribute("aria-valuetext", `Saturação ${Math.round(s * 100)}%, brilho ${Math.round(v * 100)}%`);
            matiz.value = String(Math.round(h));
            if (escreverCodigo) {
                codigo.value = hex;
                mostrarErro(false);
            }

            const cor = corAtual();
            Elementos.pintar($("cor-previa"), cor);
            $("cor-aviso").hidden = !Cores.dificilDeLer(cor);
            if (tipo === TIPO.GRADIENTE) {
                $("cor-amostra-0").style.background = cor.de;
                $("cor-amostra-1").style.background = cor.ate;
            }
        }

        function mostrarErro(comErro) {
            $("cor-erro").hidden = !comErro;
            codigo.setAttribute("aria-invalid", String(comErro));
        }

        function mudar(novo) {
            pontas[ponta] = { ...pontas[ponta], ...novo };
            desenhar();
        }

        // ---------- Quadro de saturação e brilho ----------

        function escolherNoQuadro(evento) {
            const area = quadro.getBoundingClientRect();
            mudar({
                s: limitar((evento.clientX - area.left) / area.width),
                v: limitar(1 - (evento.clientY - area.top) / area.height)
            });
        }

        quadro.addEventListener("pointerdown", (evento) => {
            if (evento.button !== 0) return;
            evento.preventDefault();
            quadro.setPointerCapture(evento.pointerId);
            alca.focus({ preventScroll: true });
            escolherNoQuadro(evento);
        });

        quadro.addEventListener("pointermove", (evento) => {
            if (quadro.hasPointerCapture(evento.pointerId)) escolherNoQuadro(evento);
        });

        alca.addEventListener("keydown", (evento) => {
            const passo = evento.shiftKey ? PASSO_GRANDE : PASSO;
            const { s, v } = pontas[ponta];
            const novo = {
                ArrowLeft: { s: limitar(s - passo) },
                ArrowRight: { s: limitar(s + passo) },
                ArrowUp: { v: limitar(v + passo) },
                ArrowDown: { v: limitar(v - passo) }
            }[evento.key];
            if (!novo) return;
            evento.preventDefault();
            mudar(novo);
        });

        matiz.addEventListener("input", () => mudar({ h: Number(matiz.value) }));

        // Enquanto a pessoa digita, o campo não é reescrito
        codigo.addEventListener("input", () => {
            const hex = Cores.lerHex(codigo.value);
            mostrarErro(false);
            if (!hex) return;
            const novo = Cores.paraHsv(hex);
            pontas[ponta] = novo.s === 0 ? { ...novo, h: pontas[ponta].h } : novo;
            desenhar({ escreverCodigo: false });
        });

        codigo.addEventListener("blur", () => {
            if (Cores.lerHex(codigo.value)) desenhar();
        });

        // ---------- Gradiente ----------

        function escolherPonta(qual) {
            ponta = qual;
            [0, 1].forEach((i) => $(`cor-ponta-${i}`).setAttribute("aria-pressed", String(i === ponta)));
            desenhar();
        }

        [0, 1].forEach((i) => $(`cor-ponta-${i}`).addEventListener("click", () => escolherPonta(i)));

        $("cor-inverter").addEventListener("click", () => {
            pontas.reverse();
            desenhar();
        });

        $("cor-direcoes").addEventListener("change", () => desenhar());

        // ---------- Abrir e salvar ----------

        // cor: a que será editada ou o ponto de partida da nova; usos: quantos jogos a usam
        function abrir(cor, { nova, usos = 0 }) {
            ({ id, tipo } = cor);
            editando = !nova;
            const ehGradiente = tipo === TIPO.GRADIENTE;
            pontas = (ehGradiente ? [cor.de, cor.ate] : [cor.valor]).map(Cores.paraHsv);
            const oQue = ehGradiente ? "gradiente" : "cor";
            $("cor-titulo").textContent = nova ? `${ehGradiente ? "Novo" : "Nova"} ${oQue}` : `Editar ${oQue}`;
            $("cor-gradiente").hidden = !ehGradiente;
            $("cor-direcoes").querySelector(`input[value="${cor.direcao ?? Cores.DIRECOES[0].id}"]`).checked = true;
            $("cor-usos").hidden = usos === 0;
            $("cor-usos").textContent = usos === 1 ? "1 jogo usa e vai mudar junto." : `${usos} jogos usam e vão mudar junto.`;
            escolherPonta(0);
            abrirFolha(folha);
            $("cor-corpo").scrollTop = 0;
        }

        $("form-cor").addEventListener("submit", async (evento) => {
            evento.preventDefault();
            if (!Cores.lerHex(codigo.value)) {
                mostrarErro(true);
                codigo.focus();
                return;
            }
            if (await aoSalvar(corAtual(), editando)) folha.close();
        });

        $("cor-cancelar").addEventListener("click", () => folha.close());

        return Object.freeze({ abrir });
    }

    return Object.freeze({ criar });
})();
