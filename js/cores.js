/*
 * cores.js
 * Cores da tela (docs/SPEC.md, seção 7.1): as prontas, as sólidas e os gradientes que a pessoa cria.
 * Funções puras. Quem pinta os elementos é Elementos.pintar.
 *
 * Uma cor é o id de uma pronta ("roxo") ou um objeto:
 *   { id, tipo: "solida", valor: "#rrggbb" }
 *   { id, tipo: "gradiente", de: "#rrggbb", ate: "#rrggbb", direcao: 135 }
 * O jogo guarda a cor inteira, e não só o id: remover uma cor da lista não muda quem já a usa.
 */

/* exported Cores */
const Cores = (function () {
    "use strict";

    // Os tons de cada uma ficam no css/style.css, em [data-cor]
    const PRONTAS = Object.freeze([
        { id: "vermelho", nome: "Vermelho" },
        { id: "verde-agua", nome: "Verde-água" },
        { id: "azul", nome: "Azul" },
        { id: "laranja", nome: "Laranja" },
        { id: "roxo", nome: "Roxo" },
        { id: "grafite", nome: "Grafite" }
    ].map(Object.freeze));

    const PADRAO = "roxo";
    const TIPO = Object.freeze({ SOLIDA: "solida", GRADIENTE: "gradiente" });
    const MAXIMO = 10; // de cada tipo

    // Em graus, como no CSS
    const DIRECOES = Object.freeze([
        { id: 180, nome: "Para baixo" },
        { id: 90, nome: "Para o lado" },
        { id: 135, nome: "Diagonal descendo" },
        { id: 45, nome: "Diagonal subindo" }
    ].map(Object.freeze));

    const TEXTO_CLARO = "#ffffff"; // com branco e preto puros, alguma das duas sempre se lê
    const TEXTO_ESCURO = "#000000";
    const SUPERFICIE = "#2b2833"; // a mais clara em que o destaque aparece como texto
    const CONTRASTE_DO_TEXTO = 4.5;
    const CONTRASTE_DO_DESTAQUE = 7;
    const QUASE_CINZA = 0.12;

    // ---------- Conversões ----------

    // Aceita "#abc", "abc" e "#AABBCC"; devolve "#aabbcc" ou null
    function lerHex(texto) {
        const achado = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(texto ?? "").trim());
        if (!achado) return null;
        const digitos = achado[1].length === 3 ? [...achado[1]].map((letra) => letra + letra).join("") : achado[1];
        return `#${digitos.toLowerCase()}`;
    }

    function paraRgb(hex) {
        return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    }

    function deRgb(rgb) {
        return `#${rgb.map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0")).join("")}`;
    }

    // Matiz de 0 a 360; saturação e brilho de 0 a 1 (o modelo do quadro de escolher cor)
    function paraHsv(hex) {
        const [r, g, b] = paraRgb(hex).map((n) => n / 255);
        const maior = Math.max(r, g, b);
        const faixa = maior - Math.min(r, g, b);
        let h = 0;
        if (faixa) {
            if (maior === r) h = ((g - b) / faixa) % 6;
            else if (maior === g) h = (b - r) / faixa + 2;
            else h = (r - g) / faixa + 4;
        }
        return { h: (h * 60 + 360) % 360, s: maior ? faixa / maior : 0, v: maior };
    }

    function deHsv({ h, s, v }) {
        const canal = (n) => {
            const k = (n + h / 60) % 6;
            return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)));
        };
        return deRgb([canal(5), canal(3), canal(1)]);
    }

    function misturar(a, b, parte) {
        const [x, y] = [paraRgb(a), paraRgb(b)];
        return deRgb(x.map((n, i) => n + (y[i] - n) * parte));
    }

    // ---------- Legibilidade ----------

    function luminancia(hex) {
        const [r, g, b] = paraRgb(hex).map((n) => {
            const c = n / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    function contraste(a, b) {
        const [clara, escura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
        return (clara + 0.05) / (escura + 0.05);
    }

    // As cores por onde o fundo passa: uma, na sólida; do começo ao fim, no gradiente
    function amostras(cor) {
        if (cor.tipo === TIPO.SOLIDA) return [cor.valor];
        return [0, 0.25, 0.5, 0.75, 1].map((parte) => misturar(cor.de, cor.ate, parte));
    }

    // O texto que se lê melhor em toda a cor, e quão bem se lê no pior ponto
    function melhorTexto(cor) {
        const pior = (texto) => Math.min(...amostras(cor).map((fundo) => contraste(texto, fundo)));
        const [claro, escuro] = [pior(TEXTO_CLARO), pior(TEXTO_ESCURO)];
        // Se o claro se lê bem, fica ele, que é o do resto do app
        return claro >= CONTRASTE_DO_TEXTO || claro >= escuro
            ? { tom: "escuro", contraste: claro }
            : { tom: "claro", contraste: escuro };
    }

    // Só um gradiente que vai do claro ao escuro fica difícil de ler
    function dificilDeLer(cor) {
        return melhorTexto(cor).contraste < CONTRASTE_DO_TEXTO;
    }

    // A cor dos botões e barras: o mesmo matiz, claro o bastante para se ler no fundo escuro do app
    function destaqueDe(cor) {
        const base = cor.tipo === TIPO.SOLIDA
            ? paraHsv(cor.valor)
            : [cor.de, cor.ate].map(paraHsv).sort((a, b) => b.s * b.v - a.s * a.v)[0];
        if (base.s < QUASE_CINZA) return "#e4e0ee";
        for (let s = Math.max(0.45, Math.min(0.75, base.s)); s > 0; s -= 0.03) {
            const tentativa = deHsv({ h: base.h, s, v: 1 });
            if (contraste(tentativa, SUPERFICIE) >= CONTRASTE_DO_DESTAQUE) return tentativa;
        }
        return "#ffffff";
    }

    function fundoDe(cor) {
        return cor.tipo === TIPO.SOLIDA ? cor.valor : `linear-gradient(${cor.direcao}deg, ${cor.de}, ${cor.ate})`;
    }

    // O que falta para pintar uma cor criada: o fundo, o destaque e o tom ("claro": texto escuro)
    function estiloDe(cor) {
        return { fundo: fundoDe(cor), destaque: destaqueDe(cor), tom: melhorTexto(cor).tom };
    }

    // ---------- Leitura ----------

    function ehPronta(cor) {
        return typeof cor === "string";
    }

    function idDe(cor) {
        return ehPronta(cor) ? cor : cor.id;
    }

    // Uma cor criada, conferida; null se não for uma
    function lerCriada(bruta) {
        if (!bruta || typeof bruta !== "object" || typeof bruta.id !== "string" || !bruta.id.trim()) return null;
        const id = bruta.id.trim().slice(0, 60);
        if (PRONTAS.some((pronta) => pronta.id === id)) return null;
        if (bruta.tipo === TIPO.SOLIDA) {
            const valor = lerHex(bruta.valor);
            return valor && { id, tipo: TIPO.SOLIDA, valor };
        }
        if (bruta.tipo !== TIPO.GRADIENTE) return null;
        const [de, ate] = [lerHex(bruta.de), lerHex(bruta.ate)];
        const direcao = DIRECOES.some((opcao) => opcao.id === bruta.direcao) ? bruta.direcao : DIRECOES[0].id;
        return de && ate && { id, tipo: TIPO.GRADIENTE, de, ate, direcao };
    }

    // A cor de um jogo: pronta, criada ou, se não der para ler, a padrão
    function ler(bruta) {
        if (PRONTAS.some((pronta) => pronta.id === bruta)) return bruta;
        return lerCriada(bruta) ?? PADRAO;
    }

    // ---------- Paleta: as cores criadas, na ordem em que entraram ----------

    function daPaleta(paleta, tipo) {
        return paleta.filter((cor) => cor.tipo === tipo);
    }

    function cabe(paleta, tipo) {
        return daPaleta(paleta, tipo).length < MAXIMO;
    }

    function lerPaleta(bruta) {
        return (Array.isArray(bruta) ? bruta : []).reduce((paleta, item) => juntarUma(paleta, lerCriada(item)), []);
    }

    function juntarUma(paleta, cor) {
        return cor && cabe(paleta, cor.tipo) && !paleta.some((outra) => outra.id === cor.id) ? [...paleta, cor] : paleta;
    }

    // Guarda uma cor nova ou troca a que tem o mesmo id. Sem lugar, devolve a mesma paleta.
    function guardar(paleta, bruta) {
        const cor = lerCriada(bruta);
        if (!cor) return paleta;
        if (paleta.some((outra) => outra.id === cor.id)) return paleta.map((outra) => (outra.id === cor.id ? cor : outra));
        return juntarUma(paleta, cor);
    }

    function remover(paleta, id) {
        return paleta.filter((cor) => cor.id !== id);
    }

    // Traz as cores de um backup; as minhas ficam como estão, e o limite continua valendo
    function juntarPaletas(minha, doArquivo) {
        return doArquivo.reduce(juntarUma, minha);
    }

    // Editar uma cor muda os jogos que a usam. Devolve só os jogos que mudaram.
    function trocarNosJogos(jogos, cor) {
        return jogos.filter((jogo) => !ehPronta(jogo.cor) && jogo.cor.id === cor.id && JSON.stringify(jogo.cor) !== JSON.stringify(cor))
            .map((jogo) => ({ ...jogo, cor }));
    }

    function nomeDe(cor) {
        if (ehPronta(cor)) return PRONTAS.find((pronta) => pronta.id === cor)?.nome ?? "";
        return cor.tipo === TIPO.SOLIDA ? `Cor ${cor.valor}` : `Gradiente de ${cor.de} a ${cor.ate}`;
    }

    return Object.freeze({
        PRONTAS,
        PADRAO,
        TIPO,
        MAXIMO,
        DIRECOES,
        lerHex,
        paraHsv,
        deHsv,
        contraste,
        dificilDeLer,
        fundoDe,
        estiloDe,
        ehPronta,
        idDe,
        ler,
        daPaleta,
        cabe,
        lerPaleta,
        guardar,
        remover,
        juntarPaletas,
        trocarNosJogos,
        nomeDe
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Cores;
}
