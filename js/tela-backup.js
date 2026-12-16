/*
 * tela-backup.js
 * Exportar os jogos para um arquivo e trazê-los de volta. As regras ficam em backup.js.
 */

/* global Regras, Cores, Backup, Capas, Armazenamento, Elementos */
/* exported TelaBackup */
const TelaBackup = (function () {
    "use strict";

    const { MODO } = Backup;
    const { criarOpcoes, criar: criarElemento } = Elementos;
    const CONFIG = "backup";

    const $ = (id) => document.getElementById(id);

    function quantos(n, um, varios) {
        return `${n} ${n === 1 ? um : varios}`;
    }

    /*
     * obterJogos(), obterPaleta() e obterOrdem(): os jogos do aparelho, as cores criadas e a ordem escolhida
     * aplicar(plano, aviso): grava o plano de uma vez e oferece desfazer; responde se gravou
     */
    function criar({ obterJogos, obterPaleta, obterOrdem, aplicar, avisar, abrirFolha }) {
        let config = {}; // { exportadoEm, lembradoEm }

        // ---------- Exportar ----------

        async function exportar() {
            try {
                const jogos = obterJogos();
                const imagens = {};
                for (const { capa } of jogos) {
                    const blob = capa.imagem && await Armazenamento.lerImagem(capa.imagem);
                    if (blob) imagens[capa.imagem] = await Capas.paraTexto(blob);
                }
                const arquivo = new Blob([JSON.stringify(Backup.montar(jogos, imagens, { paleta: obterPaleta(), ordem: obterOrdem() }))], { type: "application/json" });
                const endereco = URL.createObjectURL(arquivo);
                const link = criarElemento("a");
                link.href = endereco;
                link.download = Backup.nomeDoArquivo();
                document.body.append(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(endereco), 60000);
                avisar(`Backup de ${quantos(jogos.length, "jogo", "jogos")} exportado`);
            } catch (erro) {
                console.error("GameFlow: não foi possível exportar.", erro);
                avisar("Não foi possível criar o backup.");
                return;
            }
            await salvarConfig({ exportadoEm: new Date().toISOString() });
            desenhar();
        }

        async function salvarConfig(mudanca) {
            config = { ...config, ...mudanca };
            await Armazenamento.salvarConfig(CONFIG, config).catch(() => {});
        }

        function desenhar() {
            const data = config.exportadoEm && new Date(config.exportadoEm);
            $("backup-ultimo").textContent = data
                ? `Último backup: ${data.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}.`
                : "Você ainda não fez nenhum backup.";
        }

        // ---------- Importar ----------

        const folha = $("folha-importar");
        let lido = null; // { jogos, imagens, recusados }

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
            mostrarConferencia();
            abrirFolha(folha);
        }

        function linha(nome, quantidade, detalhe) {
            const item = criarElemento("li");
            const textos = criarElemento("span");
            textos.append(criarElemento("strong", "", nome), criarElemento("small", "", detalhe));
            item.append(textos, criarElemento("b", "", String(quantidade)));
            return item;
        }

        function mostrarConferencia() {
            const { novos, iguais, diferentes, soMeus } = Backup.comparar(obterJogos(), lido.jogos);
            const nomes = (lista) => {
                const primeiros = lista.slice(0, 3).map((jogo) => jogo.nome).join(", ");
                return lista.length > 3 ? `${primeiros} e mais ${lista.length - 3}` : primeiros;
            };
            $("importar-resumo").replaceChildren(...[
                novos.length && linha("Novos", novos.length, nomes(novos)),
                diferentes.length && linha("Diferentes dos seus", diferentes.length, nomes(diferentes)),
                iguais.length && linha("Iguais aos seus", iguais.length, "Nada muda neles"),
                lido.recusados && linha("Não puderam ser lidos", lido.recusados, "Ficam de fora")
            ].filter(Boolean));

            const opcoes = [];
            if (diferentes.length) opcoes.push({ id: MODO.MANTER, nome: "Manter os meus" }, { id: MODO.ARQUIVO, nome: "Usar os do arquivo" });
            else if (soMeus.length) opcoes.push({ id: MODO.MANTER, nome: "Juntar aos meus" });
            if (soMeus.length) opcoes.push({ id: MODO.TUDO, nome: "Substituir tudo" });
            criarOpcoes($("importar-modos"), "modo", opcoes);
            $("importar-escolha").hidden = opcoes.length < 2;
            $("importar-legenda").textContent = diferentes.length ? "Como juntar" : "Os seus jogos";
            const primeira = $("importar-modos").querySelector("input");
            if (primeira) primeira.checked = true;
            desenharEscolha();
        }

        function modoEscolhido() {
            return $("importar-modos").querySelector("input:checked")?.value ?? MODO.MANTER;
        }

        function desenharEscolha() {
            const plano = Backup.planejar(obterJogos(), lido.jogos, modoEscolhido());
            const nada = plano.salvar.length === 0 && plano.excluir.length === 0;
            const passou = plano.total > Regras.LIMITES.JOGOS;
            const apagando = plano.excluir.length;

            let aviso = "";
            if (passou) aviso = `Ficariam ${plano.total} jogos, e o limite é de ${Regras.LIMITES.JOGOS}.`;
            else if (apagando) aviso = `${quantos(apagando, "jogo seu, que não está no arquivo, será apagado", "jogos seus, que não estão no arquivo, serão apagados")}.`;
            else if (nada) aviso = "Nada muda com esta escolha.";
            $("importar-aviso").textContent = aviso;
            $("importar-aviso").classList.toggle("com-erro", Boolean(passou || apagando));

            const botao = $("importar-confirmar");
            botao.disabled = nada || passou;
            botao.textContent = apagando ? "Substituir tudo" : "Importar";
            botao.classList.toggle("botao-perigo", apagando > 0);
            botao.classList.toggle("botao-claro", apagando === 0);
        }

        $("importar-modos").addEventListener("change", desenharEscolha);
        $("importar-cancelar").addEventListener("click", () => folha.close());

        $("form-importar").addEventListener("submit", async (evento) => {
            evento.preventDefault();
            const { salvar, excluir } = Backup.planejar(obterJogos(), lido.jogos, modoEscolhido());
            const paleta = modoEscolhido() === MODO.TUDO ? lido.paleta : Cores.juntarPaletas(obterPaleta(), lido.paleta);
            const ordem = Backup.ordemDepois(obterOrdem(), lido.ordem, { modo: modoEscolhido(), temJogos: obterJogos().length > 0 });
            const imagens = salvar.map((jogo) => jogo.capa.imagem).filter(Boolean)
                .map((id) => ({ id, blob: Capas.deTexto(lido.imagens[id]) }));
            const gravou = await aplicar({ salvar, excluir, imagens, paleta, ordem }, `${quantos(salvar.length, "jogo importado", "jogos importados")}`);
            if (gravou) folha.close();
        });

        // ---------- Botões e lembrete ----------

        $("backup-exportar").addEventListener("click", exportar);
        ["backup-importar", "vazio-importar"].forEach((id) => $(id).addEventListener("click", () => $("importar-arquivo").click()));
        $("importar-arquivo").addEventListener("change", aoEscolherArquivo);

        // Chamada ao abrir o app
        async function iniciar() {
            config = await Armazenamento.lerConfig(CONFIG).catch(() => null) ?? {};
            desenhar();
            if (!Backup.precisaLembrar(obterJogos(), config)) return;
            avisar("Faz um tempo que você não guarda um backup.", exportar, "Exportar");
            salvarConfig({ lembradoEm: new Date().toISOString() });
        }

        return Object.freeze({ iniciar, exportar });
    }

    return Object.freeze({ criar });
})();
