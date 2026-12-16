/*
 * tela-backup.js
 * Exportar os jogos para um arquivo e trazê-los de volta: tudo, ou só alguns jogos e partes.
 * As regras ficam em backup.js e juntar.js.
 */

/* global Regras, Backup, Juntar, Capas, Armazenamento, Elementos, Escolha */
/* exported TelaBackup */
const TelaBackup = (function () {
    "use strict";

    const { MODO } = Backup;
    const { criarOpcoes, criarBotao, criarIcone, criar: criarElemento } = Elementos;
    const CONFIG = "backup";
    const BUSCA_A_PARTIR_DE = 8; // jogos

    const $ = (id) => document.getElementById(id);

    // ---------- Textos ----------

    function quantos(n, um, varios) {
        return `${n} ${n === 1 ? um : varios}`;
    }

    // "12 tarefas, 1 anotação e 5 troféus"; vazio quando não há nada
    function frase({ tarefas, anotacoes, trofeus }) {
        return new Intl.ListFormat("pt-BR").format([
            tarefas && quantos(tarefas, "tarefa", "tarefas"),
            anotacoes && quantos(anotacoes, "anotação", "anotações"),
            trofeus && quantos(trofeus, "troféu", "troféus")
        ].filter(Boolean));
    }

    function somar(contas) {
        return contas.reduce((total, conta) => Object.fromEntries(Object.keys(total).map((parte) => [parte, total[parte] + conta[parte]])));
    }

    // Um jogo e as DLCs dele aparecem em uma linha só: junta o que Backup.conferir() disse de cada um
    function agrupar(conferidos) {
        const grupos = new Map();
        conferidos.forEach((item) => grupos.set(item.dono, [...(grupos.get(item.dono) ?? []), item]));
        return [...grupos.values()].map(([principal, ...dlcs]) => {
            const todos = [principal, ...dlcs];
            return {
                ...principal,
                itens: todos,
                mudou: todos.some((item) => item.mudou),
                conta: somar(todos.map((item) => item.conta)),
                trouxe: somar(todos.map((item) => item.trouxe)),
                dlcs: dlcs.filter((item) => item.meu || item.mudou).length,
                dlcsNovas: dlcs.filter((item) => !item.meu && item.mudou).length
            };
        });
    }

    // O que acontece com um jogo do arquivo
    function descreverImportacao({ meu, mudou, conta, trouxe, dlcs, dlcsNovas }, modo) {
        if (!meu) {
            if (!mudou) return "Novo · sem nada do que você marcou";
            return ["Novo", frase(conta) || "só o cadastro", dlcs && quantos(dlcs, "DLC", "DLCs")].filter(Boolean).join(" · ");
        }
        if (!mudou) return modo === MODO.ARQUIVO ? "Você já tem · nada muda" : "Você já tem · nada falta";
        const partes = modo === MODO.ARQUIVO
            ? ["Troca o seu", frase(trouxe)]
            : ["Você já tem", frase(trouxe) && `mais ${frase(trouxe)}`, trouxe.completados && `completa ${quantos(trouxe.completados, "item", "itens")}`];
        if (dlcsNovas) partes.push(quantos(dlcsNovas, "DLC nova", "DLCs novas"));
        if (trouxe.fora) partes.push(`${trouxe.fora} não ${trouxe.fora === 1 ? "cabe" : "cabem"}`);
        return partes.filter(Boolean).join(" · ");
    }

    function descreverResultado(mudaram) {
        const novos = mudaram.filter((item) => !item.meu).length;
        const meus = mudaram.filter((item) => item.meu);
        const textoDosNovos = quantos(novos, "jogo novo", "jogos novos");
        if (!meus.length) return quantos(novos, "jogo importado", "jogos importados");
        if (novos) return `${textoDosNovos} e ${quantos(meus.length, "atualizado", "atualizados")}`;
        return meus.length === 1 ? `${meus[0].resultado.nome} atualizado` : quantos(meus.length, "jogo atualizado", "jogos atualizados");
    }

    // ---------- Escolhas das duas janelas ----------

    // Tarefas, anotações e troféus, para marcar quantas quiser
    function criarPartes(lugar, aoMudar) {
        lugar.addEventListener("change", aoMudar);
        return Object.freeze({
            mostrar(disponiveis) {
                lugar.replaceChildren(...Juntar.PARTES.filter(({ id }) => disponiveis.includes(id)).map(({ id, nome }) => {
                    const rotulo = criarElemento("label");
                    const campo = criarElemento("input");
                    campo.type = "checkbox";
                    campo.value = id;
                    campo.checked = true;
                    rotulo.append(campo, criarElemento("span", "", nome));
                    return rotulo;
                }));
            },
            marcadas: () => [...lugar.querySelectorAll("input:checked")].map((campo) => campo.value)
        });
    }

    /*
     * Lista de jogos para marcar, com busca quando são muitos. As linhas são criadas uma vez só:
     * marcar muda a que já existe, e o teclado não perde o lugar.
     */
    function criarListaDeJogos(lugar, aoMudar) {
        let jogos = [];
        let marcados = new Set();
        let linhas = new Map();

        const topo = criarElemento("div", "lista-jogos-topo");
        const titulo = criarElemento("h3");
        titulo.id = `${lugar.id}-titulo`;
        const todos = criarBotao({
            classe: "botao-texto",
            aoClicar() {
                marcados = new Set(marcados.size === jogos.length ? [] : jogos.map((jogo) => jogo.id));
                aoMudar();
            }
        });
        topo.append(titulo, todos);
        const busca = criarElemento("input", "busca");
        busca.type = "search";
        busca.autocomplete = "off";
        busca.placeholder = "Buscar jogo";
        busca.setAttribute("aria-label", "Buscar jogo");
        const lista = criarElemento("div");
        lista.setAttribute("role", "group");
        lista.setAttribute("aria-labelledby", titulo.id);
        const nenhum = criarElemento("p", "lista-jogos-nenhum", "Nenhum jogo com esse nome.");
        nenhum.setAttribute("role", "status");
        lugar.replaceChildren(topo, busca, lista, nenhum);

        function criarLinha({ id, nome }) {
            const botao = criarBotao({
                classe: "linha-marcar",
                aoClicar() {
                    if (!marcados.delete(id)) marcados.add(id);
                    aoMudar();
                }
            });
            botao.setAttribute("role", "checkbox");
            const quadro = criarElemento("span", "quadro");
            quadro.append(criarIcone("certo"));
            const textos = criarElemento("span", "conferencia-textos");
            const detalhe = criarElemento("span");
            textos.append(criarElemento("strong", "", nome), " ", detalhe);
            botao.append(quadro, textos);
            return { botao, detalhe };
        }

        function filtrar() {
            const achados = new Set(Regras.buscarJogos(jogos, busca.value));
            jogos.forEach((jogo) => {
                linhas.get(jogo.id).botao.hidden = !achados.has(jogo);
            });
            nenhum.hidden = achados.size > 0;
        }

        busca.addEventListener("input", filtrar);
        busca.addEventListener("keydown", (evento) => {
            if (evento.key === "Enter") evento.preventDefault(); // não confirma a janela
        });

        return Object.freeze({
            mostrar(novos, idsMarcados = novos.map((jogo) => jogo.id)) {
                jogos = novos;
                marcados = new Set(idsMarcados);
                linhas = new Map(jogos.map((jogo) => [jogo.id, criarLinha(jogo)]));
                lista.replaceChildren(...[...linhas.values()].map(({ botao }) => botao));
                busca.value = "";
                busca.hidden = jogos.length < BUSCA_A_PARTIR_DE;
                filtrar();
            },
            // descrever(id): o texto debaixo do nome
            atualizar(descrever) {
                titulo.textContent = jogos.length > 1 ? `Jogos · ${marcados.size} de ${jogos.length}` : "Jogo";
                todos.hidden = jogos.length < 2;
                todos.textContent = marcados.size === jogos.length ? "Desmarcar todos" : "Marcar todos";
                linhas.forEach(({ botao, detalhe }, id) => {
                    botao.setAttribute("aria-checked", String(marcados.has(id)));
                    detalhe.textContent = descrever(id);
                });
            },
            marcados: () => jogos.filter((jogo) => marcados.has(jogo.id))
        });
    }

    /*
     * obterJogos(), obterPaleta() e obterOrdem(): os jogos do aparelho (com as DLCs), as cores criadas
     * e a ordem escolhida
     * aplicar(plano, aviso): grava o plano de uma vez e oferece desfazer; responde se gravou
     */
    function criar({ obterJogos, obterPaleta, obterOrdem, aplicar, avisar, abrirFolha }) {
        let config = {}; // { exportadoEm, lembradoEm }

        function naOrdem(jogos) {
            return Regras.ordenarJogos(jogos, obterOrdem());
        }

        // As listas mostram só os principais; as DLCs vão e vêm junto com o jogo delas
        function meusPrincipais() {
            return Regras.principais(obterJogos());
        }

        function comDlcs(principais) {
            return principais.flatMap((jogo) => [jogo, ...Regras.dlcsDe(obterJogos(), jogo.id)]);
        }

        // ---------- Exportar ----------

        // Sem escolhas, é o backup completo. Responde se o arquivo foi criado.
        async function exportar({ jogos = meusPrincipais(), partes = Juntar.TODAS } = {}) {
            const completo = jogos.length === meusPrincipais().length;
            const inteiro = completo && Juntar.saoTodas(partes);
            const levar = Backup.comConteudo(comDlcs(jogos), partes);
            const principais = Regras.principais(levar);
            try {
                const imagens = {};
                for (const { capa } of levar) {
                    const blob = capa.imagem && await Armazenamento.lerImagem(capa.imagem);
                    if (blob) imagens[capa.imagem] = await Capas.paraTexto(blob);
                }
                const conteudo = Backup.montar(levar, imagens, { partes, completo, paleta: obterPaleta(), ordem: obterOrdem() });
                baixar(JSON.stringify(conteudo), Backup.nomeDoArquivo(new Date(), { jogos: principais, partes, completo }));
                const quais = principais.length === 1 ? principais[0].nome : quantos(principais.length, "jogo", "jogos");
                avisar(inteiro ? `Backup de ${quantos(principais.length, "jogo", "jogos")} exportado` : `Arquivo de ${quais} exportado`);
            } catch (erro) {
                console.error("GameFlow: não foi possível exportar.", erro);
                avisar("Não foi possível criar o arquivo.");
                return false;
            }
            // Um arquivo parcial não guarda tudo: o lembrete de backup continua valendo
            if (inteiro) {
                await salvarConfig({ exportadoEm: new Date().toISOString() });
                desenhar();
            }
            return true;
        }

        function baixar(texto, nome) {
            const endereco = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
            const link = criarElemento("a");
            link.href = endereco;
            link.download = nome;
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(endereco), 60000);
        }

        async function salvarConfig(mudanca) {
            config = { ...config, ...mudanca };
            await Armazenamento.salvarConfig(CONFIG, config).catch(() => {});
        }

        function desenhar() {
            const data = config.exportadoEm && new Date(config.exportadoEm);
            $("backup-ultimo").textContent = data
                ? `Último backup completo: ${data.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}.`
                : "Você ainda não fez nenhum backup completo.";
        }

        const folhaExportar = $("folha-exportar");
        const partesDoExportar = criarPartes($("exportar-partes"), desenharExportar);
        const jogosDoExportar = criarListaDeJogos($("exportar-jogos"), desenharExportar);

        // Sem ids, começa com tudo marcado
        function abrirExportar(ids) {
            partesDoExportar.mostrar(Juntar.TODAS);
            jogosDoExportar.mostrar(naOrdem(meusPrincipais()), ids);
            desenharExportar();
            $("exportar-corpo").scrollTop = 0;
            abrirFolha(folhaExportar);
        }

        function desenharExportar() {
            const partes = partesDoExportar.marcadas();
            const tudo = Juntar.saoTodas(partes);
            const principais = meusPrincipais();
            const detalhes = new Map(principais.map((jogo) => {
                const [, ...dlcs] = Backup.comConteudo(comDlcs([jogo]), partes);
                const conta = somar(comDlcs([jogo]).map((cada) => Backup.contarPartes(cada, partes)));
                const texto = frase(conta) || (tudo ? "Só o cadastro" : "Nada do que você marcou");
                return [jogo.id, dlcs.length ? `${texto} · ${quantos(dlcs.length, "DLC", "DLCs")}` : texto];
            }));
            jogosDoExportar.atualizar((id) => detalhes.get(id));

            const marcados = jogosDoExportar.marcados();
            const levar = partes.length ? Backup.comConteudo(comDlcs(marcados), partes) : [];
            const completo = tudo && marcados.length === principais.length;
            let aviso = "Backup completo: guarda tudo o que está neste aparelho.";
            if (!partes.length) aviso = "Marque pelo menos uma parte.";
            else if (!marcados.length) aviso = "Marque pelo menos um jogo.";
            else if (!levar.length) aviso = "Os jogos marcados não têm nada disso.";
            else if (!completo) aviso = "Arquivo parcial: leva só o que está marcado e não substitui o backup completo.";
            $("exportar-aviso").textContent = aviso;
            $("exportar-confirmar").disabled = levar.length === 0;
        }

        $("exportar-cancelar").addEventListener("click", () => folhaExportar.close());
        $("form-exportar").addEventListener("submit", async (evento) => {
            evento.preventDefault();
            if ($("exportar-confirmar").disabled) return;
            if (await exportar({ jogos: jogosDoExportar.marcados(), partes: partesDoExportar.marcadas() })) folhaExportar.close();
        });

        // ---------- Importar ----------

        const folhaImportar = $("folha-importar");
        const partesDoImportar = criarPartes($("importar-partes"), desenharImportar);
        const jogosDoImportar = criarListaDeJogos($("importar-jogos"), desenharImportar);
        let lido = null;          // o que Backup.ler() devolveu
        let outroLugar = null;    // { id, destino }: a pessoa escolheu em que jogo colocar o jogo "id"
        let destinoDe = null;     // id do jogo que o campo "Colocar em" está mostrando

        async function aoEscolherArquivo(evento) {
            const [arquivo] = evento.target.files;
            evento.target.value = ""; // permite escolher o mesmo arquivo de novo
            if (!arquivo) return;
            const resultado = Backup.ler(await arquivo.text().catch(() => ""));
            if (resultado.erro) {
                avisar(resultado.erro);
                return;
            }
            lido = resultado;
            outroLugar = null;
            destinoDe = null;
            $("importar-recusados").textContent = lido.recusados
                ? `${quantos(lido.recusados, "item do arquivo não pôde ser lido e fica", "itens do arquivo não puderam ser lidos e ficam")} de fora.` : "";
            mostrarModos();
            partesDoImportar.mostrar(lido.partes);
            $("importar-campo-partes").hidden = lido.partes.length < 2;
            jogosDoImportar.mostrar(Regras.ordenarJogos(Regras.principais(lido.jogos), lido.ordem));
            desenharImportar();
            $("importar-corpo").scrollTop = 0;
            abrirFolha(folhaImportar);
        }

        function mostrarModos() {
            const meus = obterJogos();
            const opcoes = [
                { id: MODO.FALTA, nome: "Só o que falta" },
                { id: MODO.ARQUIVO, nome: "Usar o do arquivo" },
                // Um arquivo parcial apagaria o resto
                ...(lido.completo && Backup.soMeus(meus, lido.jogos).length ? [{ id: MODO.TUDO, nome: "Substituir tudo" }] : [])
            ];
            criarOpcoes($("importar-modos"), "modo", opcoes);
            $("importar-modos").querySelector("input").checked = true;
        }

        function modoEscolhido() {
            return $("importar-modos").querySelector("input:checked").value;
        }

        const AJUDA_DO_MODO = {
            [MODO.FALTA]: "O que você já tem não muda: entra só o que falta.",
            [MODO.ARQUIVO]: "Nos jogos que você já tem, o que estiver marcado abaixo é trocado pelo do arquivo.",
            [MODO.TUDO]: "Este aparelho fica igual ao backup."
        };

        function conferir() {
            const destino = outroLugar ? { [outroLugar.id]: outroLugar.destino } : {};
            return agrupar(Backup.conferir(obterJogos(), lido, { modo: modoEscolhido(), partes: partesDoImportar.marcadas(), destino }));
        }

        function escolhidosDe(conferidos) {
            const marcados = new Set(jogosDoImportar.marcados().map((jogo) => jogo.id));
            return conferidos.filter(({ jogo }) => marcados.has(jogo.id));
        }

        // Em que jogo colocar: só com um jogo marcado, quando o app não acertou sozinho ou a pessoa quer outro
        const escolhaDoDestino = Escolha.criar($("importar-destino"), {
            rotulo: $("importar-destino-rotulo"),
            dicaDaBusca: "Procurar um jogo",
            aoMudar(destino) {
                outroLugar = { id: destinoDe, destino };
                desenharImportar();
            }
        });

        function desenharDestino(conferidos) {
            const marcados = jogosDoImportar.marcados();
            const meus = meusPrincipais();
            const mostrar = marcados.length === 1 && meus.length > 0 && modoEscolhido() !== MODO.TUDO;
            $("importar-campo-destino").hidden = !mostrar;
            if (!mostrar || destinoDe === marcados[0].id) return;
            destinoDe = marcados[0].id;
            const { meu } = conferidos.find(({ jogo }) => jogo.id === destinoDe);
            escolhaDoDestino.definir([
                { id: "", nome: "Um jogo novo" },
                ...naOrdem(meus).map(({ id, nome, plataforma }) => ({ id, nome, detalhe: plataforma }))
            ], meu?.id ?? "");
        }

        function desenharImportar() {
            // A escolha de lugar vale para um jogo só: com outra seleção, o app volta a achar sozinho
            const marcados = jogosDoImportar.marcados();
            if (marcados.length !== 1 || marcados[0].id !== destinoDe) {
                outroLugar = null;
                destinoDe = null;
            }
            const modo = modoEscolhido();
            const trocarTudo = modo === MODO.TUDO;
            const conferidos = conferir();
            const porId = new Map(conferidos.map((item) => [item.jogo.id, item]));
            jogosDoImportar.atualizar((id) => descreverImportacao(porId.get(id), modo));
            desenharDestino(conferidos);
            $("importar-ajuda").textContent = AJUDA_DO_MODO[modo];
            // Sem nenhum jogo em comum, juntar de um jeito ou de outro dá no mesmo
            const podeTrocarTudo = Boolean($("importar-modos").querySelector(`[value="${MODO.TUDO}"]`));
            $("importar-campo-modo").hidden = !podeTrocarTudo && !conferidos.some((item) => item.meu);
            $("importar-escolhas").hidden = trocarTudo;

            const principais = new Set(meusPrincipais().map((jogo) => jogo.id));
            const { salvar, excluir, total } = trocarTudo ? Backup.planejarTroca(obterJogos(), lido) : Backup.planejar(obterJogos(), escolhidosDe(conferidos).flatMap((grupo) => grupo.itens));
            const apagando = excluir.filter((id) => principais.has(id)).length;
            const passou = total > Regras.LIMITES.JOGOS;
            const nada = salvar.length + excluir.length === 0;

            let aviso = "";
            if (passou) aviso = `Ficariam ${total} jogos, e o limite é de ${Regras.LIMITES.JOGOS}.`;
            else if (apagando) aviso = `${quantos(apagando, "jogo seu, que não está no arquivo, será apagado", "jogos seus, que não estão no arquivo, serão apagados")}.`;
            else if (excluir.length) aviso = `${quantos(excluir.length, "DLC sua, que não está no arquivo, será apagada", "DLCs suas, que não estão no arquivo, serão apagadas")}.`;
            else if (!partesDoImportar.marcadas().length) aviso = "Marque pelo menos uma parte.";
            else if (!marcados.length) aviso = "Marque pelo menos um jogo.";
            else if (nada) aviso = "Nada muda com estas escolhas.";
            $("importar-aviso").textContent = aviso;
            $("importar-aviso").classList.toggle("com-erro", passou || excluir.length > 0);

            const botao = $("importar-confirmar");
            botao.disabled = nada || passou;
            botao.textContent = trocarTudo ? "Substituir tudo" : "Importar";
            botao.classList.toggle("botao-perigo", trocarTudo);
            botao.classList.toggle("botao-claro", !trocarTudo);
        }

        $("importar-modos").addEventListener("change", desenharImportar);
        $("importar-cancelar").addEventListener("click", () => folhaImportar.close());

        $("form-importar").addEventListener("submit", async (evento) => {
            evento.preventDefault();
            if ($("importar-confirmar").disabled) return;
            const meus = obterJogos();
            const modo = modoEscolhido();
            const escolhidos = escolhidosDe(conferir());
            const { salvar, excluir } = modo === MODO.TUDO ? Backup.planejarTroca(meus, lido) : Backup.planejar(meus, escolhidos.flatMap((grupo) => grupo.itens));
            const inteiro = lido.completo && escolhidos.length === Regras.principais(lido.jogos).length && Juntar.saoTodas(partesDoImportar.marcadas());
            const imagens = [...new Set(salvar.map((jogo) => jogo.capa.imagem))]
                .filter((id) => id && Object.hasOwn(lido.imagens, id))
                .map((id) => ({ id, blob: Capas.deTexto(lido.imagens[id]) }));
            const aviso = modo === MODO.TUDO ? "Jogos substituídos pelos do arquivo" : descreverResultado(escolhidos.filter((item) => item.mudou));
            const gravou = await aplicar({
                salvar,
                excluir,
                imagens,
                paleta: Backup.paletaDepois(obterPaleta(), lido, { modo, salvar, inteiro }),
                ordem: Backup.ordemDepois(obterOrdem(), lido.ordem, { modo, temJogos: meus.length > 0 })
            }, aviso);
            if (gravou) folhaImportar.close();
        });

        // ---------- Botões e lembrete ----------

        $("backup-exportar").addEventListener("click", () => abrirExportar());
        ["backup-importar", "vazio-importar"].forEach((id) => $(id).addEventListener("click", () => $("importar-arquivo").click()));
        $("importar-arquivo").addEventListener("change", aoEscolherArquivo);

        // Chamada ao abrir o app
        async function iniciar() {
            config = await Armazenamento.lerConfig(CONFIG).catch(() => null) ?? {};
            desenhar();
            if (!Backup.precisaLembrar(obterJogos(), config)) return;
            avisar("Faz um tempo que você não guarda um backup.", () => exportar(), "Exportar");
            salvarConfig({ lembradoEm: new Date().toISOString() });
        }

        return Object.freeze({ iniciar, exportar, abrirExportar });
    }

    return Object.freeze({ criar });
})();
