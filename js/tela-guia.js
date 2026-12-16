/*
 * tela-guia.js
 * A tela do guia: desenha seções e itens, e cuida de adicionar, editar e organizar.
 * As regras ficam em guia.js. Quem grava é o app.js, pela função "mudar" recebida em criar().
 */

/* global Regras, Guia, Arrastar */
/* exported TelaGuia */
const TelaGuia = (function () {
    "use strict";

    const { LIMITES, TIPO_ITEM } = Regras;
    const MODO = Object.freeze({ TAREFA: "tarefa", TEXTO: "texto", SECAO: "secao" });

    // O que o menu "/" oferece
    const OPCOES = Object.freeze([
        { modo: MODO.TAREFA, nome: "Tarefa", detalhe: "Algo para fazer", termos: "tarefa fazer todo" },
        { modo: MODO.TEXTO, nome: "Texto", detalhe: "Anotação livre", termos: "texto anotacao nota" },
        { modo: MODO.SECAO, nome: "Seção", detalhe: "Um novo título", termos: "secao titulo" }
    ].map(Object.freeze));

    const DICA_DO_CAMPO = Object.freeze({
        [MODO.TAREFA]: "Nova tarefa, ou / para mais",
        [MODO.TEXTO]: "Escreva sua anotação",
        [MODO.SECAO]: "Nome da seção"
    });

    const PAUSA_DO_FEITO = 400; // um toque duplo em "Feito" não conclui dois passos

    const $ = (id) => document.getElementById(id);

    function criarElemento(nome, classe, conteudo) {
        const elemento = document.createElement(nome);
        if (classe) elemento.className = classe;
        if (conteudo !== undefined) elemento.textContent = conteudo;
        return elemento;
    }

    function criarIcone(id) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "icone");
        svg.setAttribute("aria-hidden", "true");
        const uso = document.createElementNS("http://www.w3.org/2000/svg", "use");
        uso.setAttribute("href", `#i-${id}`);
        svg.append(uso);
        return svg;
    }

    // "foco" identifica o botão depois que a tela é refeita, para o teclado não se perder
    function criarBotao({ classe, texto, rotulo, icone, foco, aoClicar }) {
        const botao = criarElemento("button", classe);
        botao.type = "button";
        if (icone) botao.append(criarIcone(icone));
        if (texto) botao.append(texto);
        if (rotulo) botao.setAttribute("aria-label", rotulo);
        if (foco) botao.dataset.foco = foco;
        botao.addEventListener("click", aoClicar);
        return botao;
    }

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

        /*
         * O que já foi desenhado, por item e por seção. Como as regras nunca alteram um item (criam
         * outro), o mesmo objeto com o mesmo estado da tela pode usar o mesmo elemento. Sem isso,
         * um guia de 500 tarefas seria refeito inteiro a cada toque.
         */
        let prontos = new WeakMap();

        function reaproveitar(objeto, estado, criarNovo) {
            const pronto = prontos.get(objeto);
            if (pronto?.estado === estado) return pronto.elemento;
            const elemento = criarNovo();
            prontos.set(objeto, { estado, elemento });
            return elemento;
        }

        // Deixa os filhos exatamente nesta ordem, sem mexer nos que já estão no lugar
        function acertarFilhos(pai, filhos) {
            const manter = new Set(filhos);
            [...pai.children].forEach((filho) => {
                if (!manter.has(filho)) filho.remove();
            });
            filhos.forEach((filho, i) => {
                if (pai.children[i] !== filho) pai.insertBefore(filho, pai.children[i] ?? null);
            });
        }

        // Arrastar mexe nos elementos por fora: aí é preciso refazer
        function desenharDoZero() {
            prontos = new WeakMap();
            desenhar(jogo);
        }

        function botaoComFoco(chave) {
            return [...raiz.querySelectorAll("[data-foco]")].find((elemento) => elemento.dataset.foco === chave);
        }

        // ---------- Itens ----------

        function criarCaixa({ feito, rotulo, foco, classe = "caixa", texto, aoClicar }) {
            const caixa = criarBotao({ classe, foco, aoClicar });
            caixa.setAttribute("role", "checkbox");
            caixa.setAttribute("aria-checked", String(feito));
            const quadro = criarElemento("span", "quadro");
            quadro.append(criarIcone("certo"));
            caixa.append(quadro);
            if (texto) caixa.append(criarElemento("span", "", texto));
            else caixa.setAttribute("aria-label", rotulo);
            return caixa;
        }

        function criarTarefa(item) {
            const elemento = criarElemento("div", "item");
            elemento.dataset.item = item.id;
            elemento.classList.toggle("feito", item.feito);
            const aberto = abertos.has(item.id);
            const temDetalhes = Boolean(item.dica || item.subtarefas.length);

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
            return reaproveitar(item, `${organizando} ${abertos.has(item.id)}`, () => {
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
            const elemento = reaproveitar(secao, `${organizando} ${aqui}`, () => criarSecao(secao));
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
            abertos.add(passoMostrado.tarefaId);
            desenhar(jogo);
            irPara(`[data-item="${CSS.escape(passoMostrado.tarefaId)}"]`);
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

        function opcoesDoMenu() {
            if (!campo.value.startsWith("/") || campo.value.includes("\n")) return [];
            const termo = campo.value.slice(1).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
            return OPCOES.filter((opcao) => opcao.termos.split(" ").some((palavra) => palavra.startsWith(termo)));
        }

        function mostrarCompositor() {
            const opcoes = opcoesDoMenu();
            destaque = Math.min(destaque, Math.max(0, opcoes.length - 1));
            menu.hidden = opcoes.length === 0;
            menu.replaceChildren(...opcoes.map((opcao, i) => {
                const botao = criarBotao({ classe: "opcao", aoClicar: () => escolherModo(opcao.modo) });
                botao.id = `opcao-${opcao.modo}`;
                botao.setAttribute("role", "option");
                botao.setAttribute("aria-selected", String(i === destaque));
                botao.tabIndex = -1;
                botao.append(criarElemento("strong", "", opcao.nome), criarElemento("span", "", opcao.detalhe));
                return botao;
            }));
            if (opcoes.length) campo.setAttribute("aria-activedescendant", `opcao-${opcoes[destaque].modo}`);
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
                escolherModo(opcoes[destaque].modo);
                return;
            }
            const escrito = campo.value;
            if (!escrito.trim()) return;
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
                if (quantas) {
                    campo.value = "";
                    mostrarCompositor();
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
            $("item-dica").value = item.dica ?? "";
            $("item-subtarefas").replaceChildren(...(item.subtarefas ?? []).map(criarCampoDeSubtarefa));
            abrirFolha(folha);
            folha.scrollTop = 0;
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
                subtarefas: [...$("item-subtarefas").children].map((linha) => ({
                    id: linha.dataset.id, feito: linha.dataset.feito === "true", texto: linha.querySelector("input").value
                }))
            };
            const mudou = await mudar((atual) => {
                if (modo === MODO.SECAO) return Guia.editarSecao(atual, id, texto);
                if (modo === MODO.TEXTO) return Guia.editarTexto(atual, id, texto);
                const trofeuId = Guia.acharItem(atual, id)?.item.trofeuId ?? null;
                return Guia.editarTarefa(atual, id, { ...dados, trofeuId });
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

        return Object.freeze({ desenhar, entrar });
    }

    return Object.freeze({ criar });
})();
