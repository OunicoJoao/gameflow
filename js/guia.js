/*
 * guia.js
 * Regras do guia e dos troféus (docs/SPEC.md, seção 3): seções, tarefas, anotações, próximo passo
 * e a ligação entre tarefas e troféus. A leitura da lista colada fica em trofeus.js.
 * Funções puras: recebem o jogo e devolvem um jogo novo. Quando não há o que mudar (o item não
 * existe, o texto está vazio, o limite foi atingido), devolvem o MESMO jogo que receberam.
 */

/* exported Guia */
const Guia = (function (Regras) {
    "use strict";

    const { LIMITES, TIPO_ITEM, novoId } = Regras;

    const PRIMEIRA_SECAO = "Primeira jogada";

    // ---------- Ajudantes ----------

    function limpar(texto, maximo) {
        return String(texto ?? "").trim().slice(0, maximo);
    }

    function ehTarefa(item) {
        return item.tipo === TIPO_ITEM.TAREFA;
    }

    function acharItem(jogo, id) {
        for (const secao of jogo.secoes) {
            const indice = secao.itens.findIndex((item) => item.id === id);
            if (indice >= 0) return { secao, indice, item: secao.itens[indice] };
        }
        return null;
    }

    function contarItens(jogo) {
        return jogo.secoes.reduce((total, secao) => total + secao.itens.length, 0);
    }

    function trocarItem(jogo, id, novo) {
        return {
            ...jogo,
            secoes: jogo.secoes.map((secao) => (secao.itens.some((item) => item.id === id)
                ? { ...secao, itens: secao.itens.map((item) => (item.id === id ? novo : item)) }
                : secao))
        };
    }

    function acharTrofeu(jogo, id) {
        return (id && jogo.trofeus.find((trofeu) => trofeu.id === id)) || null;
    }

    function tarefaDoTrofeu(jogo, trofeuId) {
        for (const secao of jogo.secoes) {
            const tarefa = secao.itens.find((item) => ehTarefa(item) && item.trofeuId === trofeuId);
            if (tarefa) return tarefa;
        }
        return null;
    }

    /*
     * O troféu ligado acompanha a tarefa. Ganhar ou perder a platina muda a situação do jogo. Na
     * DLC, que não tem platina, o que conta é ter todos os troféus.
     */
    function comTrofeu(jogo, trofeuId, feito) {
        const trofeu = acharTrofeu(jogo, trofeuId);
        if (!trofeu || trofeu.feito === feito) return jogo;
        const novo = { ...jogo, trofeus: jogo.trofeus.map((outro) => (outro === trofeu ? { ...outro, feito } : outro)) };
        const conta = jogo.dlcDe ? !feito || novo.trofeus.every((outro) => outro.feito) : trofeu.nivel === "platina";
        if (!conta) return novo;
        if (feito) return { ...novo, situacao: "platinado" };
        return novo.situacao === "platinado" ? { ...novo, situacao: "jogando" } : novo;
    }

    // ---------- Marcar ----------

    // Com a tarefa, vão todas as subtarefas e o troféu
    function marcarTarefa(jogo, id, feito) {
        const item = acharItem(jogo, id)?.item;
        if (!item || !ehTarefa(item) || item.feito === feito) return jogo;
        const novo = { ...item, feito, subtarefas: item.subtarefas.map((sub) => ({ ...sub, feito })) };
        return comTrofeu(trocarItem(jogo, id, novo), item.trofeuId, feito);
    }

    // A tarefa fica feita quando todas as subtarefas estão feitas
    function marcarSubtarefa(jogo, id, subtarefaId, feito) {
        const item = acharItem(jogo, id)?.item;
        const sub = item?.subtarefas?.find((outra) => outra.id === subtarefaId);
        if (!sub || sub.feito === feito) return jogo;
        const subtarefas = item.subtarefas.map((outra) => (outra === sub ? { ...outra, feito } : outra));
        const tudo = subtarefas.every((outra) => outra.feito);
        return comTrofeu(trocarItem(jogo, id, { ...item, feito: tudo, subtarefas }), item.trofeuId, tudo);
    }

    // ---------- Próximo passo e progresso ----------

    /*
     * A primeira tarefa pendente, na ordem do guia. "apoio" é a subtarefa que falta ou a seção.
     * Devolve null se tudo está feito ou se não há tarefas.
     */
    function proximoPasso(jogo) {
        for (const secao of jogo.secoes) {
            const item = secao.itens.find((outro) => ehTarefa(outro) && !outro.feito);
            if (!item) continue;
            const sub = item.subtarefas.find((outra) => !outra.feito);
            return {
                tarefaId: item.id,
                subtarefaId: sub?.id ?? null,
                texto: item.texto,
                apoio: sub ? `Falta: ${sub.texto}` : secao.titulo
            };
        }
        return null;
    }

    function concluirPasso(jogo, passo) {
        return passo.subtarefaId
            ? marcarSubtarefa(jogo, passo.tarefaId, passo.subtarefaId, true)
            : marcarTarefa(jogo, passo.tarefaId, true);
    }

    function temTarefas(jogo) {
        return jogo.secoes.some((secao) => secao.itens.some(ehTarefa));
    }

    // O que mostrar em "próximo passo", em qualquer situação do guia
    function resumo(jogo) {
        const passo = proximoPasso(jogo);
        if (passo) return { rotulo: "Próximo passo", texto: passo.texto, apoio: passo.apoio, passo };
        if (temTarefas(jogo)) {
            return { rotulo: "Tudo feito", texto: "Você terminou este guia", apoio: "Escolha outro jogo ou crie uma nova meta", passo: null };
        }
        return { rotulo: "Guia vazio", texto: "Escreva o primeiro passo", apoio: "Ele aparece aqui quando você criar", passo: null };
    }

    /*
     * O mesmo, para a tela inicial: terminado o guia do jogo, segue para o das DLCs. "dono" é o jogo
     * ou a DLC de onde o passo vem.
     */
    function resumoComDlcs(jogo, dlcs) {
        const doJogo = resumo(jogo);
        const dlc = doJogo.passo ? null : dlcs.find(proximoPasso);
        if (!dlc) return { ...doJogo, dono: jogo };
        const daDlc = resumo(dlc);
        return { ...daDlc, apoio: `${dlc.nome} · ${daDlc.apoio}`, dono: dlc };
    }

    // Cada subtarefa conta 1; tarefa sem subtarefas conta 1; anotação não conta
    function progressoDaSecao(secao) {
        let feitos = 0;
        let total = 0;
        secao.itens.filter(ehTarefa).forEach((item) => {
            const partes = item.subtarefas.length ? item.subtarefas : [item];
            total += partes.length;
            feitos += partes.filter((parte) => parte.feito).length;
        });
        return { feitos, total, porcentagem: total ? (feitos / total) * 100 : 0 };
    }

    // ---------- Adicionar ----------

    // Entra depois de outra seção ou, sem ela, no fim
    function adicionarSecao(jogo, titulo, { depoisDe = null, id = novoId("s") } = {}) {
        const nome = limpar(titulo, LIMITES.TITULO_SECAO);
        if (!nome || jogo.secoes.length >= LIMITES.SECOES) return jogo;
        const indice = jogo.secoes.findIndex((secao) => secao.id === depoisDe);
        const secoes = [...jogo.secoes];
        secoes.splice(indice < 0 ? secoes.length : indice + 1, 0, { id, titulo: nome, itens: [] });
        return { ...jogo, secoes };
    }

    function criarItem(tipo, texto) {
        if (tipo === TIPO_ITEM.TEXTO) return { id: novoId("i"), tipo, texto: limpar(texto, LIMITES.TEXTO) };
        return { id: novoId("i"), tipo: TIPO_ITEM.TAREFA, texto: limpar(texto, LIMITES.TAREFA), feito: false, dica: "", trofeuId: null, subtarefas: [] };
    }

    /*
     * Inclui um ou mais itens no fim da seção. Ou entram todos, ou nenhum.
     * Sem seção (guia vazio), cria a primeira.
     */
    function adicionarItens(jogo, secaoId, tipo, textos) {
        const novos = textos.filter((texto) => limpar(texto, 1)).map((texto) => criarItem(tipo, texto));
        if (!novos.length || contarItens(jogo) + novos.length > LIMITES.ITENS) return jogo;
        const base = jogo.secoes.length ? jogo : adicionarSecao(jogo, PRIMEIRA_SECAO);
        const destino = secaoId ?? base.secoes[0].id;
        if (!base.secoes.some((secao) => secao.id === destino)) return jogo;
        return {
            ...base,
            secoes: base.secoes.map((secao) => (secao.id === destino ? { ...secao, itens: [...secao.itens, ...novos] } : secao))
        };
    }

    /*
     * Uma lista copiada de outro lugar vira uma tarefa por linha, sem os marcadores do começo.
     * Uma linha só fica como foi escrita.
     */
    function separarTarefas(texto) {
        const linhas = String(texto ?? "").split(/\r?\n/).map((linha) => linha.trim()).filter(Boolean);
        if (linhas.length < 2) return linhas;
        return linhas
            .map((linha) => linha.replace(/^(?:[-*•–]\s+)?(?:\[[ xX]?\]\s*|[☐☑✓✔]\s*)?(?:\d{1,3}[.)]\s+)?/, "").trim())
            .filter(Boolean);
    }

    /*
     * Uma tarefa nova já ligada a um troféu livre. O texto traz a descrição, para o próximo passo
     * dizer o que fazer; ela fica de fora na platina (não é uma tarefa) e nos ocultos (spoiler).
     */
    function adicionarTrofeuAoGuia(jogo, secaoId, trofeuId) {
        const trofeu = trofeusLivres(jogo).find((outro) => outro.id === trofeuId);
        if (!trofeu) return jogo;
        const comDescricao = trofeu.descricao && !trofeu.oculto && trofeu.nivel !== "platina";
        const novo = adicionarItens(jogo, secaoId, TIPO_ITEM.TAREFA, [comDescricao ? `${trofeu.nome}: ${trofeu.descricao}` : trofeu.nome]);
        if (novo === jogo) return jogo;
        const secao = novo.secoes.find((outra) => outra.id === (secaoId ?? novo.secoes[0].id));
        const item = secao.itens.at(-1);
        return trocarItem(novo, item.id, { ...item, trofeuId, feito: trofeu.feito });
    }

    // ---------- Troféus ----------

    // Os mesmos na aba de troféus e na lista que liga um troféu a uma tarefa
    const FILTROS_DE_TROFEU = Object.freeze([
        { id: "todos", nome: "Todos", passa: () => true },
        { id: "faltam", nome: "Faltam", passa: (trofeu) => !trofeu.feito },
        { id: "perdiveis", nome: "Perdíveis", passa: (trofeu) => trofeu.perdivel }
    ].map(Object.freeze));

    // Os que podem ser ligados a uma tarefa: já revelados e fora do guia
    function trofeusLivres(jogo) {
        const ligados = trofeusNoGuia(jogo);
        return jogo.trofeus.filter((trofeu) => !trofeu.secreto && !ligados.has(trofeu.id));
    }

    function trofeusNoGuia(jogo) {
        return new Set(jogo.secoes.flatMap((secao) => secao.itens.map((item) => item.trofeuId).filter(Boolean)));
    }

    // Com o troféu, vai a tarefa ligada e as subtarefas dela
    function marcarTrofeu(jogo, id, feito) {
        const tarefa = tarefaDoTrofeu(jogo, id);
        return tarefa ? marcarTarefa(jogo, tarefa.id, feito) : comTrofeu(jogo, id, feito);
    }

    function lerTrofeu({ nome, descricao, nivel, perdivel, oculto }) {
        return {
            nome: limpar(nome, LIMITES.NOME_TROFEU),
            descricao: limpar(descricao, LIMITES.DESCRICAO_TROFEU),
            nivel: Regras.NIVEIS.includes(nivel) ? nivel : "bronze",
            perdivel: perdivel === true,
            oculto: oculto === true
        };
    }

    function adicionarTrofeu(jogo, dados) {
        const trofeu = lerTrofeu(dados);
        if (!trofeu.nome || jogo.trofeus.length >= LIMITES.TROFEUS) return jogo;
        return { ...jogo, trofeus: [...jogo.trofeus, { id: novoId("t"), ...trofeu, feito: false, secreto: false, meta: null }] };
    }

    // Dar nome a um troféu secreto também é editar: ele deixa de ser secreto
    function editarTrofeu(jogo, id, dados) {
        const trofeu = acharTrofeu(jogo, id);
        const novo = lerTrofeu(dados);
        if (!trofeu || !novo.nome) return jogo;
        return { ...jogo, trofeus: jogo.trofeus.map((outro) => (outro === trofeu ? { ...outro, ...novo, secreto: false } : outro)) };
    }

    // A tarefa ligada continua no guia, com a mesma situação
    function excluirTrofeu(jogo, id) {
        if (!acharTrofeu(jogo, id)) return jogo;
        const tarefa = tarefaDoTrofeu(jogo, id);
        const base = tarefa ? trocarItem(jogo, tarefa.id, { ...tarefa, trofeuId: null }) : jogo;
        return { ...base, trofeus: base.trofeus.filter((trofeu) => trofeu.id !== id) };
    }

    // Ganhos e total de cada nível; os secretos ficam fora
    function contarNiveis(jogo) {
        return Regras.NIVEIS.map((nivel) => {
            const deste = jogo.trofeus.filter((trofeu) => trofeu.nivel === nivel && !trofeu.secreto);
            return { nivel, feitos: deste.filter((trofeu) => trofeu.feito).length, total: deste.length };
        });
    }

    // "Meta: 14", só quando a descrição ainda não traz esse número
    function textoDaMeta(trofeu) {
        if (!trofeu.meta || trofeu.descricao.replace(/[.,]/g, "").includes(String(trofeu.meta))) return "";
        return `Meta: ${trofeu.meta.toLocaleString("pt-BR")}`;
    }

    // ---------- Editar e excluir ----------

    function editarSecao(jogo, id, titulo) {
        const nome = limpar(titulo, LIMITES.TITULO_SECAO);
        const atual = jogo.secoes.find((secao) => secao.id === id);
        if (!nome || !atual || atual.titulo === nome) return jogo;
        return { ...jogo, secoes: jogo.secoes.map((secao) => (secao === atual ? { ...secao, titulo: nome } : secao)) };
    }

    function editarTexto(jogo, id, texto) {
        const item = acharItem(jogo, id)?.item;
        const novo = limpar(texto, LIMITES.TEXTO);
        if (!item || item.tipo !== TIPO_ITEM.TEXTO || !novo || novo === item.texto) return jogo;
        return trocarItem(jogo, id, { ...item, texto: novo });
    }

    /*
     * dados: { texto, dica, subtarefas: [{ id?, texto, feito }], trofeuId }
     * Um troféu já ganho deixa tudo feito, inclusive as subtarefas novas: editar nunca tira um
     * troféu. Sem subtarefas e sem troféu, a tarefa mantém a situação que tinha.
     */
    function editarTarefa(jogo, id, dados) {
        const item = acharItem(jogo, id)?.item;
        const texto = limpar(dados.texto, LIMITES.TAREFA);
        if (!item || !ehTarefa(item) || !texto) return jogo;

        const subtarefas = (dados.subtarefas ?? [])
            .map((sub) => ({ id: sub.id || novoId("u"), texto: limpar(sub.texto, LIMITES.TAREFA), feito: sub.feito === true }))
            .filter((sub) => sub.texto);
        const dono = dados.trofeuId ? tarefaDoTrofeu(jogo, dados.trofeuId) : null;
        const trofeu = !dono || dono === item ? acharTrofeu(jogo, dados.trofeuId) : null;

        const subtarefasFeitas = subtarefas.length > 0 && subtarefas.every((sub) => sub.feito);
        let feito = subtarefas.length ? subtarefasFeitas : item.feito;
        if (trofeu) feito = trofeu.feito || subtarefasFeitas;

        const novo = {
            ...item,
            texto,
            feito,
            dica: limpar(dados.dica, LIMITES.DICA),
            trofeuId: trofeu ? trofeu.id : null,
            subtarefas: feito ? subtarefas.map((sub) => ({ ...sub, feito: true })) : subtarefas
        };
        return comTrofeu(trocarItem(jogo, id, novo), novo.trofeuId, feito);
    }

    // O troféu ligado continua no jogo, com a mesma situação
    function excluirItem(jogo, id) {
        if (!acharItem(jogo, id)) return jogo;
        return { ...jogo, secoes: jogo.secoes.map((secao) => ({ ...secao, itens: secao.itens.filter((item) => item.id !== id) })) };
    }

    function excluirSecao(jogo, id) {
        const secoes = jogo.secoes.filter((secao) => secao.id !== id);
        return secoes.length === jogo.secoes.length ? jogo : { ...jogo, secoes };
    }

    // ---------- Organizar ----------

    // Coloca o item em uma posição de uma seção (contada sem ele). Usada ao arrastar.
    function colocarItem(jogo, id, secaoId, posicao) {
        const achado = acharItem(jogo, id);
        if (!achado || !jogo.secoes.some((secao) => secao.id === secaoId)) return jogo;
        const tamanho = jogo.secoes.find((secao) => secao.id === secaoId).itens.filter((item) => item.id !== id).length;
        const destino = Math.max(0, Math.min(posicao, tamanho));
        if (achado.secao.id === secaoId && achado.indice === destino) return jogo;
        return {
            ...jogo,
            secoes: jogo.secoes.map((secao) => {
                const itens = secao.itens.filter((item) => item.id !== id);
                if (secao.id === secaoId) itens.splice(destino, 0, achado.item);
                return itens.length === secao.itens.length && secao.id !== secaoId ? secao : { ...secao, itens };
            })
        };
    }

    // passo: -1 sobe, 1 desce. Na borda da seção, o item passa para a seção vizinha.
    function moverItem(jogo, id, passo) {
        const achado = acharItem(jogo, id);
        if (!achado) return jogo;
        const destino = achado.indice + passo;
        if (destino >= 0 && destino < achado.secao.itens.length) return colocarItem(jogo, id, achado.secao.id, destino);
        const vizinha = jogo.secoes[jogo.secoes.indexOf(achado.secao) + passo];
        return vizinha ? colocarItem(jogo, id, vizinha.id, passo < 0 ? vizinha.itens.length : 0) : jogo;
    }

    function moverSecao(jogo, id, passo) {
        const indice = jogo.secoes.findIndex((secao) => secao.id === id);
        const destino = indice + passo;
        if (indice < 0 || destino < 0 || destino >= jogo.secoes.length) return jogo;
        const secoes = [...jogo.secoes];
        secoes.splice(destino, 0, secoes.splice(indice, 1)[0]);
        return { ...jogo, secoes };
    }

    // ---------- Links ----------

    // Separa os endereços https do resto: [{ texto }, { texto, url }, ...]
    function partesComLinks(texto) {
        const partes = [];
        let fim = 0;
        for (const achado of String(texto ?? "").matchAll(/https:\/\/[^\s<>"]+/g)) {
            // Pontuação no fim é da frase, não do endereço
            const endereco = achado[0].replace(/[.,;:!?'*\]}]+$/, "").replace(/^([^(]*)\)+$/, "$1");
            if (!URL.canParse(endereco)) continue;
            if (achado.index > fim) partes.push({ texto: texto.slice(fim, achado.index) });
            partes.push({ texto: endereco, url: endereco });
            fim = achado.index + endereco.length;
        }
        if (fim < String(texto ?? "").length) partes.push({ texto: texto.slice(fim) });
        return partes;
    }

    return Object.freeze({
        acharItem,
        acharTrofeu,
        tarefaDoTrofeu,
        contarItens,
        marcarTarefa,
        marcarSubtarefa,
        proximoPasso,
        concluirPasso,
        temTarefas,
        resumo,
        resumoComDlcs,
        progressoDaSecao,
        adicionarSecao,
        adicionarItens,
        separarTarefas,
        adicionarTrofeuAoGuia,
        FILTROS_DE_TROFEU,
        trofeusLivres,
        trofeusNoGuia,
        marcarTrofeu,
        adicionarTrofeu,
        editarTrofeu,
        excluirTrofeu,
        contarNiveis,
        textoDaMeta,
        editarSecao,
        editarTexto,
        editarTarefa,
        excluirItem,
        excluirSecao,
        colocarItem,
        moverItem,
        moverSecao,
        partesComLinks
    });
})(typeof Regras === "undefined" ? require("./regras.js") : Regras); // eslint-disable-line no-undef -- require: só nos testes

if (typeof module !== "undefined" && module.exports) {
    module.exports = Guia;
}
