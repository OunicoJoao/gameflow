/*
 * tela-trofeus.js
 * A lista de troféus do jogo: níveis, filtros, ocultos, edição e a colagem de uma lista copiada.
 * As regras ficam em guia.js (marcar, editar) e em trofeus.js (ler a lista colada).
 */

/* global Regras, Guia, Trofeus, Elementos */
/* exported TelaTrofeus */
const TelaTrofeus = (function () {
    "use strict";

    const { NIVEIS, NOME_DO_NIVEL, LIMITES } = Regras;
    const { criar: criarElemento, criarIcone, criarBotao, criarCaixa, criarOpcoes, acertarFilhos, criarMemoria } = Elementos;

    const FILTROS = Object.freeze([
        { id: "todos", nome: "Todos", passa: () => true },
        { id: "faltam", nome: "Faltam", passa: (trofeu) => !trofeu.feito },
        { id: "perdiveis", nome: "Perdíveis", passa: (trofeu) => trofeu.perdivel }
    ].map(Object.freeze));

    const $ = (id) => document.getElementById(id);

    function quantos(n, um, varios) {
        return `${n} ${n === 1 ? um : varios}`;
    }

    /*
     * mudar(mudanca, aviso), avisar(texto) e abrirFolha(dialogo): como em tela-guia.js.
     * verNoGuia(tarefaId): leva até a tarefa ligada ao troféu.
     */
    function criar({ mudar, avisar, abrirFolha, verNoGuia }) {
        const raiz = $("trofeus");
        const memoria = criarMemoria();
        let jogo = null;
        let filtro = FILTROS[0];
        let revelados = new Set(); // ocultos que a pessoa pediu para ver; vale até sair do jogo

        // ---------- Lista ----------

        function descricaoCompleta(trofeu) {
            return [trofeu.descricao, Guia.textoDaMeta(trofeu)].filter(Boolean).join(" ");
        }

        function criarLinha(trofeu, tarefa) {
            const linha = criarElemento("li", "trofeu");
            linha.classList.toggle("feito", trofeu.feito);
            const textos = criarElemento("div", "trofeu-textos");
            const nome = criarBotao({ classe: "trofeu-nome", texto: trofeu.nome, rotulo: `Editar troféu ${trofeu.nome}`, foco: `editar:${trofeu.id}`, aoClicar: () => abrirEdicao(trofeu) });
            nome.append(criarIcone("lapis"));
            textos.append(nome);

            const descricao = descricaoCompleta(trofeu);
            if (trofeu.oculto && !trofeu.feito && !revelados.has(trofeu.id)) {
                textos.append(criarBotao({
                    classe: "botao-texto", texto: "Oculto. Mostrar descrição", rotulo: `Mostrar descrição de ${trofeu.nome}`, foco: `revelar:${trofeu.id}`,
                    aoClicar: () => {
                        revelados.add(trofeu.id);
                        desenhar(jogo);
                    }
                }));
            } else if (descricao) textos.append(criarElemento("p", "", descricao));

            if (trofeu.perdivel || tarefa) {
                const marcas = criarElemento("div", "trofeu-marcas");
                if (trofeu.perdivel) marcas.append(criarElemento("span", "marca-perdivel", "Perdível"));
                if (tarefa) marcas.append(criarBotao({ classe: "botao-texto", texto: "Ver no guia", rotulo: `Ver ${trofeu.nome} no guia`, foco: `guia:${trofeu.id}`, aoClicar: () => verNoGuia(tarefa.id) }));
                textos.append(marcas);
            }

            linha.append(
                criarIcone("trofeu", { classe: `icone-trofeu nivel-${trofeu.nivel}`, rotulo: trofeu.nivel ? NOME_DO_NIVEL[trofeu.nivel] : "Nível secreto" }),
                textos,
                criarCaixa({
                    feito: trofeu.feito, rotulo: trofeu.nome, foco: `marcar:${trofeu.id}`,
                    aoClicar: () => mudar((atual) => Guia.marcarTrofeu(atual, trofeu.id, !trofeu.feito), trofeu.feito ? "Troféu desmarcado" : "Troféu conquistado")
                })
            );
            return linha;
        }

        function desenharNiveis() {
            $("trofeus-niveis").replaceChildren(...Guia.contarNiveis(jogo).map(({ nivel, feitos, total }) => {
                const item = criarElemento("li");
                item.append(
                    criarIcone("trofeu", { classe: `icone-trofeu nivel-${nivel}` }),
                    criarElemento("strong", "", `${feitos}/${total}`),
                    criarElemento("span", "", NOME_DO_NIVEL[nivel])
                );
                return item;
            }));
        }

        function desenharFiltros() {
            $("trofeus-filtros").replaceChildren(...FILTROS.map((opcao) => {
                const botao = criarBotao({
                    classe: "etiqueta", texto: opcao.nome, foco: `filtro:${opcao.id}`,
                    aoClicar: () => {
                        filtro = opcao;
                        desenhar(jogo);
                    }
                });
                botao.setAttribute("aria-pressed", String(opcao === filtro));
                return botao;
            }));
        }

        // Secretos ainda não ganhos ficam juntos em uma linha só
        function secretosPendentes() {
            return jogo.trofeus.filter((trofeu) => trofeu.secreto && !trofeu.feito);
        }

        function desenhar(novoJogo) {
            jogo = novoJogo;
            const comFoco = document.activeElement;
            const chave = raiz.contains(comFoco) ? comFoco.dataset.foco : null;

            const vazio = jogo.trofeus.length === 0;
            const secretos = secretosPendentes();
            const tarefas = new Map(jogo.secoes.flatMap((secao) => secao.itens.filter((item) => item.trofeuId).map((item) => [item.trofeuId, item])));
            const visiveis = jogo.trofeus.filter((trofeu) => filtro.passa(trofeu) && !secretos.includes(trofeu));

            $("trofeus-topo").hidden = vazio;
            $("trofeus-vazio").hidden = !vazio;
            desenharNiveis();
            desenharFiltros();
            acertarFilhos($("trofeus-lista"), visiveis.map((trofeu) => {
                const tarefa = tarefas.get(trofeu.id);
                return memoria.usar(trofeu, `${tarefa?.id} ${revelados.has(trofeu.id)}`, () => criarLinha(trofeu, tarefa));
            }));

            const mostrarSecretos = secretos.length > 0 && filtro.id !== "perdiveis";
            $("trofeus-secretos").hidden = !mostrarSecretos;
            $("secretos-texto").textContent = quantos(secretos.length, "troféu secreto", "troféus secretos");
            $("trofeus-nenhum").hidden = vazio || visiveis.length > 0 || mostrarSecretos;
            $("trofeus-nenhum").textContent = filtro.id === "faltam" ? "Nenhum troféu pendente. Parabéns!" : "Nenhum troféu marcado como perdível. Toque no nome de um troféu para marcar.";

            if (document.activeElement !== comFoco && chave) botaoComFoco(chave)?.focus({ preventScroll: true });
        }

        function botaoComFoco(chave) {
            return [...raiz.querySelectorAll("[data-foco]")].find((elemento) => elemento.dataset.foco === chave);
        }

        // Chamada ao chegar em um jogo
        function entrar() {
            filtro = FILTROS[0];
            revelados = new Set();
            memoria.esquecer();
        }

        $("secretos-revelar").addEventListener("click", () => abrirEdicao(secretosPendentes()[0]));
        $("trofeus-novo").addEventListener("click", () => abrirEdicao(null));

        // ---------- Editar ----------

        const folha = $("folha-trofeu");
        const form = $("form-trofeu");
        let editando = null; // { id, foco }; id null: troféu novo

        criarOpcoes($("trofeu-niveis"), "nivel", NIVEIS.map((id) => ({ id, nome: NOME_DO_NIVEL[id] })));

        function abrirEdicao(trofeu) {
            const semNome = !trofeu || trofeu.secreto;
            editando = { id: trofeu?.id ?? null, foco: document.activeElement?.dataset.foco };
            form.reset();
            if (!trofeu) $("trofeu-titulo").textContent = "Novo troféu";
            else $("trofeu-titulo").textContent = trofeu.secreto ? "Revelar troféu" : "Editar troféu";
            $("trofeu-nome").value = semNome ? "" : trofeu.nome;
            $("trofeu-descricao").value = semNome ? "" : trofeu.descricao;
            form.elements.nivel.value = trofeu?.nivel ?? "bronze";
            form.elements.perdivel.checked = trofeu?.perdivel ?? false;
            form.elements.oculto.checked = semNome ? false : trofeu.oculto;
            $("trofeu-excluir").hidden = !trofeu;
            mostrarErro(false);
            abrirFolha(folha);
            folha.scrollTop = 0;
        }

        function mostrarErro(comErro) {
            $("trofeu-erro").hidden = !comErro;
            $("trofeu-nome").setAttribute("aria-invalid", String(comErro));
        }

        form.addEventListener("submit", async (evento) => {
            evento.preventDefault();
            const dados = {
                nome: $("trofeu-nome").value,
                descricao: $("trofeu-descricao").value,
                nivel: form.elements.nivel.value,
                perdivel: form.elements.perdivel.checked,
                oculto: form.elements.oculto.checked
            };
            if (!dados.nome.trim()) {
                mostrarErro(true);
                $("trofeu-nome").focus();
                return;
            }
            const { id } = editando;
            const mudou = await mudar(
                (atual) => (id ? Guia.editarTrofeu(atual, id, dados) : Guia.adicionarTrofeu(atual, dados)),
                id ? "Alterações salvas" : "Troféu adicionado"
            );
            if (mudou === false && !id) avisar(`O limite é de ${LIMITES.TROFEUS} troféus por jogo.`);
            if (mudou !== null) folha.close();
        });

        $("trofeu-excluir").addEventListener("click", async () => {
            const { id } = editando;
            if (await mudar((atual) => Guia.excluirTrofeu(atual, id), "Troféu excluído") !== null) folha.close();
        });

        $("trofeu-cancelar").addEventListener("click", () => folha.close());

        folha.addEventListener("close", () => {
            if (editando?.foco) botaoComFoco(editando.foco)?.focus({ preventScroll: true });
        });

        // ---------- Colar a lista ----------

        const folhaColar = $("folha-colar");
        const campo = $("colar-texto");
        const { FORMATO, SITUACAO } = Trofeus;
        let formato = null;           // escolhido pela pessoa; null: o app decide
        let conferidos = [];
        let fora = new Set();         // posições que a pessoa desmarcou
        let niveisTrocados = new Map(); // posição -> nível

        criarOpcoes($("colar-formatos"), "formato", [
            { id: FORMATO.SEPARADAS, nome: "Em linhas separadas" },
            { id: FORMATO.LINHA, nome: "Tudo na mesma linha" }
        ]);

        function abrirColagem() {
            campo.value = "";
            formato = null;
            lerDoZero();
            abrirFolha(folhaColar);
            campo.focus();
        }

        function lerDoZero() {
            fora = new Set();
            niveisTrocados = new Map();
            desenharConferencia();
        }

        function escolhidos() {
            return conferidos.filter((item, i) => item.situacao === SITUACAO.NOVO && !fora.has(item.secreto ? "secretos" : i));
        }

        function desenharConferencia() {
            const usado = formato ?? Trofeus.detectarFormato(campo.value);
            conferidos = Trofeus.conferir(Trofeus.lerLista(campo.value, usado), jogo.trofeus)
                .map((item, i) => (niveisTrocados.has(i) ? { ...item, nivel: niveisTrocados.get(i) } : item));
            const temLista = conferidos.length > 0;
            const secretos = conferidos.filter((item) => item.secreto);
            const reconhecida = usado === FORMATO.PSNPROFILES;

            campo.rows = temLista ? 3 : 8;
            $("colar-escolha").hidden = !temLista || reconhecida;
            $("colar-formatos").querySelectorAll("input").forEach((opcao) => {
                opcao.checked = opcao.value === usado;
            });
            $("colar-resumo").textContent = temLista
                ? `${reconhecida ? "Lista do PSNProfiles: " : ""}${quantos(conferidos.length, "troféu encontrado", "troféus encontrados")}.`
                : "Você confere tudo antes de adicionar.";

            const novosSecretos = secretos.some((item) => item.situacao === SITUACAO.NOVO);
            $("colar-secretos").hidden = secretos.length === 0;
            $("colar-secretos-topo").replaceChildren(...(secretos.length ? [criarLinhaDaConferencia({
                nome: quantos(secretos.length, "troféu secreto", "troféus secretos"), marcado: !fora.has("secretos"), novo: novosSecretos, chave: "secretos"
            })] : []));

            $("colar-lista").replaceChildren(...conferidos.flatMap((item, i) => (item.secreto ? [] : [criarLinhaDaConferencia({
                nome: item.nome, descricao: descricaoCompleta(item), nivel: item.nivel, marcado: !fora.has(i), novo: item.situacao === SITUACAO.NOVO, chave: i
            })])));

            const total = escolhidos().length;
            $("colar-adicionar").textContent = total ? `Adicionar ${total}` : "Adicionar";
            $("colar-adicionar").disabled = total === 0;
        }

        function criarLinhaDaConferencia({ nome, descricao, nivel, marcado, novo, chave }) {
            const linha = criarElemento("div", "conferencia");
            linha.classList.toggle("fora", !marcado || !novo);
            const textos = criarElemento("div", "conferencia-textos");
            textos.append(criarElemento("strong", "", nome));
            if (descricao) textos.append(criarElemento("span", "", descricao));

            const refazer = (foco) => {
                const rolagem = $("colar-corpo").scrollTop;
                desenharConferencia();
                $("colar-corpo").scrollTop = rolagem;
                folhaColar.querySelector(`[data-foco="${foco}"]`)?.focus({ preventScroll: true });
            };
            if (novo) {
                linha.append(criarCaixa({
                    feito: marcado, rotulo: `Incluir ${nome}`, foco: `incluir:${chave}`,
                    aoClicar: () => {
                        if (!fora.delete(chave)) fora.add(chave);
                        refazer(`incluir:${chave}`);
                    }
                }));
            }
            linha.append(textos);
            if (!novo) linha.append(criarElemento("span", "conferencia-situacao", chave === "secretos" ? "Já existem" : "Já existe"));
            else if (nivel) {
                linha.append(criarBotao({
                    classe: `troca-nivel nivel-${nivel}`, texto: NOME_DO_NIVEL[nivel], rotulo: `Nível de ${nome}: ${NOME_DO_NIVEL[nivel]}. Trocar`, foco: `nivel:${chave}`,
                    aoClicar: () => {
                        // Do mais comum ao mais raro
                        const proximo = NIVEIS[(NIVEIS.indexOf(nivel) + NIVEIS.length - 1) % NIVEIS.length];
                        niveisTrocados.set(chave, proximo);
                        refazer(`nivel:${chave}`);
                    }
                }));
            }
            return linha;
        }

        campo.addEventListener("input", () => {
            formato = null;
            lerDoZero();
        });

        $("colar-formatos").addEventListener("change", (evento) => {
            formato = evento.target.value;
            lerDoZero();
        });

        $("form-colar").addEventListener("submit", async (evento) => {
            evento.preventDefault();
            const total = escolhidos().length;
            if (!total) return;
            // Os que já existem vão junto: é por eles que se sabe que a lista é a mesma
            const enviar = [...escolhidos(), ...conferidos.filter((item) => item.situacao === SITUACAO.EXISTE)];
            let passou = false;
            const mudou = await mudar((atual) => {
                const trofeus = Trofeus.incluir(atual.trofeus, enviar, { novoId: () => Regras.novoId("t"), ligados: Guia.trofeusNoGuia(atual) });
                passou = trofeus.length > LIMITES.TROFEUS;
                return passou ? atual : { ...atual, trofeus };
            }, quantos(total, "troféu adicionado", "troféus adicionados"));
            if (passou) $("colar-resumo").textContent = `O limite é de ${LIMITES.TROFEUS} troféus por jogo. Desmarque alguns.`;
            else if (mudou !== null) folhaColar.close();
        });

        ["trofeus-colar", "trofeus-colar-vazio"].forEach((id) => $(id).addEventListener("click", abrirColagem));
        $("colar-cancelar").addEventListener("click", () => folhaColar.close());

        return Object.freeze({ desenhar, entrar });
    }

    return Object.freeze({ criar });
})();
