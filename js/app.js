/*
 * app.js
 * Telas e eventos. As regras ficam em regras.js, os dados em storage.js e as imagens em capas.js.
 * O que a pessoa escreve entra na tela só com textContent.
 */

/* global Regras, Rotas, Armazenamento, Capas */
(function () {
    "use strict";

    const { TELA } = Rotas;
    const TEMPO_DO_AVISO = 10000;
    const ESPERA_DO_ENDERECO = 400;
    const NOME_LONGO = 18;

    const $ = (id) => document.getElementById(id);

    let jogos = [];
    let rota = { tela: TELA.INICIO };

    // ---------- Navegação ----------

    /*
     * Caminho percorrido dentro do app, para os botões da tela voltarem no histórico em vez de
     * empilhar endereços repetidos. "alvo" é a posição para onde voltarPara() está indo.
     */
    const caminho = [];
    let alvo = null;

    function voltarPara(destino) {
        const endereco = Rotas.criar(destino);
        const posicao = caminho.slice(0, -1).lastIndexOf(endereco);
        if (posicao >= 0) {
            alvo = posicao;
            history.go(posicao - (caminho.length - 1));
        } else {
            caminho.pop();
            location.replace(endereco);
        }
    }

    function registrarCaminho(endereco) {
        if (alvo !== null) caminho.length = alvo + 1;
        else if (caminho.at(-2) === endereco) caminho.pop();
        else if (caminho.at(-1) !== endereco) caminho.push(endereco);
        alvo = null;
    }

    function aoNavegar() {
        rota = Rotas.ler(location.hash);
        const jogo = rota.id ? acharJogo(rota.id) : null;
        if (rota.id && !jogo) {
            caminho.pop();
            location.replace(Rotas.criar({ tela: TELA.INICIO }));
            // Se já estava nesse endereço, não há outro aviso de mudança
            rota = { tela: TELA.INICIO };
        }
        registrarCaminho(Rotas.criar(rota));

        if (rota.tela === TELA.NOVO) abrirFormulario(null);
        if (rota.tela === TELA.EDITAR) abrirFormulario(jogo);
        desenhar();
        window.scrollTo(0, 0);
        document.querySelector("main:not([hidden]) h1")?.focus({ preventScroll: true });

        if (rota.tela === TELA.JOGO) {
            // Sem aviso nem "desfazer": só muda a ordem na tela inicial
            mudar(jogo.id, (atual) => ({ ...atual, abertoEm: new Date().toISOString() })).catch(() => {});
        }
    }

    // ---------- Dados ----------

    function acharJogo(id) {
        return jogos.find((jogo) => jogo.id === id) ?? null;
    }

    async function carregar() {
        jogos = (await Armazenamento.carregarJogos()).map((bruto) => Regras.normalizarJogo(bruto)).filter(Boolean);
    }

    // As gravações acontecem uma de cada vez, para uma não desfazer a outra
    let fila = Promise.resolve();

    function naFila(tarefa) {
        const resultado = fila.then(tarefa);
        fila = resultado.catch(() => {});
        return resultado;
    }

    // Primeiro grava, depois muda na tela: o que aparece está sempre salvo
    async function gravarAgora(jogo, imagem) {
        await Armazenamento.salvarJogo(jogo, imagem);
        jogos = acharJogo(jogo.id) ? jogos.map((outro) => (outro.id === jogo.id ? jogo : outro)) : [...jogos, jogo];
    }

    function gravar(jogo, imagem) {
        return naFila(() => gravarAgora(jogo, imagem));
    }

    // Muda um jogo a partir de como ele está na hora de gravar. mudanca devolve null para desistir.
    function mudar(id, mudanca, imagem) {
        return naFila(() => {
            const atual = acharJogo(id);
            const novo = atual && mudanca(atual);
            return novo ? gravarAgora(novo, imagem) : undefined;
        });
    }

    function apagar(id) {
        return naFila(async () => {
            await Armazenamento.excluirJogo(id);
            jogos = jogos.filter((jogo) => jogo.id !== id);
        });
    }

    function avisarFalha(erro) {
        console.error("GameFlow: não foi possível salvar.", erro);
        avisar("Não foi possível salvar. O espaço do navegador pode estar cheio.");
    }

    // ---------- Aviso e desfazer ----------

    let tempoDoAviso = 0;
    let desfazer = null;

    function avisar(texto, acao = null) {
        clearTimeout(tempoDoAviso);
        desfazer = acao;
        $("aviso-texto").textContent = texto;
        $("aviso-desfazer").hidden = !acao;
        $("aviso").hidden = false;
        tempoDoAviso = setTimeout(fecharAviso, TEMPO_DO_AVISO);
    }

    function fecharAviso() {
        clearTimeout(tempoDoAviso);
        desfazer = null;
        $("aviso").hidden = true;
    }

    $("aviso-desfazer").addEventListener("click", async () => {
        const acao = desfazer;
        fecharAviso();
        try {
            await acao?.();
            aoMudarDados();
        } catch (erro) {
            avisarFalha(erro);
        }
    });

    // Os dados mudaram sem a pessoa navegar: atualiza a tela, mas não mexe em um formulário aberto
    function aoMudarDados() {
        if (rota.tela === TELA.NOVO) return;
        if (rota.id && !acharJogo(rota.id)) {
            voltarPara({ tela: TELA.INICIO });
            return;
        }
        if (rota.tela !== TELA.EDITAR) desenhar();
    }

    // ---------- Desenho das telas ----------

    function criar(nome, classe, conteudo) {
        const elemento = document.createElement(nome);
        if (classe) elemento.className = classe;
        if (conteudo !== undefined) elemento.textContent = conteudo;
        return elemento;
    }

    function escreverNome(elemento, nome) {
        elemento.textContent = nome;
        elemento.classList.toggle("longo", nome.length > NOME_LONGO);
    }

    // A capa com o nome aparece se não houver imagem ou se ela não abrir
    function criarCapa(jogo) {
        const capa = criar("span", "capa");
        capa.dataset.cor = jogo.cor;
        const nome = criar("span", "capa-nome");
        nome.setAttribute("aria-hidden", "true");
        escreverNome(nome, jogo.nome);
        capa.append(nome);

        if (jogo.capa.url || jogo.capa.imagem) {
            capa.classList.add("abrindo");
            Capas.enderecoDe(jogo.capa)
                .then(Capas.carregar)
                .then((imagem) => {
                    imagem.alt = "";
                    imagem.draggable = false;
                    capa.append(imagem);
                })
                .catch(() => {})
                .finally(() => capa.classList.remove("abrindo"));
        }
        return capa;
    }

    function desenharInicio() {
        $("grade").replaceChildren(...Regras.ordenarJogos(jogos).map((jogo) => {
            const item = criar("li");
            const link = criar("a");
            link.href = Rotas.criar({ tela: TELA.JOGO, id: jogo.id });
            link.append(
                criarCapa(jogo),
                criar("strong", "", jogo.nome),
                criar("small", "", `${Regras.nomeDaSituacao(jogo.situacao)} · ${Regras.progresso(jogo).texto}`)
            );
            item.append(link);
            return item;
        }));
    }

    function desenharJogo(jogo) {
        const progresso = Regras.progresso(jogo);
        $("tela-jogo").dataset.cor = jogo.cor;
        $("jogo-nome").textContent = jogo.nome;
        $("jogo-detalhes").textContent = `${jogo.plataforma} · ${Regras.nomeDaSituacao(jogo.situacao)}`;
        $("jogo-editar").href = Rotas.criar({ tela: TELA.EDITAR, id: jogo.id });
        $("jogo-capa").replaceChildren(criarCapa(jogo));
        $("jogo-barra").style.width = `${progresso.porcentagem}%`;
        $("jogo-progresso").textContent = progresso.texto;
    }

    function desenhar() {
        const jogo = rota.id ? acharJogo(rota.id) : null;
        const noFormulario = rota.tela === TELA.NOVO || rota.tela === TELA.EDITAR;
        const vazio = rota.tela === TELA.INICIO && jogos.length === 0;

        $("tela-vazia").hidden = !vazio;
        $("tela-inicio").hidden = rota.tela !== TELA.INICIO || vazio;
        $("tela-jogo").hidden = rota.tela !== TELA.JOGO;
        $("tela-form").hidden = !noFormulario;

        if (rota.tela === TELA.INICIO) desenharInicio();
        if (rota.tela === TELA.JOGO) desenharJogo(jogo);
        document.title = jogo ? `${jogo.nome} · GameFlow` : "GameFlow";
    }

    $("jogo-voltar").addEventListener("click", () => voltarPara({ tela: TELA.INICIO }));

    // ---------- Formulário ----------

    const AJUDA_DA_CAPA = "Sem imagem, o jogo ganha uma capa com o nome.";
    const form = $("form");
    const campoNome = $("f-nome");
    const campoUrl = $("f-url");
    const previa = $("form-previa");

    // A capa no formulário: arquivo é uma imagem nova do aparelho; guardada, a que o jogo já tinha
    let capaNova = { arquivo: null, guardada: null };
    let conferencia = 0; // só a última imagem pedida pode mudar a tela
    let esperaDoEndereco = 0;

    function criarOpcoes(destino, nome, opcoes, comCor) {
        destino.replaceChildren(...opcoes.map((opcao) => {
            const rotulo = criar("label");
            const campo = criar("input");
            campo.type = "radio";
            campo.name = nome;
            campo.value = opcao.id;
            const visual = criar("span", "", comCor ? undefined : opcao.nome);
            if (comCor) {
                visual.dataset.cor = opcao.id;
                campo.setAttribute("aria-label", opcao.nome);
                rotulo.title = opcao.nome;
            }
            rotulo.append(campo, visual);
            return rotulo;
        }));
    }

    criarOpcoes($("f-cores"), "cor", Regras.CORES, true);
    criarOpcoes($("f-plataformas"), "plataforma", Regras.PLATAFORMAS.map((nome) => ({ id: nome, nome })));
    criarOpcoes($("f-situacoes"), "situacao", Regras.SITUACOES);

    function abrirFormulario(jogo) {
        form.reset();
        capaNova = { arquivo: null, guardada: jogo && !jogo.capa.url ? jogo.capa.imagem : null };
        campoNome.value = jogo?.nome ?? "";
        campoUrl.value = jogo?.capa.url ?? "";
        form.elements.cor.value = jogo?.cor ?? Regras.PADRAO.COR;
        form.elements.plataforma.value = jogo?.plataforma ?? Regras.PADRAO.PLATAFORMA;
        form.elements.situacao.value = jogo?.situacao ?? Regras.PADRAO.SITUACAO;

        $("form-titulo").textContent = jogo ? "Editar jogo" : "Novo jogo";
        $("form-salvar").textContent = jogo ? "Salvar alterações" : "Salvar jogo";
        $("form-salvar").disabled = false;
        $("form-excluir").hidden = !jogo;
        mostrarErroDoNome("");
        pintarFormulario();
        atualizarPrevia();
    }

    function pintarFormulario() {
        $("tela-form").dataset.cor = form.elements.cor.value;
    }

    function mostrarErroDoNome(texto) {
        $("f-nome-erro").textContent = texto;
        $("f-nome-erro").hidden = !texto;
        campoNome.setAttribute("aria-invalid", String(Boolean(texto)));
    }

    function mostrarAjudaDaCapa(texto, comErro = false) {
        $("f-url-aviso").textContent = texto;
        $("f-url-aviso").classList.toggle("com-erro", comErro);
        campoUrl.setAttribute("aria-invalid", String(comErro));
    }

    function escreverPrevia() {
        escreverNome(previa.querySelector(".capa-nome"), campoNome.value.trim() || "Sua capa aqui");
    }

    async function atualizarPrevia() {
        const vez = ++conferencia;
        const { arquivo, guardada } = capaNova;
        const temArquivo = Boolean(arquivo || guardada);
        escreverPrevia();
        previa.querySelector("img")?.remove();
        $("tirar-imagem").hidden = !temArquivo;

        const digitado = campoUrl.value.trim();
        if (!temArquivo && !digitado) {
            mostrarAjudaDaCapa(AJUDA_DA_CAPA);
            return;
        }
        const erro = temArquivo ? "" : Regras.validarCadastro({ nome: "-", url: digitado }).url;
        if (erro) {
            mostrarAjudaDaCapa(erro, true);
            return;
        }

        mostrarAjudaDaCapa(temArquivo ? "Usando a imagem do aparelho." : "Abrindo a imagem…");
        const local = arquivo ? URL.createObjectURL(arquivo) : "";
        try {
            const imagem = await Capas.carregar(local || await Capas.enderecoDe({ url: Regras.urlDeImagem(digitado), imagem: guardada }));
            if (vez !== conferencia) return;
            imagem.alt = "";
            previa.append(imagem);
            if (!temArquivo) mostrarAjudaDaCapa("Capa pronta.");
        } catch {
            if (vez === conferencia) mostrarAjudaDaCapa("Não consegui abrir essa imagem. O jogo terá a capa com o nome.", true);
        } finally {
            if (local) URL.revokeObjectURL(local);
        }
    }

    campoNome.addEventListener("input", () => {
        mostrarErroDoNome("");
        escreverPrevia();
    });

    campoUrl.addEventListener("input", () => {
        capaNova = { arquivo: null, guardada: null }; // o endereço substitui a imagem do aparelho
        clearTimeout(esperaDoEndereco);
        esperaDoEndereco = setTimeout(atualizarPrevia, ESPERA_DO_ENDERECO);
    });

    $("f-cores").addEventListener("change", pintarFormulario);

    $("escolher-imagem").addEventListener("click", () => $("f-arquivo").click());

    $("f-arquivo").addEventListener("change", async (evento) => {
        const [arquivo] = evento.target.files;
        evento.target.value = ""; // permite escolher o mesmo arquivo de novo
        if (!arquivo) return;
        const vez = ++conferencia;
        clearTimeout(esperaDoEndereco);
        mostrarAjudaDaCapa("Preparando a imagem…");
        try {
            const reduzida = await Capas.reduzir(arquivo);
            if (vez !== conferencia) return;
            capaNova = { arquivo: reduzida, guardada: null };
            campoUrl.value = "";
            atualizarPrevia();
        } catch {
            if (vez === conferencia) mostrarAjudaDaCapa("Não consegui usar esse arquivo. Escolha uma imagem de até 25 MB.", true);
        }
    });

    $("tirar-imagem").addEventListener("click", () => {
        capaNova = { arquivo: null, guardada: null };
        atualizarPrevia();
        $("escolher-imagem").focus();
    });

    function sairDoFormulario() {
        voltarPara(rota.tela === TELA.EDITAR ? { tela: TELA.JOGO, id: rota.id } : { tela: TELA.INICIO });
    }

    $("form-sair").addEventListener("click", sairDoFormulario);

    form.addEventListener("submit", async (evento) => {
        evento.preventDefault();
        const erros = Regras.validarCadastro({ nome: campoNome.value, url: campoUrl.value });
        mostrarErroDoNome(erros.nome ?? "");
        if (erros.url) mostrarAjudaDaCapa(erros.url, true);
        if (erros.nome || erros.url) {
            (erros.nome ? campoNome : campoUrl).focus();
            return;
        }

        const editando = rota.tela === TELA.EDITAR;
        const antes = editando ? acharJogo(rota.id) : null;
        if (editando && !antes) {
            avisar("Este jogo foi excluído em outra aba.");
            voltarPara({ tela: TELA.INICIO });
            return;
        }
        if (!editando && jogos.length >= Regras.LIMITES.JOGOS) {
            avisar(`O limite é de ${Regras.LIMITES.JOGOS} jogos.`);
            return;
        }

        const url = Regras.urlDeImagem(campoUrl.value);
        const mesmaUrl = Boolean(url) && url === antes?.capa.url;
        const imagem = capaNova.arquivo ? { id: Regras.novoId("c"), blob: capaNova.arquivo } : null;
        const dados = {
            nome: campoNome.value,
            url,
            imagem: imagem?.id ?? capaNova.guardada ?? (mesmaUrl ? antes.capa.imagem : null),
            cor: form.elements.cor.value,
            plataforma: form.elements.plataforma.value,
            situacao: form.elements.situacao.value
        };
        const jogo = antes ? Regras.editarCadastro(antes, dados) : Regras.criarJogo(dados);

        $("form-salvar").disabled = true;
        try {
            await gravar(jogo, imagem);
        } catch (erro) {
            avisarFalha(erro);
            $("form-salvar").disabled = false;
            return;
        }
        Armazenamento.proteger();
        avisar(antes ? "Alterações salvas" : "Jogo salvo", () => (antes ? gravar(antes) : apagar(jogo.id)));
        sairDoFormulario();
        if (url && !jogo.capa.imagem) copiarCapa(jogo.id, url);
    });

    // Depois de salvar, tenta guardar uma cópia da capa, para ela aparecer sem internet
    async function copiarCapa(id, url) {
        const blob = await Capas.copiar(url);
        if (!blob) return;
        const imagem = { id: Regras.novoId("c"), blob };
        await mudar(id, (atual) => (
            atual.capa.url === url && !atual.capa.imagem ? { ...atual, capa: { url, imagem: imagem.id } } : null
        ), imagem).catch(() => {});
    }

    // ---------- Folhas (janelas por cima da tela) ----------

    /*
     * Abrir uma folha acrescenta um passo ao histórico, para o botão voltar do celular fechar a
     * folha em vez de sair da tela. Fechar de outro jeito (Esc, botão) desfaz esse passo.
     */
    function abrirFolha(folha) {
        history.pushState({ folha: true }, "");
        folha.showModal();
    }

    function fecharFolha(folha) {
        return new Promise((resolver) => {
            window.addEventListener("popstate", () => resolver(), { once: true });
            folha.close();
        });
    }

    document.querySelectorAll("dialog.folha").forEach((folha) => {
        folha.addEventListener("close", () => {
            if (history.state?.folha) history.back();
        });
        folha.addEventListener("click", (evento) => {
            if (evento.target !== folha) return;
            const area = folha.getBoundingClientRect();
            const dentro = evento.clientX >= area.left && evento.clientX <= area.right
                && evento.clientY >= area.top && evento.clientY <= area.bottom;
            if (!dentro) folha.close();
        });
    });

    window.addEventListener("popstate", () => {
        if (!history.state?.folha) document.querySelector("dialog.folha[open]")?.close();
    });

    // ---------- Excluir jogo ----------

    $("form-excluir").addEventListener("click", () => {
        $("excluir-titulo").textContent = `Excluir ${acharJogo(rota.id)?.nome ?? "jogo"}?`;
        abrirFolha($("folha-excluir"));
    });

    $("excluir-nao").addEventListener("click", () => $("folha-excluir").close());

    $("excluir-sim").addEventListener("click", async () => {
        const jogo = acharJogo(rota.id);
        await fecharFolha($("folha-excluir"));
        if (!jogo) return;
        try {
            await apagar(jogo.id);
        } catch (erro) {
            avisarFalha(erro);
            return;
        }
        avisar("Jogo excluído", () => gravar(jogo));
        voltarPara({ tela: TELA.INICIO });
    });

    // ---------- Início do app ----------

    async function iniciar() {
        $("tela-erro").hidden = true;
        try {
            await carregar();
        } catch (erro) {
            console.error("GameFlow: não foi possível ler os dados.", erro);
            $("tela-erro").hidden = false;
            return;
        }
        Armazenamento.limparImagens().catch(() => {});
        Armazenamento.aoMudarEmOutraAba(async () => {
            await carregar().catch(() => {});
            aoMudarDados();
        });
        window.addEventListener("hashchange", aoNavegar);
        aoNavegar();
    }

    $("tentar-de-novo").addEventListener("click", iniciar);
    iniciar();
})();
