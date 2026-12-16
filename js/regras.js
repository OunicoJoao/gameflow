/*
 * regras.js
 * Regras do GameFlow (docs/SPEC.md, seções 3 e 6). Funções puras: não conhecem a tela nem
 * o armazenamento, e nunca alteram o que recebem.
 */

/* exported Regras */
const Regras = (function (Cores) {
    "use strict";

    // ---------- Constantes ----------

    const PLATAFORMAS = Object.freeze(["PS5", "PS4", "Outra"]);

    // Na ordem em que aparecem na tela inicial
    const SITUACOES = Object.freeze([
        { id: "jogando", nome: "Jogando" },
        { id: "pausado", nome: "Pausado" },
        { id: "quero", nome: "Quero jogar" },
        { id: "platinado", nome: "Platinado" }
    ].map(Object.freeze));

    const NIVEIS = Object.freeze(["platina", "ouro", "prata", "bronze"]);
    const NOME_DO_NIVEL = Object.freeze({ platina: "Platina", ouro: "Ouro", prata: "Prata", bronze: "Bronze" });

    const TIPO_ITEM = Object.freeze({ TAREFA: "tarefa", TEXTO: "texto" });

    const PADRAO = Object.freeze({ COR: Cores.PADRAO, PLATAFORMA: "PS5", SITUACAO: "quero" });

    const LIMITES = Object.freeze({
        JOGOS: 200,
        DLCS: 20, // de cada jogo
        SECOES: 50,
        ITENS: 500,
        TROFEUS: 300,
        NOME_JOGO: 80,
        TITULO_SECAO: 80,
        TAREFA: 200,
        DICA: 2000,
        TEXTO: 5000,
        NOME_TROFEU: 120,
        DESCRICAO_TROFEU: 500,
        URL: 2000
    });

    // ---------- Ajudantes ----------

    function texto(valor, maximo) {
        return typeof valor === "string" ? valor.trim().slice(0, maximo) : "";
    }

    function umDe(valor, opcoes, padrao) {
        return opcoes.includes(valor) ? valor : padrao;
    }

    function lista(valor, maximo) {
        return Array.isArray(valor) ? valor.filter((item) => item && typeof item === "object").slice(0, maximo) : [];
    }

    function dataIso(valor, padrao) {
        return typeof valor === "string" && !Number.isNaN(Date.parse(valor)) ? valor : padrao;
    }

    function novoId(prefixo) {
        return `${prefixo}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    }

    // Só endereços https: no site publicado, o navegador recusaria os outros
    function urlDeImagem(valor) {
        const endereco = typeof valor === "string" ? valor.trim() : "";
        if (!endereco || endereco.length > LIMITES.URL) return "";
        try {
            const url = new URL(endereco);
            return url.protocol === "https:" ? url.href : "";
        } catch {
            return "";
        }
    }

    // ---------- Cadastro ----------

    // Confere o formulário do jogo. Devolve { erros } com uma mensagem por campo; vazio quando está certo.
    function validarCadastro({ nome, url }) {
        const erros = {};
        const limpo = typeof nome === "string" ? nome.trim() : "";
        if (!limpo) erros.nome = "Escreva o nome.";
        else if (limpo.length > LIMITES.NOME_JOGO) erros.nome = `Use até ${LIMITES.NOME_JOGO} caracteres.`;
        if (url && url.trim() && !urlDeImagem(url)) erros.url = "O endereço precisa começar com https://";
        return erros;
    }

    function lerCadastro({ nome, url, imagem, cor, plataforma, situacao }) {
        return {
            nome: texto(nome, LIMITES.NOME_JOGO),
            capa: { url: urlDeImagem(url), imagem: typeof imagem === "string" && imagem ? imagem : null },
            cor: Cores.ler(cor),
            plataforma: umDe(plataforma, PLATAFORMAS, PADRAO.PLATAFORMA),
            situacao: umDe(situacao, SITUACOES.map((item) => item.id), PADRAO.SITUACAO)
        };
    }

    function criarJogo(dados, agora = new Date().toISOString()) {
        const { dlcDe = null } = dados;
        return { id: novoId("j"), ...lerCadastro(dados), visivel: true, dlcDe, criadoEm: agora, alteradoEm: agora, abertoEm: agora, secoes: [], trofeus: [] };
    }

    // Muda só o cadastro: o guia, os troféus e as outras datas continuam
    function editarCadastro(jogo, dados, agora = new Date().toISOString()) {
        return { ...jogo, ...lerCadastro(dados), alteradoEm: agora };
    }

    // ---------- Leitura dos dados salvos ----------

    function normalizarTrofeu(bruto) {
        const nome = texto(bruto.nome, LIMITES.NOME_TROFEU);
        if (!nome) return null;
        const secreto = bruto.secreto === true;
        return {
            id: texto(bruto.id, 60) || novoId("t"),
            nome,
            descricao: texto(bruto.descricao, LIMITES.DESCRICAO_TROFEU),
            nivel: umDe(bruto.nivel, NIVEIS, secreto ? null : "bronze"),
            feito: bruto.feito === true,
            perdivel: bruto.perdivel === true,
            oculto: bruto.oculto === true,
            secreto,
            meta: Number.isFinite(bruto.meta) && bruto.meta > 0 ? bruto.meta : null
        };
    }

    function normalizarSubtarefa(bruta) {
        const conteudo = texto(bruta.texto, LIMITES.TAREFA);
        return conteudo ? { id: texto(bruta.id, 60) || novoId("u"), texto: conteudo, feito: bruta.feito === true } : null;
    }

    function normalizarItem(bruto) {
        const ehTexto = bruto.tipo === TIPO_ITEM.TEXTO;
        const conteudo = texto(bruto.texto, ehTexto ? LIMITES.TEXTO : LIMITES.TAREFA);
        if (!conteudo) return null;
        const id = texto(bruto.id, 60) || novoId("i");
        if (ehTexto) return { id, tipo: TIPO_ITEM.TEXTO, texto: conteudo };
        return {
            id,
            tipo: TIPO_ITEM.TAREFA,
            texto: conteudo,
            feito: bruto.feito === true,
            dica: texto(bruto.dica, LIMITES.DICA),
            trofeuId: texto(bruto.trofeuId, 60) || null,
            subtarefas: lista(bruto.subtarefas, LIMITES.ITENS).map(normalizarSubtarefa).filter(Boolean)
        };
    }

    /*
     * Deixa a tarefa, as subtarefas e o troféu ligado de acordo entre si (seção 3.1).
     * Na dúvida, vale o que está feito: assim nunca se perde um troféu já ganho.
     */
    function acertarLigacoes(secoes, trofeus) {
        const porId = new Map(trofeus.map((trofeu) => [trofeu.id, { ...trofeu }]));
        const usados = new Set();

        const acertadas = secoes.map((secao) => ({
            ...secao,
            itens: secao.itens.map((item) => {
                if (item.tipo !== TIPO_ITEM.TAREFA) return item;
                const livre = item.trofeuId && porId.has(item.trofeuId) && !usados.has(item.trofeuId);
                const trofeu = livre ? porId.get(item.trofeuId) : null;
                if (trofeu) usados.add(trofeu.id);

                const temSubtarefas = item.subtarefas.length > 0;
                const feito = Boolean(trofeu?.feito)
                    || (temSubtarefas ? item.subtarefas.every((sub) => sub.feito) : !trofeu && item.feito);
                if (trofeu) trofeu.feito = feito;
                return {
                    ...item,
                    feito,
                    trofeuId: trofeu ? trofeu.id : null,
                    subtarefas: feito ? item.subtarefas.map((sub) => ({ ...sub, feito: true })) : item.subtarefas
                };
            })
        }));
        return { secoes: acertadas, trofeus: [...porId.values()] };
    }

    // Lê um jogo salvo ou vindo de um arquivo. Completa o que falta e devolve null se não for um jogo.
    function normalizarJogo(bruto, agora = new Date().toISOString()) {
        if (!bruto || typeof bruto !== "object") return null;
        const id = texto(bruto.id, 60);
        const cadastro = lerCadastro({ ...bruto, url: bruto.capa?.url, imagem: bruto.capa?.imagem });
        if (!id || !cadastro.nome) return null;

        let vagas = LIMITES.ITENS;
        const secoes = lista(bruto.secoes, LIMITES.SECOES).map((secao) => {
            const itens = lista(secao.itens, vagas).map(normalizarItem).filter(Boolean);
            vagas -= itens.length;
            return { id: texto(secao.id, 60) || novoId("s"), titulo: texto(secao.titulo, LIMITES.TITULO_SECAO) || "Seção", itens };
        });
        const trofeus = lista(bruto.trofeus, LIMITES.TROFEUS).map(normalizarTrofeu).filter(Boolean);
        const criadoEm = dataIso(bruto.criadoEm, agora);
        return {
            id,
            ...cadastro,
            visivel: bruto.visivel !== false, // os jogos de antes desta opção aparecem no início
            dlcDe: texto(bruto.dlcDe, 60) || null,
            criadoEm,
            alteradoEm: dataIso(bruto.alteradoEm, criadoEm),
            abertoEm: dataIso(bruto.abertoEm, criadoEm),
            ...acertarLigacoes(secoes, trofeus)
        };
    }

    // ---------- DLCs ----------

    /*
     * Uma DLC é um jogo com "dlcDe": o id do jogo principal. Tem guia, troféus, cor e situação
     * próprios, mas só aparece dentro do principal. Uma DLC não tem outras DLCs.
     *
     * Sem o principal, ela sumiria do app: aqui ela vira um jogo comum, para nada se perder.
     */
    function acertarDlcs(jogos) {
        const principais = new Set(jogos.filter((jogo) => !jogo.dlcDe).map((jogo) => jogo.id));
        return jogos.map((jogo) => (jogo.dlcDe && !principais.has(jogo.dlcDe) ? { ...jogo, dlcDe: null } : jogo));
    }

    function principais(jogos) {
        return jogos.filter((jogo) => !jogo.dlcDe);
    }

    // Na ordem em que foram adicionadas
    function dlcsDe(jogos, id) {
        return jogos.filter((jogo) => jogo.dlcDe === id).sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm));
    }

    // ---------- Consultas ----------

    function progresso(jogo) {
        const total = jogo.trofeus.length;
        const feitos = jogo.trofeus.filter((trofeu) => trofeu.feito).length;
        return {
            feitos,
            total,
            porcentagem: total ? Math.round((feitos / total) * 100) : 0,
            texto: total ? `${feitos} de ${total}` : "Sem troféus"
        };
    }

    // Uma DLC não tem platina: a última situação dela é "Completo"
    function situacoesDe(ehDlc) {
        return ehDlc ? SITUACOES.map((situacao) => (situacao.id === "platinado" ? { ...situacao, nome: "Completo" } : situacao)) : SITUACOES;
    }

    function nomeDaSituacao({ situacao, dlcDe }) {
        return situacoesDe(Boolean(dlcDe)).find((outra) => outra.id === situacao)?.nome ?? "";
    }

    // Jogando, pausado, quero jogar e platinado; em cada grupo, o aberto por último vem primeiro
    function ordenarSozinho(jogos) {
        const posicao = new Map(SITUACOES.map((situacao, i) => [situacao.id, i]));
        return [...jogos].sort((a, b) => posicao.get(a.situacao) - posicao.get(b.situacao)
            || Date.parse(b.abertoEm) - Date.parse(a.abertoEm));
    }

    // Com a ordem escolhida pela pessoa (lista de ids), vale ela; os que não estão nela vão para o fim
    function ordenarJogos(jogos, ordem = null) {
        const sozinha = ordenarSozinho(jogos);
        if (!ordem) return sozinha;
        const lugar = new Map(ordem.map((id, i) => [id, i]));
        return sozinha.sort((a, b) => (lugar.get(a.id) ?? Infinity) - (lugar.get(b.id) ?? Infinity) || 0);
    }

    // A ordem salva: uma lista de ids sem repetição, ou null se a pessoa não escolheu nenhuma
    function lerOrdem(bruta) {
        const ids = Array.isArray(bruta) ? [...new Set(bruta.filter((id) => typeof id === "string" && id))] : [];
        return ids.length ? ids : null;
    }

    // Coloca um id em uma posição, contada sem ele. Sem mudança, devolve a mesma lista.
    function colocarNaOrdem(ids, id, posicao) {
        const atual = ids.indexOf(id);
        const destino = Math.max(0, Math.min(posicao, ids.length - 1));
        if (atual < 0 || atual === destino) return ids;
        const nova = ids.filter((outro) => outro !== id);
        nova.splice(destino, 0, id);
        return nova;
    }

    function moverNaOrdem(ids, id, passo) {
        return ids.includes(id) ? colocarNaOrdem(ids, id, ids.indexOf(id) + passo) : ids;
    }

    function semAcento(valor) {
        return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    }

    /*
     * Procura pelo nome, sem diferenciar maiúsculas e acentos; cada palavra pode estar em qualquer
     * lugar. nomesDe(jogo): os nomes que levam a ele, quando não é só o próprio.
     */
    function buscarJogos(jogos, termo, nomesDe = (jogo) => [jogo.nome]) {
        const palavras = semAcento(termo).split(/\s+/).filter(Boolean);
        return jogos.filter((jogo) => nomesDe(jogo).map(semAcento).some((nome) => palavras.every((palavra) => nome.includes(palavra))));
    }

    // O aberto por último; null se não houver jogos
    function ultimoAberto(jogos) {
        return jogos.reduce((ultimo, jogo) => (!ultimo || Date.parse(jogo.abertoEm) > Date.parse(ultimo.abertoEm) ? jogo : ultimo), null);
    }

    return Object.freeze({
        PLATAFORMAS,
        SITUACOES,
        NIVEIS,
        NOME_DO_NIVEL,
        TIPO_ITEM,
        PADRAO,
        LIMITES,
        novoId,
        urlDeImagem,
        validarCadastro,
        criarJogo,
        editarCadastro,
        normalizarJogo,
        acertarDlcs,
        principais,
        dlcsDe,
        progresso,
        situacoesDe,
        nomeDaSituacao,
        ordenarJogos,
        lerOrdem,
        colocarNaOrdem,
        moverNaOrdem,
        buscarJogos,
        semAcento,
        ultimoAberto
    });
})(typeof Cores === "undefined" ? require("./cores.js") : Cores); // eslint-disable-line no-undef -- require: só nos testes

if (typeof module !== "undefined" && module.exports) {
    module.exports = Regras;
}
