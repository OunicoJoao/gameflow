/*
 * backup.js
 * Arquivo de backup (docs/SPEC.md, seção 6.5): montar, conferir e juntar com os jogos do aparelho.
 * Funções puras: não gravam nada. Quem usa confere primeiro e só depois grava o plano.
 */

/* exported Backup */
const Backup = (function (Regras, Cores) {
    "use strict";

    const APP = "gameflow";
    const VERSAO = 2; // 2: cores criadas pela pessoa
    const DIA = 24 * 60 * 60 * 1000;
    const DIAS_SEM_BACKUP = 30;
    const DIAS_ENTRE_LEMBRETES = 7;

    const MODO = Object.freeze({
        MANTER: "manter",   // entram os novos; nos diferentes, ficam os meus
        ARQUIVO: "arquivo", // entram os novos; nos diferentes, valem os do arquivo
        TUDO: "tudo"        // fica só o que está no arquivo
    });

    const ERRO = Object.freeze({
        INVALIDO: "Este arquivo não é um backup do GameFlow.",
        VERSAO: "Este backup é de uma versão mais nova do GameFlow. Atualize o app e tente de novo.",
        VAZIO: "Este backup não tem nenhum jogo."
    });

    const IMAGEM = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

    // O tamanho em blocos de 4 letras evita que a conversão de volta falhe no meio da importação
    function ehImagem(conteudo) {
        return typeof conteudo === "string" && IMAGEM.test(conteudo) && (conteudo.length - conteudo.indexOf(",") - 1) % 4 === 0;
    }

    // ---------- Exportar ----------

    // imagens: { id: "data:image/..." }. Só vão as que algum jogo usa.
    function montar(jogos, imagens, { paleta = [], ordem = null, agora = new Date() } = {}) {
        const usadas = new Set(jogos.map((jogo) => jogo.capa.imagem).filter(Boolean));
        return {
            app: APP,
            versao: VERSAO,
            exportadoEm: agora.toISOString(),
            paleta,
            ordem,
            jogos,
            imagens: Object.fromEntries(Object.entries(imagens).filter(([id]) => usadas.has(id)))
        };
    }

    // Com a data do aparelho, e não a de Londres
    function nomeDoArquivo(agora = new Date()) {
        const doisDigitos = (n) => String(n).padStart(2, "0");
        return `gameflow-${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}.json`;
    }

    // ---------- Ler ----------

    /*
     * Devolve { erro } ou { jogos, imagens, paleta, ordem, recusados }. "recusados" é quantos itens do arquivo
     * não puderam ser lidos como jogos.
     */
    function ler(texto) {
        let dados;
        try {
            dados = JSON.parse(String(texto).replace(/^\uFEFF/, ""));
        } catch {
            return { erro: ERRO.INVALIDO };
        }
        if (dados?.app !== APP || !Array.isArray(dados.jogos) || !Number.isInteger(dados.versao)) return { erro: ERRO.INVALIDO };
        if (dados.versao > VERSAO) return { erro: ERRO.VERSAO };

        const imagens = Object.fromEntries(Object.entries(dados.imagens ?? {})
            .filter(([, conteudoDaImagem]) => ehImagem(conteudoDaImagem)));
        const ids = new Set();
        const jogos = dados.jogos.map((bruto) => Regras.normalizarJogo(bruto)).filter((jogo) => {
            if (!jogo || ids.has(jogo.id)) return false;
            ids.add(jogo.id);
            return true;
        }).map((jogo) => (jogo.capa.imagem && !Object.hasOwn(imagens, jogo.capa.imagem)
            ? { ...jogo, capa: { ...jogo.capa, imagem: null } }
            : jogo));

        if (!jogos.length) return { erro: dados.jogos.length ? ERRO.INVALIDO : ERRO.VAZIO };
        return { jogos, imagens, paleta: Cores.lerPaleta(dados.paleta), ordem: Regras.lerOrdem(dados.ordem), recusados: dados.jogos.length - jogos.length };
    }

    // ---------- Comparar e planejar ----------

    /*
     * O que a pessoa vê: as datas e a cópia da capa no aparelho não contam como diferença.
     * Normalizar deixa os campos sempre na mesma ordem, para a comparação por texto valer.
     */
    function conteudo(jogo) {
        const { nome, capa, cor, plataforma, situacao, visivel, secoes, trofeus } = Regras.normalizarJogo(jogo);
        return JSON.stringify([nome, capa.url || capa.imagem, cor, plataforma, situacao, visivel, secoes, trofeus]);
    }

    // { novos, iguais, diferentes, soMeus }: listas com os jogos do arquivo, e os que só existem aqui
    function comparar(meus, doArquivo) {
        const porId = new Map(meus.map((jogo) => [jogo.id, jogo]));
        const noArquivo = new Set(doArquivo.map((jogo) => jogo.id));
        return {
            novos: doArquivo.filter((jogo) => !porId.has(jogo.id)),
            iguais: doArquivo.filter((jogo) => porId.has(jogo.id) && conteudo(porId.get(jogo.id)) === conteudo(jogo)),
            diferentes: doArquivo.filter((jogo) => porId.has(jogo.id) && conteudo(porId.get(jogo.id)) !== conteudo(jogo)),
            soMeus: meus.filter((jogo) => !noArquivo.has(jogo.id))
        };
    }

    // { salvar: jogos, excluir: ids, total: quantos jogos ficam no aparelho }
    function planejar(meus, doArquivo, modo) {
        const { novos, diferentes, soMeus } = comparar(meus, doArquivo);
        const salvar = modo === MODO.MANTER ? novos : [...novos, ...diferentes];
        const excluir = modo === MODO.TUDO ? soMeus.map((jogo) => jogo.id) : [];
        return { salvar, excluir, total: meus.length + novos.length - excluir.length };
    }

    /*
     * A ordem dos jogos depois de importar. A do arquivo só vale se não há uma ordem minha a
     * respeitar: ao substituir tudo ou em um aparelho ainda sem jogos.
     */
    function ordemDepois(minha, doArquivo, { modo, temJogos }) {
        return modo === MODO.TUDO || !temJogos ? doArquivo : minha;
    }

    // ---------- Lembrete ----------

    // Depois de 30 dias sem exportar, uma vez por semana. Sem jogos, não há o que lembrar.
    function precisaLembrar(jogos, { exportadoEm = null, lembradoEm = null } = {}, agora = new Date()) {
        if (!jogos.length) return false;
        const desde = exportadoEm ? Date.parse(exportadoEm) : Math.min(...jogos.map((jogo) => Date.parse(jogo.criadoEm)));
        const semBackup = agora.getTime() - desde >= DIAS_SEM_BACKUP * DIA;
        return semBackup && (!lembradoEm || agora.getTime() - Date.parse(lembradoEm) >= DIAS_ENTRE_LEMBRETES * DIA);
    }

    return Object.freeze({ MODO, ERRO, montar, nomeDoArquivo, ler, comparar, planejar, ordemDepois, precisaLembrar });
})(
    /* eslint-disable no-undef -- require: só nos testes */
    typeof Regras === "undefined" ? require("./regras.js") : Regras,
    typeof Cores === "undefined" ? require("./cores.js") : Cores
    /* eslint-enable no-undef */
);

if (typeof module !== "undefined" && module.exports) {
    module.exports = Backup;
}
