/*
 * app.js
 * Telas e eventos. As regras ficam em regras.js, os dados em storage.js e as imagens em capas.js.
 * O que a pessoa escreve entra na tela só com textContent.
 */

/* global Regras, Rotas, Armazenamento, Capas, Guia, Cores, Elementos, Carrossel, Pwa, SeletorDeCor, TelaBackup, TelaJogos, TelaGuia, TelaTrofeus, TelaDlcs */
(function () {
    "use strict";

    const { TELA } = Rotas;
    const { criar, criarOpcoes, criarBotao, pintar } = Elementos;
    const TEMPO_DO_AVISO = 10000;
    const ESPERA_DO_ENDERECO = 400;
    const NOME_LONGO = 18;

    const $ = (id) => document.getElementById(id);

    let jogos = [];
    let ordemEscolhida = null; // ids na ordem que a pessoa escolheu; null: automática
    let paleta = []; // cores e gradientes que a pessoa criou (veja cores.js)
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

    // Troca de endereço sem acrescentar um passo: as abas do jogo são a mesma parada do histórico
    function trocarPor(destino) {
        caminho.pop();
        location.replace(Rotas.criar(destino));
    }

    function ehJogo({ tela }) {
        return tela === TELA.JOGO || tela === TELA.TROFEUS || tela === TELA.DLCS;
    }

    // Da DLC para o jogo dela, na aba em que a pessoa estava
    function voltarAoPai(id) {
        const visto = caminho.slice(0, -1).map(Rotas.ler).findLast((anterior) => ehJogo(anterior) && anterior.id === id);
        voltarPara(visto ?? { tela: TELA.JOGO, id });
    }

    function registrarCaminho(endereco) {
        if (alvo !== null) caminho.length = alvo + 1;
        else if (caminho.at(-2) === endereco) caminho.pop();
        else if (caminho.at(-1) !== endereco) caminho.push(endereco);
        alvo = null;
    }

    function aoNavegar() {
        const anterior = rota;
        const { tela: telaAnterior } = anterior;
        rota = Rotas.ler(location.hash);
        const jogo = rota.id ? acharJogo(rota.id) : null;
        if (rota.id && !jogo) {
            caminho.pop();
            location.replace(Rotas.criar({ tela: TELA.INICIO }));
            // Se já estava nesse endereço, não há outro aviso de mudança
            rota = { tela: TELA.INICIO };
        } else if (jogo?.dlcDe && (rota.tela === TELA.DLCS || rota.tela === TELA.NOVA_DLC)) {
            // Uma DLC não tem outras DLCs
            caminho.pop();
            rota = { tela: TELA.JOGO, id: jogo.id };
            location.replace(Rotas.criar(rota));
        }
        registrarCaminho(Rotas.criar(rota));
        const trocouDeAba = ehJogo(rota) && ehJogo(anterior) && rota.id === anterior.id;

        if (rota.tela === TELA.NOVO) abrirFormulario(null);
        if (rota.tela === TELA.EDITAR) abrirFormulario(jogo, jogo.dlcDe && acharJogo(jogo.dlcDe));
        if (rota.tela === TELA.NOVA_DLC) abrirFormulario(null, jogo);
        if (ehJogo(rota) && !trocouDeAba) {
            telaGuia.entrar(jogo);
            if (anterior.id !== rota.id) telaTrofeus.entrar();
        }
        if (rota.tela === TELA.INICIO) entrarNoInicio(telaAnterior);
        if (rota.tela === TELA.TODOS) telaJogos.entrar({ limparBusca: telaAnterior === TELA.INICIO });
        desenhar();
        if (trocouDeAba) return;
        window.scrollTo(0, 0);
        document.querySelector("main:not([hidden]) h1")?.focus({ preventScroll: true });

        if (ehJogo(rota)) {
            // Sem aviso nem "desfazer": só muda a ordem na tela inicial. Abrir a DLC conta para o jogo.
            [jogo.id, jogo.dlcDe].filter(Boolean).forEach((id) => {
                mudar(id, (atual) => ({ ...atual, abertoEm: new Date().toISOString() })).catch(() => {});
            });
        }
    }

    // ---------- Dados ----------

    function acharJogo(id) {
        return jogos.find((jogo) => jogo.id === id) ?? null;
    }

    function dlcsDe(id) {
        return Regras.dlcsDe(jogos, id);
    }

    const CONFIG_DA_PALETA = "paleta";
    const CONFIG_DA_ORDEM = "ordem";

    async function carregar() {
        const [brutos, cores, ordemSalva] = await Promise.all([
            Armazenamento.carregarJogos(),
            Armazenamento.lerConfig(CONFIG_DA_PALETA),
            Armazenamento.lerConfig(CONFIG_DA_ORDEM)
        ]);
        jogos = Regras.acertarDlcs(brutos.map((bruto) => Regras.normalizarJogo(bruto)).filter(Boolean));
        paleta = Cores.lerPaleta(cores);
        const ordemLida = Regras.lerOrdem(ordemSalva);
        if (JSON.stringify(ordemLida) !== JSON.stringify(ordemEscolhida)) ordem = []; // mudou em outra aba
        ordemEscolhida = ordemLida;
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
        avisar("Não foi possível salvar. Guarde um backup por segurança.", () => telaBackup.exportar(), "Exportar");
    }

    // ---------- Aviso e desfazer ----------

    let tempoDoAviso = 0;
    let acaoDoAviso = null;

    // A ação é quase sempre desfazer. Com fixo, o aviso fica até a pessoa agir ou outro chegar.
    function avisar(texto, acao = null, rotulo = "Desfazer", { fixo = false } = {}) {
        clearTimeout(tempoDoAviso);
        acaoDoAviso = acao;
        $("aviso-texto").textContent = texto;
        $("aviso-acao").textContent = rotulo;
        $("aviso-acao").hidden = !acao;
        $("aviso").hidden = false;
        if (!fixo) tempoDoAviso = setTimeout(fecharAviso, TEMPO_DO_AVISO);
    }

    function fecharAviso() {
        clearTimeout(tempoDoAviso);
        acaoDoAviso = null;
        $("aviso").hidden = true;
    }

    $("aviso-acao").addEventListener("click", async () => {
        const acao = acaoDoAviso;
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
        if (!ehFormulario(rota)) desenhar();
    }

    // ---------- Desenho das telas ----------

    function escreverNome(elemento, nome) {
        elemento.textContent = nome;
        elemento.classList.toggle("longo", nome.length > NOME_LONGO);
    }

    // A capa com o nome aparece se não houver imagem ou se ela não abrir
    function criarCapa(jogo) {
        const capa = criar("span", "capa");
        pintar(capa, jogo.cor);
        const nome = criar("span", "capa-nome");
        nome.setAttribute("aria-hidden", "true");
        escreverNome(nome, jogo.nome);
        capa.append(nome);

        if (jogo.capa.url || jogo.capa.imagem) {
            capa.classList.add("abrindo");
            aoAparecer(capa, () => {
                Capas.enderecoDe(jogo.capa)
                    .then(Capas.carregar)
                    .then((imagem) => {
                        imagem.alt = "";
                        imagem.draggable = false;
                        capa.append(imagem);
                    })
                    .catch(() => {})
                    .finally(() => capa.classList.remove("abrindo"));
            });
        }
        return capa;
    }

    // Com muitos jogos, cada capa só é aberta quando está perto de aparecer na tela
    const acoesAoAparecer = new WeakMap();
    const observador = new IntersectionObserver((entradas) => {
        entradas.filter((entrada) => entrada.isIntersecting).forEach(({ target }) => {
            observador.unobserve(target);
            acoesAoAparecer.get(target)();
        });
    }, { rootMargin: "400px", scrollMargin: "0px 600px" });

    function aoAparecer(elemento, acao) {
        acoesAoAparecer.set(elemento, acao);
        observador.observe(elemento);
    }

    // ---------- Início ----------

    let ordem = [];          // ids na ordem das capas; só é refeita ao entrar na tela
    let escolhido = null;    // id do jogo no centro
    const carrossel = Carrossel.criar($("trilho"), {
        aoMudar(indice) {
            escolhido = ordem[indice];
            desenharEscolhido();
        }
    });

    // Os que a pessoa deixou à vista na tela inicial
    function noInicio() {
        return Regras.principais(jogos).filter((jogo) => jogo.visivel);
    }

    function ordenarInicio() {
        return Regras.ordenarJogos(noInicio(), ordemEscolhida).map((jogo) => jogo.id);
    }

    // Vindo de "todos os jogos", continua na mesma capa; senão, abre no último jogo usado
    function entrarNoInicio(telaAnterior) {
        ordem = ordenarInicio();
        if (telaAnterior !== TELA.TODOS || !ordem.includes(escolhido)) escolhido = Regras.ultimoAberto(noInicio())?.id ?? null;
        capasMostradas = "";
    }

    function criarCartaz(jogo) {
        const cartaz = criar("a", "cartaz");
        cartaz.href = Rotas.criar({ tela: TELA.JOGO, id: jogo.id });
        cartaz.setAttribute("aria-label", jogo.nome);
        cartaz.draggable = false;
        cartaz.append(criarCapa(jogo));
        return cartaz;
    }

    let capasMostradas = "";

    function desenharInicio() {
        // Um jogo pode ter entrado ou saído sem a pessoa trocar de tela (outra aba, desfazer)
        const ids = new Set(noInicio().map((jogo) => jogo.id));
        if (ordem.length !== ids.size || !ordem.every((id) => ids.has(id))) ordem = ordenarInicio();
        if (!ids.has(escolhido)) escolhido = Regras.ultimoAberto(noInicio())?.id ?? null;

        $("tela-inicio").classList.toggle("com-dlcs", jogos.some((jogo) => jogo.dlcDe)); // antes das capas: muda o tamanho delas
        const naOrdem = ordem.map(acharJogo);
        const capas = JSON.stringify(naOrdem.map((jogo) => [jogo.id, jogo.nome, jogo.cor, jogo.capa.url || jogo.capa.imagem]));
        if (capas !== capasMostradas) {
            capasMostradas = capas;
            carrossel.mostrar(naOrdem.map(criarCartaz), ordem.indexOf(escolhido));
        }
        desenharEscolhido();
    }

    function desenharEscolhido() {
        const jogo = acharJogo(escolhido);
        if (!jogo) return;
        const progresso = Regras.progresso(jogo);
        const dlcs = dlcsDe(jogo.id);
        const { rotulo, texto, apoio, dono } = Guia.resumoComDlcs(jogo, dlcs);
        pintar($("tela-inicio"), jogo.cor);
        $("inicio-fantasma").textContent = jogo.nome;
        ajustarFantasma();
        $("inicio-nome").textContent = jogo.nome;
        $("inicio-detalhes").textContent = detalhesDe(jogo);
        $("inicio-barra").style.width = `${progresso.porcentagem}%`;
        $("inicio-conta").textContent = progresso.texto;
        $("inicio-rotulo").textContent = rotulo;
        $("inicio-texto").textContent = texto;
        $("inicio-apoio").textContent = apoio;
        $("inicio-ver").href = Rotas.criar({ tela: TELA.JOGO, id: dono.id });
        $("inicio-abrir").href = Rotas.criar({ tela: TELA.JOGO, id: jogo.id });
        telaDlcs.desenharNoInicio(dlcs);
        $("jogo-anterior").disabled = ordem[0] === jogo.id;
        $("jogo-seguinte").disabled = ordem.at(-1) === jogo.id;
    }

    /*
     * O nome gigante atrás das capas nunca é cortado pela borda: usa o maior tamanho em que cabe
     * inteiro. Prefere uma linha só, que aparece dos dois lados das capas, e quebra em mais linhas
     * quando assim ele ficaria pequeno demais. O resultado de cada nome é lembrado, para a rolagem
     * das capas continuar leve.
     */
    const FOLGA_DO_FANTASMA = 16;
    const MENOR_FANTASMA = 16;
    const UMA_LINHA_BASTA = 0.5; // fração do tamanho que teria em várias linhas
    const ajustesDoFantasma = new Map();

    // O maior tamanho em que o nome cabe com estas regras de quebra; 0 se não couber em nenhum
    function maiorFantasma(texto, altura, quebra) {
        Object.assign(texto.style, { fontSize: "" }, quebra);
        const maior = parseFloat(getComputedStyle(texto).fontSize);
        const cabe = (tamanho) => {
            texto.style.fontSize = `${tamanho}px`;
            return texto.scrollWidth <= texto.clientWidth && texto.offsetHeight <= altura;
        };
        if (cabe(maior)) return maior;
        if (!cabe(MENOR_FANTASMA)) return 0;
        let menor = MENOR_FANTASMA;
        let limite = maior;
        while (limite - menor > 1) {
            const meio = (menor + limite) / 2;
            if (cabe(meio)) menor = meio;
            else limite = meio;
        }
        return Math.floor(menor);
    }

    function calcularFantasma(texto, altura) {
        const umaLinha = { whiteSpace: "nowrap", overflowWrap: "" };
        const variasLinhas = { whiteSpace: "", overflowWrap: "" };
        const partida = { whiteSpace: "", overflowWrap: "anywhere" }; // só para uma palavra enorme
        const uma = maiorFantasma(texto, altura, umaLinha);
        const varias = maiorFantasma(texto, altura, variasLinhas);
        if (uma && uma >= varias * UMA_LINHA_BASTA) return { ...umaLinha, fontSize: `${uma}px` };
        if (varias) return { ...variasLinhas, fontSize: `${varias}px` };
        return { ...partida, fontSize: `${maiorFantasma(texto, altura, partida) || MENOR_FANTASMA}px` };
    }

    function ajustarFantasma() {
        const texto = $("inicio-fantasma");
        const campo = texto.parentElement;
        if (!campo.clientWidth) return; // a tela está escondida
        const chave = `${campo.clientWidth} ${campo.clientHeight} ${texto.textContent}`;
        if (!ajustesDoFantasma.has(chave)) {
            ajustesDoFantasma.set(chave, calcularFantasma(texto, campo.clientHeight - texto.offsetTop - FOLGA_DO_FANTASMA));
        }
        Object.assign(texto.style, ajustesDoFantasma.get(chave));
    }

    new ResizeObserver(ajustarFantasma).observe($("inicio-fantasma").parentElement);
    // Antes de a fonte chegar, as medidas são as da fonte reserva
    document.fonts.addEventListener("loadingdone", () => {
        ajustesDoFantasma.clear();
        ajustarFantasma();
    });

    $("jogo-anterior").addEventListener("click", () => carrossel.irPara(carrossel.indice() - 1));
    $("jogo-seguinte").addEventListener("click", () => carrossel.irPara(carrossel.indice() + 1));

    // ---------- Todos os jogos ----------

    const telaJogos = TelaJogos.criar({
        obterJogos: () => Regras.principais(jogos),
        obterDlcs: dlcsDe,
        obterOrdem: () => ordemEscolhida,
        criarCapa,

        // Como cada mudança parte da anterior, tocar várias vezes na seta não perde nenhuma
        async mudarOrdem(mudanca, aviso) {
            let antes;
            let mudou = false;
            try {
                await naFila(async () => {
                    antes = ordemEscolhida;
                    const ids = Regras.ordenarJogos(Regras.principais(jogos), antes).map((jogo) => jogo.id);
                    const nova = mudanca(ids);
                    mudou = nova !== ids;
                    if (mudou) await gravarOrdem(nova);
                });
            } catch (erro) {
                avisarFalha(erro);
                return;
            }
            if (!mudou) return;
            aoMudarDados();
            avisar(aviso, () => naFila(() => gravarOrdem(antes)));
        },

        async mostrarNoInicio(ids, visivel, aviso) {
            const mudar = (valor) => gravarPlano(() => ({
                salvar: jogos.filter((jogo) => ids.includes(jogo.id) && jogo.visivel !== valor).map((jogo) => ({ ...jogo, visivel: valor }))
            }));
            try {
                await mudar(visivel);
            } catch (erro) {
                avisarFalha(erro);
                return;
            }
            aoMudarDados();
            avisar(aviso, () => mudar(!visivel));
        }
    });

    // Só deve ser chamada de dentro da fila
    async function gravarOrdem(nova) {
        await Armazenamento.gravarPlano({ salvar: [], config: [{ chave: CONFIG_DA_ORDEM, valor: nova }] });
        ordemEscolhida = nova;
        ordem = []; // o início refaz a ordem na próxima vez que for desenhado
    }

    $("todos-voltar").addEventListener("click", () => voltarPara({ tela: TELA.INICIO }));

    // ---------- Jogo ----------

    const ABAS = [["aba-guia", TELA.JOGO, "guia"], ["aba-trofeus", TELA.TROFEUS, "trofeus"], ["aba-dlcs", TELA.DLCS, "dlcs"]];
    const telaDlcs = TelaDlcs.criar({ criarCapa });

    function detalhesDe(jogo) {
        const situacao = Regras.nomeDaSituacao(jogo);
        return jogo.dlcDe ? situacao : `${jogo.plataforma} · ${situacao}`;
    }

    // Refazer a capa a cada tarefa marcada faria a imagem piscar
    function trocarCapa(lugar, jogo) {
        const capa = JSON.stringify([jogo.id, jogo.nome, jogo.cor, jogo.capa]);
        if (lugar.dataset.capa === capa) return;
        lugar.dataset.capa = capa;
        lugar.replaceChildren(criarCapa(jogo));
    }

    function desenharJogo(jogo) {
        const progresso = Regras.progresso(jogo);
        const pai = jogo.dlcDe ? acharJogo(jogo.dlcDe) : null;
        pintar($("tela-jogo"), jogo.cor);
        $("jogo-nome").textContent = jogo.nome;
        $("jogo-detalhes").textContent = detalhesDe(jogo);
        $("jogo-editar").href = Rotas.criar({ tela: TELA.EDITAR, id: jogo.id });
        $("jogo-editar").setAttribute("aria-label", pai ? "Editar DLC" : "Editar jogo");
        trocarCapa($("jogo-capa"), jogo);

        // Na DLC, o caminho de volta mostra de que jogo ela é
        $("tela-jogo").classList.toggle("eh-dlc", Boolean(pai));
        $("jogo-voltar").hidden = Boolean(pai);
        $("jogo-pai").hidden = !pai;
        $("jogo-dlc").hidden = !pai;
        $("lateral-dlcs").hidden = Boolean(pai);
        $("aba-dlcs").hidden = Boolean(pai);
        if (pai) {
            $("jogo-pai-nome").textContent = pai.nome;
            $("jogo-pai").setAttribute("aria-label", `Voltar a ${pai.nome}`);
            trocarCapa($("jogo-pai-capa"), pai);
        } else telaDlcs.desenhar(jogo, dlcsDe(jogo.id));
        $("jogo-barra").style.width = `${progresso.porcentagem}%`;
        $("jogo-progresso").textContent = progresso.texto;
        ["folha-item", "folha-trofeu", "folha-colar"].forEach((id) => {
            pintar($(id), jogo.cor);
        });

        // Em telas largas, tudo aparece junto e as abas somem (css/style.css)
        $("tela-jogo").dataset.aba = ABAS.find(([, tela]) => tela === rota.tela)[2];
        ABAS.forEach(([id, tela]) => {
            $(id).href = Rotas.criar({ tela, id: jogo.id });
            if (rota.tela === tela) $(id).setAttribute("aria-current", "page");
            else $(id).removeAttribute("aria-current");
        });
        telaGuia.desenhar(jogo);
        telaTrofeus.desenhar(jogo);
    }

    function desenhar() {
        const jogo = rota.id ? acharJogo(rota.id) : null;
        const noFormulario = ehFormulario(rota);
        const vazio = jogos.length === 0 && (rota.tela === TELA.INICIO || rota.tela === TELA.TODOS);

        // Há jogos, mas a pessoa tirou todos do início
        const semVisiveis = rota.tela === TELA.INICIO && !vazio && noInicio().length === 0;

        $("tela-vazia").hidden = !vazio;
        $("tela-sem-visiveis").hidden = !semVisiveis;
        $("tela-inicio").hidden = rota.tela !== TELA.INICIO || vazio || semVisiveis;
        $("tela-todos").hidden = rota.tela !== TELA.TODOS || vazio;
        $("tela-jogo").hidden = !ehJogo(rota);
        $("tela-form").hidden = !noFormulario;

        if (rota.tela === TELA.INICIO && !vazio && !semVisiveis) desenharInicio();
        if (rota.tela === TELA.TODOS && !vazio) telaJogos.desenhar();
        if (ehJogo(rota)) desenharJogo(jogo);
        document.title = jogo ? `${jogo.nome} · GameFlow` : "GameFlow";
    }

    // ---------- Guia e troféus ----------

    /*
     * Grava o que mudanca(jogo) devolver. Responde true se mudou, false se não havia o que mudar
     * e null se não foi possível gravar. Desfazer devolve só o guia, os troféus e a situação (que
     * a platina muda): a capa pode ter sido copiada nesse meio tempo.
     */
    async function mudarGuia(mudanca, aviso) {
        const { id } = rota;
        let antes = null;
        try {
            await mudar(id, (atual) => {
                const novo = mudanca(atual);
                if (novo === atual) return null;
                antes = atual;
                return { ...novo, alteradoEm: new Date().toISOString() };
            });
        } catch (erro) {
            avisarFalha(erro);
            return null;
        }
        if (!antes) return false;
        if (ehJogo(rota) && rota.id === id) desenhar();
        if (aviso) {
            avisar(aviso, () => mudar(id, (atual) => ({ ...atual, secoes: antes.secoes, trofeus: antes.trofeus, situacao: antes.situacao })));
        } else fecharAviso(); // o "desfazer" anterior apagaria o que acabou de entrar
        return true;
    }

    const telaGuia = TelaGuia.criar({ mudar: mudarGuia, avisar, abrirFolha });
    const telaTrofeus = TelaTrofeus.criar({
        mudar: mudarGuia,
        avisar,
        abrirFolha,
        verNoGuia(tarefaId) {
            if (rota.tela !== TELA.JOGO) {
                window.addEventListener("hashchange", () => telaGuia.verTarefa(tarefaId), { once: true });
                trocarPor({ tela: TELA.JOGO, id: rota.id });
            } else telaGuia.verTarefa(tarefaId);
        }
    });

    ABAS.forEach(([id, tela]) => $(id).addEventListener("click", (evento) => {
        if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
        evento.preventDefault();
        if (tela !== rota.tela) trocarPor({ tela, id: rota.id });
    }));

    // Volta para a tela de onde o jogo foi aberto
    $("jogo-voltar").addEventListener("click", () => {
        const deTodos = caminho.at(-2) === Rotas.criar({ tela: TELA.TODOS });
        voltarPara({ tela: deTodos ? TELA.TODOS : TELA.INICIO });
    });

    $("jogo-pai").addEventListener("click", () => voltarAoPai(acharJogo(rota.id).dlcDe));

    // ---------- Formulário: do jogo e da DLC ----------

    // O que muda de um para o outro
    const TEXTOS_DO_FORMULARIO = {
        jogo: {
            novo: "Novo jogo", editar: "Editar jogo", salvar: "Salvar jogo", salvo: "Jogo salvo", excluir: "Excluir jogo", excluido: "Jogo excluído", manter: "Manter jogo",
            nome: "Nome do jogo", exemplo: "Ex.: Bloodborne", capa: "Sem imagem, o jogo ganha uma capa com o nome."
        },
        dlc: {
            novo: "Nova DLC", editar: "Editar DLC", salvar: "Salvar DLC", salvo: "DLC salva", excluir: "Excluir DLC", excluido: "DLC excluída", manter: "Manter DLC",
            nome: "Nome da DLC", exemplo: "Ex.: The Old Hunters", capa: "Sem imagem, a DLC ganha uma capa com o nome."
        }
    };
    let textos = TEXTOS_DO_FORMULARIO.jogo;
    const form = $("form");
    const campoNome = $("f-nome");
    const campoUrl = $("f-url");
    const previa = $("form-previa");

    // A capa no formulário: arquivo é uma imagem nova do aparelho; guardada, a que o jogo já tinha
    let capaNova = { arquivo: null, guardada: null };
    let conferencia = 0; // só a última imagem pedida pode mudar a tela
    let esperaDoEndereco = 0;

    criarOpcoes($("f-plataformas"), "plataforma", Regras.PLATAFORMAS.map((nome) => ({ id: nome, nome })));

    // pai: o jogo principal, quando é uma DLC. A DLC nova começa com a cor dele.
    function abrirFormulario(jogo, pai = null) {
        textos = pai ? TEXTOS_DO_FORMULARIO.dlc : TEXTOS_DO_FORMULARIO.jogo;
        criarOpcoes($("f-situacoes"), "situacao", Regras.situacoesDe(Boolean(pai)));
        form.reset();
        capaNova = { arquivo: null, guardada: jogo && !jogo.capa.url ? jogo.capa.imagem : null };
        campoNome.value = jogo?.nome ?? "";
        campoUrl.value = jogo?.capa.url ?? "";
        corEscolhida = (jogo ?? pai)?.cor ?? Regras.PADRAO.COR;
        form.elements.plataforma.value = jogo?.plataforma ?? Regras.PADRAO.PLATAFORMA;
        form.elements.situacao.value = jogo?.situacao ?? Regras.PADRAO.SITUACAO;

        $("form-titulo").textContent = jogo ? textos.editar : textos.novo;
        $("form-salvar").textContent = jogo ? "Salvar alterações" : textos.salvar;
        $("form-excluir").textContent = textos.excluir;
        $("f-nome-rotulo").textContent = textos.nome;
        campoNome.placeholder = textos.exemplo;
        $("f-campo-plataforma").hidden = Boolean(pai); // a mesma do jogo
        $("form-pai").hidden = !pai;
        $("form-pai-capa").hidden = !pai;
        if (pai) {
            $("form-pai-nome").textContent = pai.nome;
            trocarCapa($("form-pai-capa"), pai);
        }
        $("form-salvar").disabled = false;
        $("form-excluir").hidden = !jogo;
        $("form-levar").hidden = !jogo || Boolean(pai); // as DLCs vão junto com o jogo
        mostrarErroDoNome("");
        desenharCores();
        atualizarPrevia();
    }

    // ---------- Cores do formulário ----------

    let corEscolhida = Regras.PADRAO.COR;

    const LISTAS_DE_COR = [
        { tipo: Cores.TIPO.SOLIDA, lugar: "f-solidas", conta: "f-solidas-conta", criarNova: "Criar cor" },
        { tipo: Cores.TIPO.GRADIENTE, lugar: "f-gradientes", conta: "f-gradientes-conta", criarNova: "Criar gradiente" }
    ];

    function naPaleta(cor) {
        return !Cores.ehPronta(cor) && paleta.some((outra) => outra.id === cor.id);
    }

    function desenharCores() {
        // Uma cor editada na paleta vale também para a escolha que ainda não foi salva
        if (!Cores.ehPronta(corEscolhida)) corEscolhida = paleta.find((cor) => cor.id === corEscolhida.id) ?? corEscolhida;
        const doJogo = acharJogo(rota.id)?.cor;
        const solta = doJogo && !Cores.ehPronta(doJogo) && !naPaleta(doJogo) ? doJogo : null;

        LISTAS_DE_COR.forEach(({ tipo, lugar, conta, criarNova }) => {
            const criadas = Cores.daPaleta(paleta, tipo);
            criarOpcoes($(lugar), "cor", [
                ...(tipo === Cores.TIPO.SOLIDA ? Cores.PRONTAS.map((pronta) => ({ ...pronta, cor: pronta.id })) : []),
                ...criadas.map((cor) => ({ id: cor.id, nome: Cores.nomeDe(cor), cor })),
                // Foi removida da paleta, mas este jogo continua com ela
                ...(solta?.tipo === tipo ? [{ id: solta.id, nome: `${Cores.nomeDe(solta)}, só neste jogo`, cor: solta }] : [])
            ]);
            if (Cores.cabe(paleta, tipo)) {
                $(lugar).append(criarBotao({ classe: "nova-cor", icone: "mais", rotulo: criarNova, foco: `nova-${tipo}`, aoClicar: () => criarCor(tipo) }));
            }
            $(conta).textContent = criadas.length ? `${criadas.length} de ${Cores.MAXIMO} criad${tipo === Cores.TIPO.SOLIDA ? "as" : "os"}` : "";
        });
        pintarFormulario();
    }

    function pintarFormulario() {
        pintar($("tela-form"), corEscolhida);
        form.elements.cor.value = Cores.idDe(corEscolhida);
        const criada = naPaleta(corEscolhida);
        $("f-cor-acoes").hidden = !criada;
        if (criada) {
            const oQue = corEscolhida.tipo === Cores.TIPO.GRADIENTE ? "gradiente" : "cor";
            $("cor-editar").textContent = `Editar ${oQue}`;
            $("cor-remover").textContent = `Remover ${oQue}`;
        }
    }

    // Grava a paleta e, se for o caso, os jogos que mudam com ela. Desfazer devolve os dois.
    async function gravarPaleta(nova, mudados, aviso) {
        const antes = { paleta, escolhida: corEscolhida, cores: new Map(mudados.map(({ id }) => [id, acharJogo(id).cor])) };
        const gravarAs = (lista, salvar) => gravarPlano({ salvar, config: [{ chave: CONFIG_DA_PALETA, valor: lista }] }).then(() => {
            paleta = lista;
        });
        try {
            await gravarAs(nova, mudados);
        } catch (erro) {
            avisarFalha(erro);
            return false;
        }
        avisar(aviso, async () => {
            // Só a cor volta: o resto do jogo pode ter mudado nesse meio tempo
            const deVolta = jogos.filter(({ id }) => antes.cores.has(id)).map((jogo) => ({ ...jogo, cor: antes.cores.get(jogo.id) }));
            await gravarAs(antes.paleta, deVolta);
            if (!ehFormulario(rota)) return;
            corEscolhida = antes.escolhida;
            desenharCores();
        });
        return true;
    }

    function ehFormulario({ tela }) {
        return tela === TELA.NOVO || tela === TELA.NOVA_DLC || tela === TELA.EDITAR;
    }

    // A cor nova parte da que está escolhida, para ser fácil variar
    function criarCor(tipo) {
        const { PRONTAS } = Cores;
        const pronta = Cores.ehPronta(corEscolhida) && PRONTAS.some(({ id }) => id === corEscolhida);
        const corDoCss = getComputedStyle($("tela-form")).getPropertyValue("--cor").trim();
        const base = pronta ? Cores.lerHex(corDoCss) : corEscolhida.valor ?? corEscolhida.de;
        const id = Regras.novoId("p");
        if (tipo === Cores.TIPO.SOLIDA) seletor.abrir({ id, tipo, valor: base }, { nova: true });
        else {
            // Começa com a mesma cor mais clara e em outro matiz, para o gradiente já aparecer
            const { h, s, v } = Cores.paraHsv(base);
            const ate = corEscolhida.ate ?? Cores.deHsv({ h: (h + 50) % 360, s: Math.max(0.5, s), v: Math.min(0.75, v + 0.1) });
            seletor.abrir({ id, tipo, de: base, ate, direcao: 135 }, { nova: true });
        }
    }

    const seletor = SeletorDeCor.criar({
        abrirFolha,
        async aoSalvar(cor, editando) {
            const nova = Cores.guardar(paleta, cor);
            const mudados = editando ? Cores.trocarNosJogos(jogos, cor) : [];
            const oQue = cor.tipo === Cores.TIPO.GRADIENTE ? "Gradiente" : "Cor";
            const feito = cor.tipo === Cores.TIPO.GRADIENTE ? "alterado" : "alterada";
            if (!await gravarPaleta(nova, mudados, editando ? `${oQue} ${feito}` : `${oQue} na sua lista`)) return false;
            corEscolhida = cor;
            desenharCores();
            return true;
        }
    });

    $("cor-editar").addEventListener("click", () => {
        const usos = jogos.filter((jogo) => Cores.idDe(jogo.cor) === corEscolhida.id).length;
        seletor.abrir(corEscolhida, { nova: false, usos });
    });

    $("cor-remover").addEventListener("click", async () => {
        const { id, tipo } = corEscolhida;
        if (!await gravarPaleta(Cores.remover(paleta, id), [], tipo === Cores.TIPO.GRADIENTE ? "Gradiente removido" : "Cor removida")) return;
        // O jogo que já usa a cor continua com ela; nos outros casos, volta para a inicial
        if (Cores.idDe(acharJogo(rota.id)?.cor ?? "") !== id) corEscolhida = Regras.PADRAO.COR;
        desenharCores();
        form.querySelector('input[name="cor"]:checked')?.focus();
    });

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
            mostrarAjudaDaCapa(textos.capa);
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
            if (vez === conferencia) mostrarAjudaDaCapa("Não consegui abrir essa imagem. Vai aparecer a capa com o nome.", true);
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

    $("f-cores").addEventListener("change", (evento) => {
        const id = evento.target.value;
        if (id === Cores.idDe(corEscolhida)) return;
        const pronta = Cores.PRONTAS.some((outra) => outra.id === id);
        const deOutra = pronta ? id : paleta.find((cor) => cor.id === id);
        corEscolhida = deOutra ?? acharJogo(rota.id)?.cor ?? Regras.PADRAO.COR;
        pintarFormulario();
    });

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
        if (rota.tela === TELA.NOVO) {
            voltarPara({ tela: TELA.INICIO });
            return;
        }
        const anterior = Rotas.ler(caminho.at(-2));
        const padrao = { tela: rota.tela === TELA.NOVA_DLC ? TELA.DLCS : TELA.JOGO, id: rota.id };
        voltarPara(ehJogo(anterior) && anterior.id === rota.id ? anterior : padrao);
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
        const pai = rota.tela === TELA.NOVA_DLC ? acharJogo(rota.id) : null;
        if (pai && dlcsDe(pai.id).length >= Regras.LIMITES.DLCS) {
            avisar(`O limite é de ${Regras.LIMITES.DLCS} DLCs em cada jogo.`);
            return;
        }
        if (rota.tela === TELA.NOVO && Regras.principais(jogos).length >= Regras.LIMITES.JOGOS) {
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
            cor: corEscolhida,
            plataforma: pai?.plataforma ?? form.elements.plataforma.value,
            situacao: form.elements.situacao.value,
            dlcDe: pai?.id ?? null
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
        avisar(antes ? "Alterações salvas" : textos.salvo, () => (antes ? gravar(antes) : apagar(jogo.id)));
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

    // ---------- Backup ----------

    // Recebe o plano ou uma função que o calcula na hora de gravar, com os dados já atualizados
    function gravarPlano(planoOuFuncao) {
        return naFila(async () => {
            const plano = typeof planoOuFuncao === "function" ? planoOuFuncao() : planoOuFuncao;
            await Armazenamento.gravarPlano(plano);
            const salvos = new Map(plano.salvar.map((jogo) => [jogo.id, jogo]));
            const fora = new Set(plano.excluir ?? []);
            const mantidos = jogos.filter((jogo) => !fora.has(jogo.id)).map((jogo) => salvos.get(jogo.id) ?? jogo);
            const conhecidos = new Set(mantidos.map((jogo) => jogo.id));
            jogos = [...mantidos, ...plano.salvar.filter((jogo) => !conhecidos.has(jogo.id))];
        });
    }

    function redesenharTudo() {
        if (rota.tela === TELA.INICIO) entrarNoInicio();
        aoMudarDados();
    }

    const telaBackup = TelaBackup.criar({
        obterJogos: () => jogos,
        obterPaleta: () => paleta,
        obterOrdem: () => ordemEscolhida,
        avisar,
        abrirFolha,
        async aplicar(plano, aviso) {
            const antes = jogos;
            const configAntes = { paleta, ordem: ordemEscolhida };
            const gravarTudo = async (mudancas, config) => {
                await gravarPlano({
                    ...mudancas,
                    config: [{ chave: CONFIG_DA_PALETA, valor: config.paleta }, { chave: CONFIG_DA_ORDEM, valor: config.ordem }]
                });
                paleta = config.paleta;
                ordemEscolhida = config.ordem;
            };
            try {
                await gravarTudo(plano, plano);
            } catch (erro) {
                avisarFalha(erro);
                return false;
            }
            Armazenamento.proteger();
            redesenharTudo();
            avisar(aviso, async () => {
                const tinha = new Set(antes.map((jogo) => jogo.id));
                await gravarTudo({ salvar: antes, excluir: plano.salvar.map((jogo) => jogo.id).filter((id) => !tinha.has(id)) }, configAntes);
                redesenharTudo();
            });
            return true;
        }
    });

    $("form-levar").addEventListener("click", () => telaBackup.abrirExportar([rota.id]));

    // ---------- Aplicativo ----------

    let versaoNova = false;

    function desenharAplicativo() {
        const modo = Pwa.modoDeInstalar();
        $("aplicativo").hidden = !modo && !versaoNova;
        $("app-instalar").hidden = modo !== "botao" || versaoNova;
        $("app-atualizar").hidden = !versaoNova;
        if (versaoNova) $("app-texto").textContent = "Há uma versão nova. Seus jogos continuam iguais.";
        else if (modo === "instrucoes") $("app-texto").textContent = "Para instalar, toque em Compartilhar e depois em Adicionar à Tela de Início. O app instalado começa vazio: leve seus jogos com o backup.";
        else $("app-texto").textContent = "Instale para abrir pelo ícone, em janela própria.";
    }

    $("app-instalar").addEventListener("click", Pwa.instalar);
    $("app-atualizar").addEventListener("click", Pwa.atualizar);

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
        // Com uma lista de seleção aberta, o toque fora fecha só a lista
        let listaAberta = false;
        folha.addEventListener("pointerdown", () => {
            listaAberta = Boolean(document.querySelector(".escolha-painel:popover-open"));
        }, { capture: true });
        folha.addEventListener("click", (evento) => {
            if (evento.target !== folha || listaAberta) return;
            const area = folha.getBoundingClientRect();
            const dentro = evento.clientX >= area.left && evento.clientX <= area.right
                && evento.clientY >= area.top && evento.clientY <= area.bottom;
            if (!dentro) folha.close();
        });
    });

    window.addEventListener("popstate", () => {
        if (!history.state?.folha) document.querySelector("dialog.folha[open]")?.close();
    });

    // ---------- Excluir jogo ou DLC ----------

    $("form-excluir").addEventListener("click", () => {
        const jogo = acharJogo(rota.id);
        if (!jogo) return;
        const dlcs = dlcsDe(jogo.id).length;
        const deQuem = jogo.dlcDe ? "desta DLC" : `deste jogo${dlcs ? ` e ${dlcs === 1 ? "da DLC dele" : `das ${dlcs} DLCs dele`}` : ""}`;
        $("excluir-titulo").textContent = `Excluir ${jogo.nome}?`;
        $("excluir-texto").textContent = `O guia, os troféus e o progresso ${deQuem} serão apagados deste aparelho.`;
        $("excluir-nao").textContent = textos.manter;
        $("excluir-sim").textContent = textos.excluir;
        abrirFolha($("folha-excluir"));
    });

    $("excluir-nao").addEventListener("click", () => $("folha-excluir").close());

    $("excluir-sim").addEventListener("click", async () => {
        const jogo = acharJogo(rota.id);
        await fecharFolha($("folha-excluir"));
        if (!jogo) return;
        const apagados = [jogo, ...dlcsDe(jogo.id)];
        try {
            await gravarPlano({ salvar: [], excluir: apagados.map(({ id }) => id) });
        } catch (erro) {
            avisarFalha(erro);
            return;
        }
        avisar(textos.excluido, () => gravarPlano({ salvar: apagados }));
        if (jogo.dlcDe) voltarAoPai(jogo.dlcDe);
        else voltarPara({ tela: TELA.INICIO });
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
        telaBackup.iniciar();
        Pwa.iniciar({
            aoMudarInstalacao: desenharAplicativo,
            aoHaverVersaoNova() {
                versaoNova = true;
                desenharAplicativo();
                avisar("Há uma versão nova do GameFlow.", Pwa.atualizar, "Atualizar", { fixo: true });
            }
        });
    }

    $("tentar-de-novo").addEventListener("click", iniciar);
    iniciar();
})();
