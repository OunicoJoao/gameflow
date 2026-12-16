/*
 * juntar.js
 * Junta um jogo vindo de um arquivo com um jogo do aparelho (docs/SPEC.md, seção 6.5): acha o que
 * é o mesmo nos dois, traz só o que falta ou troca pelo que está no arquivo.
 * Funções puras. Quando não há o que mudar, juntar() devolve o MESMO jogo que recebeu.
 */

/* exported Juntar */
const Juntar = (function (Regras) {
    "use strict";

    const { LIMITES, TIPO_ITEM, novoId, semAcento } = Regras;

    // O que dá para levar ou trazer separado. O cadastro vai sempre, para o jogo ser reconhecido.
    const PARTES = Object.freeze([
        { id: "tarefas", nome: "Tarefas" },
        { id: "anotacoes", nome: "Anotações" },
        { id: "trofeus", nome: "Troféus" }
    ].map(Object.freeze));
    const TODAS = Object.freeze(PARTES.map((parte) => parte.id));

    const MODO = Object.freeze({
        FALTA: "falta",    // o que já existe aqui não muda; entra só o que falta
        ARQUIVO: "arquivo" // as partes escolhidas ficam como estão no arquivo
    });

    // ---------- Ajudantes ----------

    function saoTodas(partes) {
        return TODAS.every((parte) => partes.includes(parte));
    }

    function parteDoItem(item) {
        return item.tipo === TIPO_ITEM.TEXTO ? "anotacoes" : "tarefas";
    }

    // "Marvel's Spider-Man" e "marvels spider man" são o mesmo nome
    function chave(texto) {
        const limpo = semAcento(texto);
        return limpo.replace(/[^\p{L}\p{N}+]/gu, "") || limpo;
    }

    /*
     * Acha, para cada um do arquivo, o correspondente entre os meus. Cada critério é um par de
     * funções que dão a chave de um lado e do outro; os primeiros valem mais. Um dos meus só serve
     * uma vez: dois itens iguais no arquivo não viram um só.
     */
    function casar(deles, meus, criterios) {
        const pares = new Map();
        const usados = new Set();
        criterios.forEach(([chaveDele, chaveMinha = chaveDele]) => {
            const livres = new Map();
            meus.filter((meu) => !usados.has(meu)).forEach((meu) => {
                const valor = chaveMinha(meu);
                if (valor) livres.set(valor, [...(livres.get(valor) ?? []), meu]);
            });
            deles.filter((dele) => !pares.has(dele)).forEach((dele) => {
                const meu = livres.get(chaveDele(dele))?.shift();
                if (!meu) return;
                pares.set(dele, meu);
                usados.add(meu);
            });
        });
        return pares;
    }

    // Entra depois do anterior; sem ele, antes do primeiro que também está no arquivo; senão, no fim
    function inserir(lista, novo, anterior, conhecidos) {
        const depoisDe = lista.findIndex((outro) => outro.id === anterior);
        const antesDe = lista.findIndex((outro) => conhecidos.has(outro.id));
        let posicao = lista.length;
        if (depoisDe >= 0) posicao = depoisDe + 1;
        else if (antesDe >= 0) posicao = antesDe;
        lista.splice(posicao, 0, novo);
    }

    // Um arquivo mexido à mão pode repetir um id
    function comIdLivre(novo, usados, prefixo) {
        const id = usados.has(novo.id) ? novoId(prefixo) : novo.id;
        usados.add(id);
        return id === novo.id ? novo : { ...novo, id };
    }

    // ---------- Partes de um jogo ----------

    function contar(jogo) {
        const itens = jogo.secoes.flatMap((secao) => secao.itens);
        const anotacoes = itens.filter((item) => item.tipo === TIPO_ITEM.TEXTO).length;
        return { tarefas: itens.length - anotacoes, anotacoes, trofeus: jogo.trofeus.length };
    }

    function temAlgo({ tarefas, anotacoes, trofeus }) {
        return tarefas + anotacoes + trofeus > 0;
    }

    // O jogo só com as partes pedidas. Uma tarefa sem o troféu dela perde a ligação, mas não a marca.
    function filtrar(jogo, partes) {
        if (saoTodas(partes)) return jogo;
        return Regras.normalizarJogo({
            ...jogo,
            secoes: secoesCom(jogo.secoes, partes),
            trofeus: partes.includes("trofeus") ? jogo.trofeus : []
        });
    }

    function secoesCom(secoes, partes) {
        return secoes
            .map((secao) => ({ ...secao, itens: secao.itens.filter((item) => partes.includes(parteDoItem(item))) }))
            .filter((secao) => secao.itens.length);
    }

    // ---------- Jogos ----------

    /*
     * Map do jogo do arquivo para o meu. O nome vale quando o jogo foi cadastrado de novo, em outro
     * aparelho ou por outra pessoa; com dois de mesmo nome, prefere o da mesma plataforma.
     */
    function casarJogos(meus, doArquivo) {
        return casar(doArquivo, meus, [
            [(jogo) => jogo.id],
            [(jogo) => `${chave(jogo.nome)} ${jogo.plataforma}`],
            [(jogo) => chave(jogo.nome)]
        ]);
    }

    // ---------- Troféus ----------

    const nomeRevelado = (trofeu) => (trofeu.secreto ? null : chave(trofeu.nome));

    // Preenche o que está em branco no meu. A marca de feito é sempre a minha.
    function completarTrofeu(meu, dele) {
        if (dele.secreto) return meu;
        const perdivel = meu.perdivel || dele.perdivel;
        if (meu.secreto) return { ...dele, id: meu.id, feito: meu.feito, perdivel };
        const descricao = meu.descricao || dele.descricao;
        const meta = meu.meta ?? dele.meta;
        if (perdivel === meu.perdivel && descricao === meu.descricao && meta === meu.meta) return meu;
        return { ...meu, perdivel, descricao, meta };
    }

    /*
     * Os secretos têm todos o mesmo nome, então são comparados pela quantidade. Quando é a mesma
     * lista (algum troféu se repete), um revelado no arquivo ocupa o lugar de um secreto meu que o
     * arquivo não tem, e um secreto do arquivo não entra se eu já o revelei. Um secreto já ganho ou
     * ligado a uma tarefa não é trocado: não dá para saber qual ele é.
     */
    function separarTrofeus(meu, dele, pares) {
        const casados = new Set(pares.values());
        const novos = dele.trofeus.filter((trofeu) => !pares.has(trofeu));
        const revelados = novos.filter((trofeu) => !trofeu.secreto);
        const secretos = novos.filter((trofeu) => trofeu.secreto);
        const semPar = meu.trofeus.filter((trofeu) => !casados.has(trofeu));
        const meusSecretos = semPar.filter((trofeu) => trofeu.secreto);
        const meusRevelados = semPar.length - meusSecretos.length;
        const mesmaLista = [...casados].some((trofeu) => !trofeu.secreto);

        const ligados = new Set(meu.secoes.flatMap((secao) => secao.itens.map((item) => item.trofeuId)));
        const aRevelar = mesmaLista ? Math.max(0, meusSecretos.length - secretos.length) : 0;
        const lugares = meusSecretos.filter((trofeu) => !trofeu.feito && !ligados.has(trofeu.id)).slice(0, aRevelar);
        const trocas = new Map(lugares.slice(0, revelados.length).map((lugar, i) => [lugar, revelados[i]]));
        const jaTenho = meusSecretos.length + (mesmaLista ? meusRevelados : 0);
        const entram = new Set([...revelados.slice(trocas.size), ...secretos.slice(jaTenho)]);
        return { trocas, incluir: novos.filter((trofeu) => entram.has(trofeu)) };
    }

    // "destino" liga o id do troféu no arquivo ao troféu que ficou no jogo
    function juntarTrofeus(meu, dele, pares, trouxe) {
        const destino = new Map();
        const deles = new Map([...pares].map(([doArquivo, trofeu]) => [trofeu, doArquivo]));
        const { trocas, incluir } = separarTrofeus(meu, dele, pares);

        const trofeus = meu.trofeus.map((trofeu) => {
            const doArquivo = deles.get(trofeu) ?? trocas.get(trofeu);
            if (!doArquivo) return trofeu;
            const novo = trocas.has(trofeu) ? { ...doArquivo, id: trofeu.id } : completarTrofeu(trofeu, doArquivo);
            if (trocas.has(trofeu)) trouxe.trofeus++;
            else if (novo !== trofeu) trouxe.completados++;
            destino.set(doArquivo.id, novo);
            return novo;
        });

        const vagas = Math.max(0, LIMITES.TROFEUS - trofeus.length);
        const usados = new Set(trofeus.map((trofeu) => trofeu.id));
        incluir.slice(0, vagas).forEach((trofeu) => {
            const novo = comIdLivre(trofeu, usados, "t");
            trofeus.push(novo);
            destino.set(trofeu.id, novo);
            trouxe.trofeus++;
        });
        trouxe.fora += Math.max(0, incluir.length - vagas);
        return { trofeus, destino };
    }

    // O que também é meu mantém o meu id, para as tarefas continuarem ligadas
    function trocarTrofeus(dele, pares, trouxe) {
        const destino = new Map();
        const trofeus = dele.trofeus.map((trofeu) => {
            const novo = { ...trofeu, id: pares.get(trofeu)?.id ?? trofeu.id };
            destino.set(trofeu.id, novo);
            return novo;
        });
        trouxe.trofeus = trofeus.length;
        return { trofeus, destino };
    }

    // ---------- Guia ----------

    // Uma tarefa que chega ligada a um troféu acompanha a marca dele, e não o contrário
    function religar(item, destino) {
        if (!item.trofeuId) return item;
        const trofeu = destino.get(item.trofeuId);
        if (!trofeu) return { ...item, trofeuId: null };
        const { feito } = trofeu;
        if (feito === item.feito) return { ...item, trofeuId: trofeu.id };
        const refazer = feito || item.subtarefas.every((sub) => sub.feito);
        return { ...item, trofeuId: trofeu.id, feito, subtarefas: refazer ? item.subtarefas.map((sub) => ({ ...sub, feito })) : item.subtarefas };
    }

    // Traz a dica em branco e as subtarefas que faltam, sem mudar se a minha tarefa está feita
    function completarItem(meu, dele) {
        if (meu.tipo === TIPO_ITEM.TEXTO) return meu;
        const pares = casar(dele.subtarefas, meu.subtarefas, [[(sub) => sub.id], [(sub) => chave(sub.texto)]]);
        const usados = new Set(meu.subtarefas.map((sub) => sub.id));
        let novas = dele.subtarefas.filter((sub) => !pares.has(sub))
            .slice(0, Math.max(0, LIMITES.ITENS - meu.subtarefas.length))
            .map((sub) => comIdLivre(sub, usados, "u"));
        const dica = meu.dica || dele.dica;
        if (!novas.length && dica === meu.dica) return meu;

        const ficariaFeita = [...meu.subtarefas, ...novas].every((sub) => sub.feito);
        if (meu.feito || ficariaFeita) novas = novas.map((sub) => ({ ...sub, feito: meu.feito }));
        return { ...meu, dica, subtarefas: [...meu.subtarefas, ...novas] };
    }

    function juntarSecoes(minhas, delas, destino, trouxe) {
        const paresDeSecao = casar(delas, minhas, [[(secao) => secao.id], [(secao) => chave(secao.titulo)]]);
        const comSecao = (secoes) => secoes.flatMap((secao) => secao.itens.map((item) => ({ item, secao })));
        const mesmoTexto = ({ item }) => `${item.tipo} ${chave(item.texto)}`;
        const pares = casar(comSecao(delas), comSecao(minhas), [
            [({ item }) => `${item.tipo} ${item.id}`],
            [({ item }) => destino.get(item.trofeuId)?.id, ({ item }) => item.trofeuId],
            [(lugar) => `${paresDeSecao.get(lugar.secao)?.id} ${mesmoTexto(lugar)}`, (lugar) => `${lugar.secao.id} ${mesmoTexto(lugar)}`],
            [mesmoTexto]
        ]);
        const meuItem = new Map([...pares].map(([dele, meu]) => [dele.item, meu.item]));

        const completos = new Map();
        meuItem.forEach((meu, dele) => {
            const novo = completarItem(meu, dele);
            if (novo === meu) return;
            completos.set(meu, novo);
            trouxe.completados++;
        });

        const secoes = minhas.map((secao) => ({ ...secao, itens: secao.itens.map((item) => completos.get(item) ?? item) }));
        const secaoDe = new Map([...paresDeSecao].map(([dela, minha]) => [dela, secoes[minhas.indexOf(minha)]]));
        const secoesConhecidas = new Set([...paresDeSecao.values()].map((secao) => secao.id));
        const idsDeSecao = new Set(secoes.map((secao) => secao.id));
        const idsDeItem = new Set(secoes.flatMap((secao) => secao.itens.map((item) => item.id)));
        let vagas = LIMITES.ITENS - idsDeItem.size;
        let secaoAnterior = null;

        delas.forEach((dela) => {
            const faltam = dela.itens.filter((item) => !meuItem.has(item)).length;
            let secao = secaoDe.get(dela);
            if (!secao && faltam) {
                if (secoes.length >= LIMITES.SECOES || vagas <= 0) {
                    trouxe.fora += faltam;
                    return;
                }
                secao = { ...comIdLivre(dela, idsDeSecao, "s"), itens: [] };
                inserir(secoes, secao, secaoAnterior, secoesConhecidas);
            }
            if (!secao) return;
            secaoAnterior = secao.id;

            const conhecidos = new Set(dela.itens.map((item) => meuItem.get(item)?.id));
            let anterior = null;
            dela.itens.forEach((item) => {
                const meu = meuItem.get(item);
                if (meu) {
                    if (secao.itens.some((outro) => outro.id === meu.id)) anterior = meu.id;
                    return;
                }
                if (vagas <= 0) {
                    trouxe.fora++;
                    return;
                }
                const novo = comIdLivre(religar(item, destino), idsDeItem, "i");
                inserir(secao.itens, novo, anterior, conhecidos);
                anterior = novo.id;
                vagas--;
                trouxe[parteDoItem(item)]++;
            });
        });
        return secoes;
    }

    // ---------- Juntar ----------

    /*
     * Devolve { jogo, trouxe }. "trouxe" conta o que entrou de cada parte, os itens meus que
     * ganharam algum detalhe ("completados") e os que passaram do limite ("fora").
     */
    function juntar(meu, dele, { modo = MODO.FALTA, partes = TODAS, agora = new Date().toISOString() } = {}) {
        const trouxe = { tarefas: 0, anotacoes: 0, trofeus: 0, completados: 0, fora: 0 };
        const trocar = modo === MODO.ARQUIVO;
        const tudo = saoTodas(partes);

        if (trocar && tudo) {
            // A cópia da capa que já está no aparelho continua servindo
            const mesmaCapa = dele.capa.url && dele.capa.url === meu.capa.url && !dele.capa.imagem;
            return { jogo: { ...dele, id: meu.id, dlcDe: meu.dlcDe, capa: mesmaCapa ? meu.capa : dele.capa }, trouxe: { ...trouxe, ...contar(dele) } };
        }

        const pares = casar(dele.trofeus, meu.trofeus, [[(trofeu) => trofeu.id], [nomeRevelado]]);
        let { trofeus } = meu;
        let destino = new Map([...pares].map(([doArquivo, trofeu]) => [doArquivo.id, trofeu]));
        if (partes.includes("trofeus")) {
            ({ trofeus, destino } = trocar ? trocarTrofeus(dele, pares, trouxe) : juntarTrofeus(meu, dele, pares, trouxe));
        }

        const doGuia = partes.filter((parte) => parte !== "trofeus");
        let { secoes } = meu;
        if (doGuia.length) {
            const outras = TODAS.filter((parte) => parte !== "trofeus" && !doGuia.includes(parte));
            const base = trocar ? secoesCom(meu.secoes, outras) : meu.secoes;
            secoes = juntarSecoes(base, secoesCom(dele.secoes, doGuia), destino, trouxe);
        }

        const semCapa = !meu.capa.url && !meu.capa.imagem;
        const ganhaCapa = tudo && semCapa && Boolean(dele.capa.url || dele.capa.imagem);
        if (ganhaCapa) trouxe.completados++;

        const entrou = temAlgo(trouxe) || trouxe.completados > 0;
        if (!trocar && !entrou) return { jogo: meu, trouxe };
        const jogo = Regras.normalizarJogo({ ...meu, capa: ganhaCapa ? dele.capa : meu.capa, secoes, trofeus, alteradoEm: agora });
        return { jogo, trouxe };
    }

    return Object.freeze({ PARTES, TODAS, MODO, saoTodas, contar, temAlgo, filtrar, casarJogos, juntar });
})(typeof Regras === "undefined" ? require("./regras.js") : Regras); // eslint-disable-line no-undef -- require: só nos testes

if (typeof module !== "undefined" && module.exports) {
    module.exports = Juntar;
}
