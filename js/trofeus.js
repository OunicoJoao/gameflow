/*
 * trofeus.js
 * Leitura da lista de troféus que a pessoa copia de um site e cola no app (docs/SPEC.md, seção 5).
 * Funções puras: recebem texto e listas, devolvem listas novas. Não conhecem a tela nem os dados salvos.
 *
 * O caminho é: lerLista (entende o texto), conferir (compara com o jogo) e incluir (junta ao jogo).
 */

/* exported Trofeus */
const Trofeus = (function () {
    "use strict";

    const FORMATO = Object.freeze({
        PSNPROFILES: "psnprofiles", // blocos: nome, descrição, meta, porcentagem, raridade, nível
        LINHA: "linha",             // nome | descrição | nível
        SEPARADAS: "separadas"      // uma linha de nome, uma de descrição
    });

    const SITUACAO = Object.freeze({ NOVO: "novo", EXISTE: "existe" });

    const LIMITES = Object.freeze({ NOME_MAX: 120, DESCRICAO_MAX: 500 });

    const NOME_SECRETO = "Troféu secreto";

    // Nível escrito nos sites, em inglês, português e espanhol
    const NIVEIS = Object.freeze({
        platinum: "platina", platina: "platina", platino: "platina",
        gold: "ouro", ouro: "ouro", oro: "ouro",
        silver: "prata", prata: "prata", plata: "prata",
        bronze: "bronze", bronce: "bronze"
    });

    const RARIDADE = "ultra rare|very rare|uncommon|common|rare|ultra raro|muito raro|raro|incomum|comum";
    const SO_RARIDADE = new RegExp(`^(${RARIDADE})$`, "i");
    const RARIDADE_ENTRE_PARENTESES = new RegExp(`\\s*\\((${RARIDADE})\\)`, "gi");
    const PORCENTAGEM = /^\d+([.,]\d+)?\s*%$/;
    const META = /^[\d.,]+\s*\/\s*([\d.,]+)$/;
    const SECRETO = /^(secret( trophy)?|troféu (secreto|oculto)|secreto|oculto)$/i;
    const DATA_OU_HORA = /^(\d{1,2}(st|nd|rd|th) \w{3} \d{4}|\d{1,2}:\d{2}(:\d{2})?( [ap]m)?)$/i;
    const SEPARADOR = /\s*[|\t]\s*/;
    const TODOS_OS_TROFEUS = /todos os (outros |demais )?trof|all (the )?(other )?troph/i;

    function semAcento(texto) {
        return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    }

    function nivelDe(texto) {
        const chave = semAcento(texto);
        return Object.hasOwn(NIVEIS, chave) ? NIVEIS[chave] : null;
    }

    function linhasDe(texto) {
        return String(texto ?? "").split(/\r?\n/).filter((linha) => linha.trim());
    }

    function criar({ nome, descricao = "", nivel = null, meta = null }) {
        if (SECRETO.test(nome)) {
            return { nome: NOME_SECRETO, descricao: "", nivel: null, oculto: true, secreto: true, meta };
        }
        const oculto = /\*$/.test(nome);
        return {
            nome: nome.replace(/\s*\*$/, "").slice(0, LIMITES.NOME_MAX),
            descricao: descricao.slice(0, LIMITES.DESCRICAO_MAX),
            nivel: nivel || (TODOS_OS_TROFEUS.test(descricao) ? "platina" : "bronze"),
            oculto,
            secreto: false,
            meta
        };
    }

    // ---------- Formatos ----------

    function detectarFormato(texto) {
        const linhas = linhasDe(texto);
        const aparadas = linhas.map((linha) => linha.trim());
        // No PSNProfiles, a porcentagem e a raridade ficam sozinhas em linhas seguidas
        if (aparadas.some((linha, i) => PORCENTAGEM.test(linha) && SO_RARIDADE.test(aparadas[i + 1] ?? ""))) {
            return FORMATO.PSNPROFILES;
        }
        const comSeparador = aparadas.filter((linha) => SEPARADOR.test(linha)).length;
        return linhas.length && comSeparador * 2 >= linhas.length ? FORMATO.LINHA : FORMATO.SEPARADAS;
    }

    function lerPsnProfiles(texto) {
        const lista = [];
        let textos = [];       // linhas antes dos números: as duas últimas são o nome e a descrição
        let meta = null;
        let comNumeros = false; // já passou pela porcentagem deste troféu

        function fechar(nivel) {
            const [nome, descricao] = textos.slice(-2);
            if (nome && comNumeros) lista.push(criar({ nome, descricao, nivel, meta }));
            textos = [];
            meta = null;
            comNumeros = false;
        }

        linhasDe(texto).map((linha) => linha.trim()).forEach((linha) => {
            if (PORCENTAGEM.test(linha)) {
                comNumeros = true;
            } else if (META.test(linha)) {
                meta = Number(linha.match(META)[1].replace(/[.,]/g, "")) || null;
            } else if (comNumeros && SO_RARIDADE.test(linha)) {
                return;
            } else if (comNumeros && (nivelDe(linha) || SECRETO.test(linha)) && linha.toLowerCase() !== "secret trophy") {
                fechar(nivelDe(linha));
            } else if (!DATA_OU_HORA.test(linha)) {
                // O nível não foi copiado (acontece no fim da seleção): o próximo nome fecha o anterior
                if (comNumeros) fechar(null);
                textos.push(linha);
            }
        });
        fechar(null);
        return lista;
    }

    function lerPorLinha(texto) {
        return linhasDe(texto).map((linha) => {
            const partes = linha.split(SEPARADOR).map((parte) => parte.trim()).filter(Boolean);
            const posicao = partes.findIndex((parte, i) => i > 0 && nivelDe(parte));
            const nivel = posicao > 0 ? nivelDe(partes.splice(posicao, 1)[0]) : null;
            return partes.length ? criar({ nome: partes[0], descricao: partes[1], nivel }) : null;
        }).filter(Boolean);
    }

    function lerSeparadas(texto) {
        const grupos = [];
        linhasDe(texto)
            .map((linha) => linha.replace(RARIDADE_ENTRE_PARENTESES, "").trim())
            .filter((linha) => linha && !PORCENTAGEM.test(linha) && !SO_RARIDADE.test(linha))
            .forEach((linha) => {
                const atual = grupos.at(-1);
                const nivel = nivelDe(linha);
                if (nivel && atual) atual.nivel = nivel;
                else if (atual && !atual.descricao) atual.descricao = linha;
                else grupos.push({ nome: linha, descricao: "", nivel: null });
            });
        return grupos.map(criar);
    }

    // Entende o texto colado. Sem formato, escolhe sozinho.
    function lerLista(texto, formato = detectarFormato(texto)) {
        if (formato === FORMATO.PSNPROFILES) return lerPsnProfiles(texto);
        if (formato === FORMATO.LINHA) return lerPorLinha(texto);
        return lerSeparadas(texto);
    }

    // ---------- Comparar e incluir ----------

    // Marca o que já está no jogo. Os secretos têm todos o mesmo nome, então são comparados pela quantidade.
    function conferir(lista, atuais) {
        const nomes = new Set(atuais.filter((trofeu) => !trofeu.secreto).map((trofeu) => semAcento(trofeu.nome)));
        let secretosNoJogo = atuais.filter((trofeu) => trofeu.secreto).length;

        return lista.map((item) => {
            if (item.secreto) {
                const existe = secretosNoJogo > 0;
                if (existe) secretosNoJogo--;
                return { ...item, situacao: existe ? SITUACAO.EXISTE : SITUACAO.NOVO };
            }
            const nome = semAcento(item.nome);
            const existe = nomes.has(nome);
            nomes.add(nome);
            return { ...item, situacao: existe ? SITUACAO.EXISTE : SITUACAO.NOVO };
        });
    }

    /*
     * Junta os novos aos troféus do jogo, sem mudar os que já existem.
     * Quando a pessoa cola de novo a mesma lista, agora com os secretos revelados, cada revelado
     * ocupa o lugar de um secreto. Só vale se a lista repete algum troféu do jogo (uma lista só
     * de DLC não repete nenhum) e nunca tira um secreto já ganho ou ligado a uma tarefa.
     */
    function incluir(atuais, conferidos, { novoId, ligados = new Set() }) {
        const novos = conferidos.filter((item) => item.situacao === SITUACAO.NOVO);
        const mesmaLista = conferidos.some((item) => !item.secreto && item.situacao === SITUACAO.EXISTE);
        let trocar = mesmaLista ? novos.filter((item) => !item.secreto).length : 0;

        const mantidos = atuais.filter((trofeu) => {
            if (!trofeu.secreto || trofeu.feito || ligados.has(trofeu.id) || trocar === 0) return true;
            trocar--;
            return false;
        });
        const incluidos = novos.map((item) => {
            const trofeu = { id: novoId(), ...item, feito: false, perdivel: false };
            delete trofeu.situacao; // só serve na conferência
            return trofeu;
        });
        return [...mantidos, ...incluidos];
    }

    return Object.freeze({ FORMATO, SITUACAO, NOME_SECRETO, detectarFormato, lerLista, conferir, incluir });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = Trofeus;
}
