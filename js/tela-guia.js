/*
 * tela-guia.js
 * A tela do guia: desenha seções e itens, e cuida de adicionar, editar e organizar.
 * As regras ficam em guia.js. Quem grava é o app.js, pela função "mudar" recebida em criar().
 */

/* global Regras, Guia, Arrastar, Elementos, Escolha */
/* exported TelaGuia */
const TelaGuia = (function () {
    "use strict";

    const { LIMITES, TIPO_ITEM } = Regras;
    const { criar: criarElemento, criarIcone, criarBotao, criarCaixa, acertarFilhos, criarMemoria } = Elementos;
    const MODO = Object.freeze({ TAREFA: "tarefa", TROFEU: "trofeu", TEXTO: "texto", SECAO: "secao" });

    // O que o menu "/" oferece
    const OPCOES = Object.freeze([
        { modo: MODO.TAREFA, nome: "Tarefa", detalhe: "Algo para fazer", termos: "tarefa fazer todo" },
        { modo: MODO.TROFEU, nome: "Troféu", detalhe: "Da lista do jogo", termos: "trofeu conquista" },
        { modo: MODO.TEXTO, nome: "Texto", detalhe: "Anotação livre", termos: "texto anotacao nota" },
        { modo: MODO.SECAO, nome: "Seção", detalhe: "Um novo título", termos: "secao titulo" }
    ].map(Object.freeze));

    const DICA_DO_CAMPO = Object.freeze({
        [MODO.TAREFA]: "Nova tarefa, ou / para mais",
        [MODO.TROFEU]: "Procure um troféu",
        [MODO.TEXTO]: "Escreva sua anotação",
        [MODO.SECAO]: "Nome da seção"
    });

    const PAUSA_DO_FEITO = 400; // um toque duplo em "Feito" não conclui dois passos

    const $ = (id) => document.getElementById(id);

    function escreverComLinks(elemento, texto) {
        Guia.partesComLinks(texto).forEach((parte) => {
            if (!parte.url) {
                elemento.append(parte.texto);
                return;
            }
            const link = criarElemento("a", "", parte.texto);
            link.href = parte.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            elemento.append(link);
        });
        return elemento;
    }

    /*
     * mudar(mudanca, aviso): grava o que mudanca(jogo) devolver e redesenha; responde se mudou algo.
     * Com aviso, a pessoa pode desfazer. abrirFolha(dialogo) abre uma janela por cima da tela.
     */
    function criar({ mudar, avisar, abrirFolha }) {
        const raiz = $("guia");
        const lugarDasSecoes = $("guia-secoes");
        const compositor = $("compositor");
        const campo = $("compositor-campo");
        const menu = $("compositor-menu");

        let jogo = null;
        let abertos = new Set();   // tarefas com os detalhes à vista
        let organizando = false;
        let compondo = null;       // { secaoId, modo }: onde está o campo de adicionar
        let destaque = 0;          // opção escolhida no menu "/"

        const memoria = criarMemoria();

        // Arrastar mexe nos elementos por fora: aí é preciso refazer
        function desenharDoZero() {
            memoria.esquecer();
            desenhar(jogo);
        }

        function botaoComFoco(chave) {
            return [...raiz.querySelectorAll("[data-foco]")].find((elemento) => elemento.dataset.foco === chave);
        }

        // ---------- Itens ----------

        function criarTarefa(item) {
            const elemento = criarElemento("div", "item");
            elemento.dataset.item = item.id;
            elemento.classList.toggle("feito", item.feito);
            const aberto = abertos.has(item.id);
            const trofeu = Guia.acharTrofeu(jogo, item.trofeuId);
            const temDetalhes = Boolean(item.dica || item.subtarefas.length || trofeu);

            const linha = criarElemento("div", "item-linha");
            const abrir = criarBotao({
                classe: "item-abrir",
                foco: `abrir:${item.id}`,
                aoClicar: () => {
                    if (!abertos.delete(item.id)) abertos.add(item.id);
                    desenhar(jogo);
                }
            });
            abrir.setAttribute("aria-expanded", String(aberto));
            abrir.append(criarElemento("span", "item-texto", item.texto));
            if (item.subtarefas.length) {
                const feitas = item.subtarefas.filter((sub) => sub.feito).length;
                abrir.append(criarElemento("span", "item-conta", `${feitas}/${item.subtarefas.length}`));
            }
            if (trofeu) abrir.append(criarIcone("trofeu", { classe: `icone-trofeu nivel-${trofeu.nivel}`, rotulo: `Troféu de ${trofeu.nivel}` }));
            if (temDetalhes) abrir.append(criarIcone("abrir"));
            linha.append(criarCaixa({
                feito: item.feito,
                rotulo: item.texto,
                foco: `marcar:${item.id}`,
                aoClicar: () => mudar((atual) => Guia.marcarTarefa(atual, item.id, !item.feito), item.feito ? "Tarefa reaberta" : "Tarefa concluída")
            }), abrir);
            elemento.append(linha);

            if (aberto) {
                const detalhes = criarElemento("div", "detalhes");
                if (trofeu) detalhes.append(...criarDetalheDoTrofeu(trofeu, item.texto));
                if (item.dica) detalhes.append(escreverComLinks(criarElemento("p", "dica"), item.dica));
                item.subtarefas.forEach((sub) => detalhes.append(criarCaixa({
                    feito: sub.feito,
                    texto: sub.texto,
                    classe: "subtarefa",
                    foco: `sub:${sub.id}`,
                    aoClicar: () => mudar((atual) => Guia.marcarSubtarefa(atual, item.id, sub.id, !sub.feito), sub.feito ? "Subtarefa reaberta" : "Subtarefa concluída")
                })));
                detalhes.append(criarBotao({ classe: "botao-discreto", icone: "lapis", texto: "Editar tarefa", foco: `editar:${item.id}`, aoClicar: () => abrirEdicao(MODO.TAREFA, item) }));
                elemento.append(detalhes);
            }
            return elemento;
        }

        // Só o que o texto da tarefa ainda não diz; devolve uma lista vazia se não faltar nada
        function criarDetalheDoTrofeu(trofeu, texto) {
            const descricao = trofeu.oculto && !trofeu.feito ? "Descrição oculta" : [trofeu.descricao, Guia.textoDaMeta(trofeu)].filter(Boolean).join(" ");
            if (texto.includes(trofeu.nome) && texto.includes(descricao)) return [];
            const elemento = criarElemento("p", "detalhe-trofeu");
            elemento.append(criarElemento("strong", "", trofeu.nome));
            if (descricao) elemento.append(criarElemento("span", "", descricao));
            return [elemento];
        }

        function criarAnotacao(item) {
            const elemento = criarElemento("div", "anotacao");
            elemento.dataset.item = item.id;
            elemento.append(
                escreverComLinks(criarElemento("p"), item.texto),
                criarBotao({ classe: "botao-icone", icone: "lapis", rotulo: "Editar anotação", foco: `editar:${item.id}`, aoClicar: () => abrirEdicao(MODO.TEXTO, item) })
            );
            return elemento;
        }

        function criarSetas(nome, foco, mover) {
            const setas = criarElemento("span", "setas");
            setas.append(
                criarBotao({ classe: "botao-icone", icone: "subir", rotulo: `Subir ${nome}`, foco: `subir:${foco}`, aoClicar: () => mudar((atual) => mover(atual, -1), "Ordem alterada") }),
                criarBotao({ classe: "botao-icone", icone: "descer", rotulo: `Descer ${nome}`, foco: `descer:${foco}`, aoClicar: () => mudar((atual) => mover(atual, 1), "Ordem alterada") })
            );
            return setas;
        }

        function criarLinhaDeOrganizar(item) {
            const linha = criarElemento("div", "linha-organizar");
            linha.dataset.item = item.id;
            linha.classList.toggle("eh-texto", item.tipo === TIPO_ITEM.TEXTO);
            linha.append(
                criarIcone("pegar"),
                criarElemento("span", "", item.texto),
                criarSetas(item.texto, item.id, (atual, passo) => Guia.moverItem(atual, item.id, passo))
            );
            return linha;
        }

        // ---------- Seções ----------

        function criarBarra(porcentagem) {
            const barra = criarElemento("div", "barra");
            const cheio = criarElemento("div");
            cheio.style.width = `${porcentagem}%`;
            barra.append(cheio);
            return barra;
        }

        function criarSecao(secao) {
            const progresso = Guia.progressoDaSecao(secao);
            const elemento = criarElemento("section", "secao");
            elemento.dataset.secao = secao.id;

            const topo = criarElemento("div", "secao-topo");
            const titulo = criarElemento("h2", "titulo");
            titulo.append(criarBotao({
                classe: "secao-titulo",
                texto: secao.titulo,
                rotulo: `Editar seção ${secao.titulo}`,
                foco: `editar:${secao.id}`,
                aoClicar: () => abrirEdicao(MODO.SECAO, { id: secao.id, texto: secao.titulo })
            }));
            titulo.firstChild.append(criarIcone("lapis"));
            topo.append(titulo, organizando
                ? criarSetas(`seção ${secao.titulo}`, secao.id, (atual, passo) => Guia.moverSecao(atual, secao.id, passo))
                : criarElemento("span", "secao-conta", `${progresso.feitos}/${progresso.total}`));

            elemento.append(topo, criarBarra(progresso.porcentagem), criarElemento("div", "secao-itens"));
            if (!organizando && compondo?.secaoId !== secao.id) {
                elemento.append(criarBotao({
                    classe: "botao-discreto", icone: "mais", texto: "Adicionar", rotulo: `Adicionar em ${secao.titulo}`,
                    foco: `adicionar:${secao.id}`, aoClicar: () => comporEm(secao.id, MODO.TAREFA)
                }));
            }
            return elemento;
        }

        function itemPronto(item) {
            const trofeu = Guia.acharTrofeu(jogo, item.trofeuId);
            const doTrofeu = trofeu ? JSON.stringify([trofeu.nome, trofeu.descricao, trofeu.nivel, trofeu.oculto]) : "";
            return memoria.usar(item, `${organizando} ${abertos.has(item.id)} ${doTrofeu}`, () => {
                if (organizando) return criarLinhaDeOrganizar(item);
                return item.tipo === TIPO_ITEM.TEXTO ? criarAnotacao(item) : criarTarefa(item);
            });
        }

        /*
         * Um elemento só pode estar em um lugar. Ao desfazer, a seção de antes volta, mas os itens e o
         * campo de adicionar podem ter ido para a seção mais nova: por isso o conteúdo é sempre conferido.
         */
        function secaoPronta(secao) {
            const aqui = compondo?.secaoId === secao.id;
            const elemento = memoria.usar(secao, `${organizando} ${aqui}`, () => criarSecao(secao));
            acertarFilhos(elemento.querySelector(".secao-itens"), secao.itens.map(itemPronto));
            if (aqui && compositor.parentElement !== elemento) elemento.append(compositor);
            return elemento;
        }

        function desenharIndice() {
            const organizar = criarBotao({
                classe: "etiqueta", icone: "organizar", rotulo: organizando ? "Concluir organização" : "Organizar guia",
                texto: organizando ? "Concluir" : "", foco: "organizar",
                aoClicar: () => {
                    organizando = !organizando;
                    compondo = null;
                    desenhar(jogo);
                }
            });
            organizar.setAttribute("aria-pressed", String(organizando));
            $("guia-indice").hidden = jogo.secoes.length === 0;
            $("guia-indice").replaceChildren(organizar, ...jogo.secoes.map((secao) => {
                const { feitos, total } = Guia.progressoDaSecao(secao);
                const botao = criarBotao({ classe: "etiqueta", texto: secao.titulo, foco: `ir:${secao.id}`, aoClicar: () => irPara(`[data-secao="${CSS.escape(secao.id)}"]`) });
                botao.append(" ", criarElemento("strong", "", `${feitos}/${total}`));
                return botao;
            }));
        }

        function irPara(seletor) {
            lugarDasSecoes.querySelector(seletor)?.scrollIntoView({
                behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                block: "start"
            });
        }

        // ---------- Tela inteira ----------

        function desenhar(novoJogo) {
            jogo = novoJogo;
            const vazio = jogo.secoes.length === 0;
            if (vazio) {
                organizando = false;
                compondo ??= { secaoId: null, modo: MODO.TAREFA };
                compondo.secaoId = null;
            } else if (compondo?.secaoId && !jogo.secoes.some((secao) => secao.id === compondo.secaoId)) {
                compondo = null; // a seção foi excluída
            }

            const comFoco = document.activeElement;
            const chave = raiz.contains(comFoco) ? comFoco.dataset.foco : null;
            const escrevendo = comFoco === campo;

            const listaDoIndice = $("guia-indice").scrollLeft;
            desenharIndice();
            $("guia-indice").scrollLeft = listaDoIndice;
            $("guia-vazio").hidden = !vazio;
            $("nova-secao").hidden = vazio || organizando || (compondo !== null && compondo.secaoId === null);
            raiz.classList.toggle("organizando", organizando);

            acertarFilhos(lugarDasSecoes, jogo.secoes.map(secaoPronta));
            if (!compondo) compositor.remove();
            else if (compondo.secaoId === null && compositor.parentElement !== $("guia-fim")) $("guia-fim").prepend(compositor);
            if (compondo) mostrarCompositor();
            desenharProximo();

            if (document.activeElement === comFoco) return; // o elemento não foi refeito
            if (escrevendo && compondo) campo.focus({ preventScroll: true });
            else if (chave) botaoComFoco(chave)?.focus({ preventScroll: true });
        }

        // Abre os detalhes de uma tarefa e leva até ela
        function verTarefa(id) {
            organizando = false;
            abertos.add(id);
            desenhar(jogo);
            irPara(`[data-item="${CSS.escape(id)}"]`);
            botaoComFoco(`abrir:${id}`)?.focus({ preventScroll: true });
        }

        // Chamada ao chegar na tela
        function entrar(novoJogo) {
            if (jogo?.id !== novoJogo.id) abertos = new Set();
            organizando = false;
            compondo = null;
            campo.value = "";
        }

        // ---------- Próximo passo ----------

        let passoMostrado = null;
        let feitoEm = 0;

        function desenharProximo() {
            const { rotulo, texto, apoio, passo } = Guia.resumo(jogo);
            const mostrar = Guia.temTarefas(jogo) && !organizando && !compondo;
            passoMostrado = passo;
            $("proximo").hidden = !mostrar;
            $("tela-jogo").classList.toggle("com-barra", mostrar);
            $("proximo-rotulo").textContent = rotulo;
            $("proximo-texto").textContent = texto;
            $("proximo-apoio").textContent = apoio;
            $("proximo-ir").disabled = !passo;
            $("proximo-feito").hidden = !passo;
        }

        $("proximo-feito").addEventListener("click", () => {
            const passo = passoMostrado;
            if (!passo || Date.now() - feitoEm < PAUSA_DO_FEITO) return;
            feitoEm = Date.now();
            mudar((atual) => Guia.concluirPasso(atual, passo), passo.subtarefaId ? "Subtarefa concluída" : "Tarefa concluída");
        });

        $("proximo-ir").addEventListener("click", () => {
            if (!passoMostrado) return;
            verTarefa(passoMostrado.tarefaId);
        });

        // ---------- Adicionar ----------

        function comporEm(secaoId, modo) {
            compondo = { secaoId, modo };
            campo.value = "";
            desenhar(jogo);
            campo.focus();
            compositor.scrollIntoView({ block: "nearest" });
        }

        function fecharCompositor() {
            const secaoId = compondo?.secaoId;
            compondo = null;
            campo.value = "";
            desenhar(jogo);
            (secaoId ? botaoComFoco(`adicionar:${secaoId}`) : $("nova-secao")).focus({ preventScroll: true });
        }

        function semAcento(texto) {
            return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        }

        // O que aparece abaixo do campo: os tipos, depois de "/", ou os troféus que ainda não estão no guia
        function opcoesDoMenu() {
            if (campo.value.startsWith("/") && !campo.value.includes("\n")) {
                const termo = semAcento(campo.value.slice(1));
                return OPCOES.filter((opcao) => opcao.termos.split(" ").some((palavra) => palavra.startsWith(termo)))
                    .map((opcao) => ({ chave: opcao.modo, nome: opcao.nome, detalhe: opcao.detalhe, usar: () => escolherModo(opcao.modo) }));
            }
            if (compondo?.modo !== MODO.TROFEU) return [];
            const palavras = semAcento(campo.value).split(/\s+/).filter(Boolean);
            return Guia.trofeusLivres(jogo).filter((trofeu) => {
                const textos = semAcento(`${trofeu.nome} ${trofeu.oculto ? "" : trofeu.descricao}`);
                return palavras.every((palavra) => textos.includes(palavra));
            }).map((trofeu) => ({
                chave: trofeu.id, nome: trofeu.nome, detalhe: trofeu.oculto ? "Oculto" : trofeu.descricao, nivel: trofeu.nivel, usar: () => incluirTrofeu(trofeu.id)
            }));
        }

        function mostrarCompositor() {
            const opcoes = opcoesDoMenu();
            const semTrofeu = compondo.modo === MODO.TROFEU && opcoes.length === 0;
            destaque = Math.min(destaque, Math.max(0, opcoes.length - 1));
            menu.hidden = opcoes.length === 0;
            $("compositor-nada").hidden = !semTrofeu;
            if (semTrofeu) {
                $("compositor-nada").textContent = Guia.trofeusLivres(jogo).length
                    ? "Nenhum troféu com esse nome."
                    : "Nenhum troféu livre. Cole a lista na parte de troféus ou revele os secretos.";
            }
            menu.replaceChildren(...opcoes.map((opcao, i) => {
                const botao = criarBotao({ classe: "opcao", aoClicar: opcao.usar });
                botao.id = `opcao-${opcao.chave}`;
                botao.setAttribute("role", "option");
                botao.setAttribute("aria-selected", String(i === destaque));
                botao.tabIndex = -1;
                if (opcao.nivel) botao.append(criarIcone("trofeu", { classe: `icone-trofeu nivel-${opcao.nivel}`, rotulo: Regras.NOME_DO_NIVEL[opcao.nivel] }));
                const textos = criarElemento("span", "opcao-textos");
                textos.append(criarElemento("strong", "", opcao.nome), criarElemento("span", "", opcao.detalhe));
                botao.append(textos);
                return botao;
            }));
            menu.children[destaque]?.scrollIntoView({ block: "nearest" });
            if (opcoes.length) campo.setAttribute("aria-activedescendant", `opcao-${opcoes[destaque].chave}`);
            else campo.removeAttribute("aria-activedescendant");

            const quantas = compondo.modo === MODO.TAREFA ? Guia.separarTarefas(campo.value).length : 1;
            campo.placeholder = DICA_DO_CAMPO[compondo.modo];
            campo.setAttribute("aria-label", DICA_DO_CAMPO[compondo.modo]);
            $("compositor-incluir").textContent = quantas > 1 ? `Incluir ${quantas}` : "Incluir";
            // No guia vazio, o campo está sempre à vista
            $("compositor-fechar").hidden = jogo.secoes.length === 0;
            campo.style.height = "auto";
            campo.style.height = `${campo.scrollHeight}px`;
        }

        // Continua escolhendo troféus, para incluir vários seguidos
        async function incluirTrofeu(trofeuId) {
            const { secaoId } = compondo;
            campo.value = "";
            const mudou = await mudar((atual) => Guia.adicionarTrofeuAoGuia(atual, secaoId, trofeuId));
            if (mudou) compondo = { secaoId: secaoId ?? jogo.secoes[0].id, modo: MODO.TROFEU };
            else if (mudou === false) avisar(`O limite é de ${LIMITES.ITENS} itens por jogo.`);
            desenhar(jogo);
            campo.focus({ preventScroll: true });
            compositor.scrollIntoView({ block: "nearest" });
        }

        function escolherModo(modo) {
            compondo.modo = modo;
            campo.value = "";
            destaque = 0;
            mostrarCompositor();
            campo.focus();
        }

        async function incluir() {
            const opcoes = opcoesDoMenu();
            if (opcoes.length) {
                opcoes[destaque].usar();
                return;
            }
            const escrito = campo.value;
            if (!escrito.trim() || compondo.modo === MODO.TROFEU) return;
            const { secaoId, modo } = compondo;
            campo.value = ""; // já livre para a próxima, enquanto esta é gravada

            let mudou;
            if (modo === MODO.SECAO) {
                const id = Regras.novoId("s");
                mudou = await mudar((atual) => Guia.adicionarSecao(atual, escrito.replace(/\s+/g, " "), { depoisDe: secaoId, id }));
                if (mudou) compondo = { secaoId: id, modo: MODO.TAREFA };
            } else {
                const textos = modo === MODO.TEXTO ? [escrito] : Guia.separarTarefas(escrito);
                // Incluir uma tarefa não mostra aviso, para não cobrir o campo; várias de uma vez, sim
                mudou = await mudar((atual) => Guia.adicionarItens(atual, secaoId, modo, textos), textos.length > 1 ? `${textos.length} tarefas incluídas` : "");
                if (mudou) compondo = { secaoId: secaoId ?? jogo.secoes[0].id, modo: MODO.TAREFA };
            }
            if (mudou === false) {
                campo.value = escrito;
                avisar(modo === MODO.SECAO ? `O limite é de ${LIMITES.SECOES} seções por jogo.` : `O limite é de ${LIMITES.ITENS} itens por jogo.`);
            } else if (mudou === null) campo.value = escrito; // não gravou: o app já avisou
            desenhar(jogo);
            campo.focus({ preventScroll: true });
            compositor.scrollIntoView({ block: "nearest" });
        }

        compositor.addEventListener("submit", (evento) => {
            evento.preventDefault();
            incluir();
        });

        campo.addEventListener("input", () => {
            destaque = 0;
            mostrarCompositor();
        });

        campo.addEventListener("keydown", (evento) => {
            if (evento.isComposing) return;
            const quantas = menu.hidden ? 0 : menu.children.length;
            if (evento.key === "Enter" && !evento.shiftKey) {
                evento.preventDefault();
                incluir();
            } else if (quantas && (evento.key === "ArrowDown" || evento.key === "ArrowUp")) {
                evento.preventDefault();
                destaque = (destaque + (evento.key === "ArrowDown" ? 1 : quantas - 1)) % quantas;
                mostrarCompositor();
            } else if (evento.key === "Escape") {
                evento.preventDefault();
                if (campo.value.startsWith("/")) {
                    campo.value = "";
                    mostrarCompositor();
                } else if (compondo.modo === MODO.TROFEU) {
                    escolherModo(MODO.TAREFA);
                } else if (jogo.secoes.length) fecharCompositor();
            }
        });

        $("compositor-fechar").addEventListener("click", fecharCompositor);
        $("nova-secao").addEventListener("click", () => comporEm(null, MODO.SECAO));

        // ---------- Editar ----------

        const folha = $("folha-item");
        const campoLinha = $("item-linha");
        const campoBloco = $("item-bloco");
        let editando = null; // { modo, id, foco }

        const TEXTOS_DA_EDICAO = Object.freeze({
            [MODO.TAREFA]: { titulo: "Editar tarefa", rotulo: "Tarefa", excluir: "Excluir tarefa", excluida: "Tarefa excluída" },
            [MODO.TEXTO]: { titulo: "Editar anotação", rotulo: "Anotação", excluir: "Excluir anotação", excluida: "Anotação excluída" },
            [MODO.SECAO]: { titulo: "Editar seção", rotulo: "Nome da seção", excluir: "Excluir seção e suas tarefas", excluida: "Seção excluída" }
        });

        function campoDaEdicao() {
            return editando.modo === MODO.TEXTO ? campoBloco : campoLinha;
        }

        function abrirEdicao(modo, item) {
            const textos = TEXTOS_DA_EDICAO[modo];
            editando = { modo, id: item.id, foco: document.activeElement?.dataset.foco };
            $("item-titulo").textContent = textos.titulo;
            $("item-excluir").textContent = textos.excluir;
            campoLinha.hidden = modo === MODO.TEXTO;
            campoBloco.hidden = modo !== MODO.TEXTO;
            campoLinha.maxLength = modo === MODO.SECAO ? LIMITES.TITULO_SECAO : LIMITES.TAREFA;
            $("item-rotulo").textContent = textos.rotulo;
            $("item-rotulo").htmlFor = campoDaEdicao().id;
            campoDaEdicao().value = item.texto;
            mostrarErro(false);

            $("item-so-tarefa").hidden = modo !== MODO.TAREFA;
            if (modo === MODO.TAREFA) listarTrofeus(item.trofeuId);
            $("item-dica").value = item.dica ?? "";
            $("item-subtarefas").replaceChildren(...(item.subtarefas ?? []).map(criarCampoDeSubtarefa));
            abrirFolha(folha);
            folha.scrollTop = 0;
        }

        const escolhaDeTrofeu = Escolha.criar($("item-trofeu"), {
            rotulo: $("item-trofeu-rotulo"),
            dicaDaBusca: "Procurar um troféu",
            filtros: Guia.FILTROS_DE_TROFEU.map(({ id, nome, passa }) => ({ id, nome, passa: (opcao) => passa(opcao.trofeu) }))
        });

        // Os livres e o que já está ligado a esta tarefa
        function listarTrofeus(atual) {
            const livres = new Set(Guia.trofeusLivres(jogo).map((trofeu) => trofeu.id));
            const opcoes = jogo.trofeus.filter((trofeu) => livres.has(trofeu.id) || trofeu.id === atual);
            escolhaDeTrofeu.definir([{ id: "", nome: "Nenhum", fixa: true }, ...opcoes.map((trofeu) => ({
                id: trofeu.id,
                trofeu,
                nome: trofeu.nome,
                detalhe: trofeu.oculto && !trofeu.feito ? "Oculto" : trofeu.descricao,
                icone: { id: "trofeu", classe: `icone-trofeu nivel-${trofeu.nivel}`, rotulo: Regras.NOME_DO_NIVEL[trofeu.nivel] ?? "Secreto" }
            }))], atual ?? "");
            $("item-campo-trofeu").hidden = opcoes.length === 0;
        }

        function mostrarErro(comErro) {
            $("item-erro").hidden = !comErro;
            campoLinha.setAttribute("aria-invalid", String(comErro));
            campoBloco.setAttribute("aria-invalid", String(comErro));
        }

        function criarCampoDeSubtarefa(sub = { id: "", texto: "", feito: false }) {
            const linha = criarElemento("div", "campo-subtarefa");
            linha.dataset.id = sub.id;
            linha.dataset.feito = String(sub.feito);
            const entrada = criarElemento("input");
            entrada.type = "text";
            entrada.maxLength = LIMITES.TAREFA;
            entrada.value = sub.texto;
            entrada.autocomplete = "off";
            entrada.setAttribute("aria-label", "Subtarefa");
            entrada.addEventListener("keydown", (evento) => {
                // Enter leva à próxima subtarefa em vez de salvar
                if (evento.key !== "Enter" || evento.isComposing) return;
                evento.preventDefault();
                if (entrada.value.trim()) novaSubtarefa(linha);
            });
            linha.append(entrada, criarBotao({
                classe: "botao-icone", icone: "fechar", rotulo: "Remover subtarefa",
                aoClicar: () => {
                    const vizinha = linha.nextElementSibling ?? linha.previousElementSibling;
                    linha.remove();
                    (vizinha?.querySelector("input") ?? $("item-mais-subtarefa")).focus();
                }
            }));
            return linha;
        }

        function novaSubtarefa(depoisDe = null) {
            const linha = criarCampoDeSubtarefa();
            if (depoisDe) depoisDe.after(linha);
            else $("item-subtarefas").append(linha);
            linha.querySelector("input").focus();
        }

        $("item-mais-subtarefa").addEventListener("click", () => novaSubtarefa());

        $("form-item").addEventListener("submit", async (evento) => {
            evento.preventDefault();
            const { modo, id } = editando;
            const texto = campoDaEdicao().value;
            if (!texto.trim()) {
                mostrarErro(true);
                campoDaEdicao().focus();
                return;
            }
            const dados = {
                texto,
                dica: $("item-dica").value,
                trofeuId: escolhaDeTrofeu.valor() || null,
                subtarefas: [...$("item-subtarefas").children].map((linha) => ({
                    id: linha.dataset.id, feito: linha.dataset.feito === "true", texto: linha.querySelector("input").value
                }))
            };
            const mudou = await mudar((atual) => {
                if (modo === MODO.SECAO) return Guia.editarSecao(atual, id, texto);
                if (modo === MODO.TEXTO) return Guia.editarTexto(atual, id, texto);
                return Guia.editarTarefa(atual, id, dados);
            }, "Alterações salvas");
            if (mudou !== null) folha.close();
        });

        $("item-excluir").addEventListener("click", async () => {
            const { modo, id } = editando;
            const mudou = await mudar(
                (atual) => (modo === MODO.SECAO ? Guia.excluirSecao(atual, id) : Guia.excluirItem(atual, id)),
                TEXTOS_DA_EDICAO[modo].excluida
            );
            if (mudou !== null) folha.close();
        });

        $("item-cancelar").addEventListener("click", () => folha.close());

        // A tela pode ter sido refeita: devolve o foco ao botão equivalente
        folha.addEventListener("close", () => {
            if (editando?.foco) botaoComFoco(editando.foco)?.focus({ preventScroll: true });
        });

        // ---------- Arrastar para organizar ----------

        Arrastar.iniciar(lugarDasSecoes, {
            item: ".linha-organizar",
            alvo: ".linha-organizar, .secao",
            pode: (linha, clicado) => organizando && !clicado.closest("button"),
            aoPassar(linha, alvo) {
                const depois = Boolean(linha.compareDocumentPosition(alvo) & Node.DOCUMENT_POSITION_FOLLOWING);
                if (alvo.matches(".linha-organizar")) {
                    if (depois) alvo.after(linha);
                    else alvo.before(linha);
                } else if (!alvo.contains(linha)) {
                    // Em cima do título ou de uma seção vazia
                    const itens = alvo.querySelector(".secao-itens");
                    if (depois) itens.prepend(linha);
                    else itens.append(linha);
                }
            },
            async aoSoltar(linha) {
                const secaoId = linha.closest(".secao").dataset.secao;
                const posicao = [...linha.parentElement.children].indexOf(linha);
                const mudou = await mudar((atual) => Guia.colocarItem(atual, linha.dataset.item, secaoId, posicao), "Ordem alterada");
                if (!mudou) desenharDoZero();
            },
            aoCancelar: desenharDoZero
        });

        return Object.freeze({ desenhar, entrar, verTarefa });
    }

    return Object.freeze({ criar });
})();
