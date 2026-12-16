/*
 * backup.js
 * Arquivo de backup (docs/SPEC.md, seção 6.5): montar, ler e planejar o que muda no aparelho.
 * Pode levar tudo ou só alguns jogos e partes. Como dois jogos se juntam está em juntar.js.
 * Funções puras: não gravam nada. Quem usa confere primeiro e só depois grava o plano.
 */

/* exported Backup */
const Backup = (function (Regras, Cores, Juntar) {
    "use strict";

    const APP = "gameflow";
    const VERSAO = 4; // 2: cores criadas pela pessoa; 3: só alguns jogos ou partes; 4: DLCs
    const DIA = 24 * 60 * 60 * 1000;
    const DIAS_SEM_BACKUP = 30;
    const DIAS_ENTRE_LEMBRETES = 7;

    // O que fazer nos jogos que já existem no aparelho
    const MODO = Object.freeze({
        ...Juntar.MODO,
        TUDO: "tudo" // fica só o que está no arquivo; só para um backup completo
    });

    const ERRO = Object.freeze({
        INVALIDO: "Este arquivo não é do GameFlow.",
        VERSAO: "Este arquivo é de uma versão mais nova do GameFlow. Atualize o app e tente de novo.",
        VAZIO: "Este arquivo não tem nenhum jogo."
    });

    const IMAGEM = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

    // O tamanho em blocos de 4 letras evita que a conversão de volta falhe no meio da importação
    function ehImagem(conteudo) {
        return typeof conteudo === "string" && IMAGEM.test(conteudo) && (conteudo.length - conteudo.indexOf(",") - 1) % 4 === 0;
    }

    // ---------- Exportar ----------

    /*
     * imagens: { id: "data:image/..." }. Só vão as que algum jogo usa.
     * completo: com todos os jogos. Um arquivo parcial não leva a ordem e leva só as cores em uso;
     * um jogo que não tem nada das partes pedidas fica de fora.
     */
    function montar(jogos, imagens, { partes = Juntar.TODAS, completo = true, paleta = [], ordem = null, agora = new Date() } = {}) {
        const inteiro = completo && Juntar.saoTodas(partes);
        const levar = comConteudo(jogos, partes).map((jogo) => Juntar.filtrar(jogo, partes));
        const usadas = new Set(levar.map((jogo) => jogo.capa.imagem).filter(Boolean));
        return {
            app: APP,
            versao: VERSAO,
            exportadoEm: agora.toISOString(),
            completo: inteiro,
            partes: Juntar.TODAS.filter((parte) => partes.includes(parte)),
            paleta: inteiro ? paleta : coresEmUso(paleta, levar),
            ordem: inteiro ? ordem : null,
            jogos: levar,
            imagens: Object.fromEntries(Object.entries(imagens).filter(([id]) => usadas.has(id)))
        };
    }

    // Com todas as partes, vai até um jogo que só tem o cadastro. Uma DLC leva o principal junto.
    function comConteudo(jogos, partes) {
        if (Juntar.saoTodas(partes)) return jogos;
        const cheios = jogos.filter((jogo) => Juntar.temAlgo(contarPartes(jogo, partes)));
        const ids = new Set(cheios.flatMap((jogo) => [jogo.id, jogo.dlcDe]));
        return jogos.filter((jogo) => ids.has(jogo.id));
    }

    function contarPartes(jogo, partes) {
        const contas = Juntar.contar(jogo);
        return Object.fromEntries(Juntar.TODAS.map((parte) => [parte, partes.includes(parte) ? contas[parte] : 0]));
    }

    function coresEmUso(paleta, jogos) {
        const usadas = new Set(jogos.map((jogo) => Cores.idDe(jogo.cor)));
        return paleta.filter((cor) => usadas.has(cor.id));
    }

    // Com a data do aparelho, e não a de Londres. Um arquivo parcial diz no nome o que leva.
    function nomeDoArquivo(agora = new Date(), { jogos = [], partes = Juntar.TODAS, completo = true } = {}) {
        const doisDigitos = (n) => String(n).padStart(2, "0");
        const emNome = (texto) => Regras.semAcento(texto).replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "");
        const quais = [];
        if (!completo) quais.push(jogos.length === 1 ? emNome(jogos[0].nome) || "jogo" : `${jogos.length}-jogos`);
        if (!Juntar.saoTodas(partes)) quais.push(...Juntar.TODAS.filter((parte) => partes.includes(parte)));
        return ["gameflow", ...quais, agora.getFullYear(), doisDigitos(agora.getMonth() + 1), doisDigitos(agora.getDate())].join("-") + ".json";
    }

    // ---------- Ler ----------

    /*
     * Devolve { erro } ou { jogos, imagens, paleta, ordem, partes, completo, recusados }. "recusados" é
     * quantos itens do arquivo não puderam ser lidos como jogos.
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

        // Os arquivos de antes da versão 3 levam sempre tudo
        const antigo = dados.versao < 3;
        const partes = Juntar.TODAS.filter((parte) => antigo || (Array.isArray(dados.partes) && dados.partes.includes(parte)));
        if (!partes.length) return { erro: ERRO.INVALIDO };
        return {
            jogos: Regras.acertarDlcs(jogos).map((jogo) => Juntar.filtrar(jogo, partes)),
            imagens,
            paleta: Cores.lerPaleta(dados.paleta),
            ordem: Regras.lerOrdem(dados.ordem),
            partes,
            completo: antigo || (dados.completo === true && Juntar.saoTodas(partes)),
            recusados: dados.jogos.length - jogos.length
        };
    }

    // ---------- Planejar ----------

    /*
     * O que a pessoa vê: as datas e a cópia da capa no aparelho não contam como diferença.
     * Normalizar deixa os campos sempre na mesma ordem, para a comparação por texto valer.
     */
    function conteudo(jogo) {
        const { nome, capa, cor, plataforma, situacao, visivel, dlcDe, secoes, trofeus } = Regras.normalizarJogo(jogo);
        return JSON.stringify([nome, capa.url || capa.imagem, cor, plataforma, situacao, visivel, dlcDe, secoes, trofeus]);
    }

    // Os jogos que só existem aqui: são os que "Substituir tudo" apaga
    function soMeus(meus, doArquivo) {
        const noArquivo = new Set(doArquivo.map((jogo) => jogo.id));
        return meus.filter((jogo) => !noArquivo.has(jogo.id));
    }

    /*
     * O que acontece com cada jogo do arquivo: { jogo, dono, meu, resultado, mudou, conta, trouxe }.
     * "meu" é o jogo do aparelho que o recebe, ou null se ele entra como novo. "conta" é o que ele
     * tem no arquivo, só das partes pedidas. Cada principal vem seguido das DLCs dele, e "dono" é o
     * id do principal no arquivo: as DLCs vão para onde ele for.
     * destino: { id do principal no arquivo: id do meu jogo, ou "" para entrar como novo }, quando a
     * pessoa escolhe outro lugar.
     */
    function conferir(meus, { jogos, partes: noArquivo }, { modo = MODO.FALTA, partes = noArquivo, destino = {}, agora } = {}) {
        const trazer = noArquivo.filter((parte) => partes.includes(parte));
        const ids = new Set(meus.map((jogo) => jogo.id));
        const meusPrincipais = Regras.principais(meus);
        const principais = Regras.principais(jogos);
        const pares = Juntar.casarJogos(meusPrincipais, principais);

        // Sem nada para trazer, um jogo novo seria só um nome
        const temOQueTrazer = (jogo) => Juntar.saoTodas(trazer) || Juntar.temAlgo(contarPartes(jogo, trazer));

        function conferirUm(jogo, { dono, meu, dlcDe, trazerCadastro = false }) {
            const conta = contarPartes(jogo, trazer);
            const nada = { ...conta, completados: 0, fora: 0 };
            if (!meu) {
                const id = ids.has(jogo.id) ? Regras.novoId("j") : jogo.id;
                const resultado = { ...Juntar.filtrar(jogo, trazer), id, dlcDe };
                return { jogo, dono, meu, resultado, mudou: trazerCadastro || temOQueTrazer(jogo), conta, trouxe: nada };
            }
            const { jogo: resultado, trouxe } = temOQueTrazer(jogo)
                ? Juntar.juntar(meu, jogo, { modo, partes: trazer, ...(agora && { agora }) })
                : { jogo: meu, trouxe: nada };
            return { jogo, dono, meu, resultado, mudou: resultado !== meu && conteudo(resultado) !== conteudo(meu), conta, trouxe };
        }

        return principais.flatMap((jogo) => {
            const meu = Object.hasOwn(destino, jogo.id)
                ? meusPrincipais.find((outro) => outro.id === destino[jogo.id]) ?? null
                : pares.get(jogo) ?? null;
            const dlcs = Regras.dlcsDe(jogos, jogo.id);
            const principal = conferirUm(jogo, { dono: jogo.id, meu, dlcDe: null, trazerCadastro: dlcs.some(temOQueTrazer) });
            const paresDeDlc = Juntar.casarJogos(meu ? Regras.dlcsDe(meus, meu.id) : [], dlcs);
            return [principal, ...dlcs.map((dlc) => conferirUm(dlc, {
                dono: jogo.id, meu: paresDeDlc.get(dlc) ?? null, dlcDe: principal.resultado.id
            }))];
        });
    }

    /*
     * { salvar: jogos, excluir: ids, total: quantos jogos ficam no aparelho, sem contar as DLCs }
     * conferidos: o que conferir() devolveu, só com os jogos que a pessoa quer.
     */
    function planejar(meus, conferidos) {
        const mudam = conferidos.filter((item) => item.mudou);
        return {
            salvar: mudam.map((item) => item.resultado),
            excluir: [],
            total: Regras.principais(meus).length + mudam.filter((item) => !item.meu && !item.resultado.dlcDe).length
        };
    }

    // O aparelho fica igual ao backup: aqui só vale o mesmo jogo, e não um de mesmo nome
    function planejarTroca(meus, { jogos }) {
        const porId = new Map(meus.map((jogo) => [jogo.id, jogo]));
        return {
            salvar: jogos.filter((jogo) => !porId.has(jogo.id) || conteudo(porId.get(jogo.id)) !== conteudo(jogo)),
            excluir: soMeus(meus, jogos).map((jogo) => jogo.id),
            total: Regras.principais(jogos).length
        };
    }

    /*
     * As cores criadas depois de importar. De um backup completo importado inteiro, vêm todas;
     * senão, só as dos jogos que entraram.
     */
    function paletaDepois(minha, lido, { modo, salvar, inteiro }) {
        if (modo === MODO.TUDO) return lido.paleta;
        return Cores.juntarPaletas(minha, inteiro ? lido.paleta : coresEmUso(lido.paleta, salvar));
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

    return Object.freeze({
        MODO,
        ERRO,
        montar,
        comConteudo,
        contarPartes,
        nomeDoArquivo,
        ler,
        soMeus,
        conferir,
        planejar,
        planejarTroca,
        paletaDepois,
        ordemDepois,
        precisaLembrar
    });
})(
    /* eslint-disable no-undef -- require: só nos testes */
    typeof Regras === "undefined" ? require("./regras.js") : Regras,
    typeof Cores === "undefined" ? require("./cores.js") : Cores,
    typeof Juntar === "undefined" ? require("./juntar.js") : Juntar
    /* eslint-enable no-undef */
);

if (typeof module !== "undefined" && module.exports) {
    module.exports = Backup;
}
