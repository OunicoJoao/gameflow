/*
 * capas.js
 * Imagens das capas (docs/SPEC.md, seção 6.4): reduzir, copiar de um endereço e mostrar.
 * Toda imagem guardada passa por reduzir(), que também descarta os dados escondidos da foto.
 */

/* global Armazenamento */
/* exported Capas */
const Capas = (function () {
    "use strict";

    const LARGURA = 600;
    const ALTURA = 800;
    const QUALIDADE = 0.85;
    const TAMANHO_MAXIMO = 25 * 1024 * 1024;
    const ESPERA_MS = 15000;

    const enderecos = new Map(); // id da imagem guardada -> endereço blob:

    function carregar(endereco) {
        return new Promise((resolver, rejeitar) => {
            const imagem = new Image();
            imagem.referrerPolicy = "no-referrer";
            imagem.onload = () => resolver(imagem);
            imagem.onerror = () => rejeitar(new Error("A imagem não abriu"));
            imagem.src = endereco;
        });
    }

    // Diminui para caber em 600 x 800 (nunca aumenta) e converte para JPEG
    async function reduzir(arquivo) {
        if (arquivo.size > TAMANHO_MAXIMO) throw new Error("Imagem grande demais");
        const endereco = URL.createObjectURL(arquivo);
        try {
            const imagem = await carregar(endereco);
            const largura = imagem.naturalWidth || LARGURA;
            const altura = imagem.naturalHeight || ALTURA;
            const escala = Math.min(1, LARGURA / largura, ALTURA / altura);
            const tela = document.createElement("canvas");
            tela.width = Math.max(1, Math.round(largura * escala));
            tela.height = Math.max(1, Math.round(altura * escala));
            const pincel = tela.getContext("2d");
            pincel.fillStyle = "#ffffff"; // JPEG não tem transparência
            pincel.fillRect(0, 0, tela.width, tela.height);
            pincel.drawImage(imagem, 0, 0, tela.width, tela.height);
            return await new Promise((resolver, rejeitar) => {
                tela.toBlob((blob) => (blob ? resolver(blob) : rejeitar(new Error("Não foi possível converter"))), "image/jpeg", QUALIDADE);
            });
        } finally {
            URL.revokeObjectURL(endereco);
        }
    }

    // Tenta copiar a imagem de um endereço. Muitos sites não permitem: nesse caso, devolve null.
    async function copiar(url) {
        try {
            const resposta = await fetch(url, {
                credentials: "omit",
                referrerPolicy: "no-referrer",
                signal: AbortSignal.timeout(ESPERA_MS)
            });
            if (!resposta.ok) return null;
            return await reduzir(await resposta.blob());
        } catch {
            return null;
        }
    }

    // ---------- Para o arquivo de backup ----------

    function paraTexto(blob) {
        return new Promise((resolver, rejeitar) => {
            const leitor = new FileReader();
            leitor.onload = () => resolver(leitor.result);
            leitor.onerror = () => rejeitar(leitor.error);
            leitor.readAsDataURL(blob);
        });
    }

    // Recebe só o que Backup.ler já conferiu: "data:image/...;base64,..."
    function deTexto(texto) {
        const [cabecalho, conteudo] = texto.split(",");
        const bytes = Uint8Array.from(atob(conteudo), (letra) => letra.charCodeAt(0));
        return new Blob([bytes], { type: cabecalho.slice(5, cabecalho.indexOf(";")) });
    }

    async function enderecoDaGuardada(id) {
        if (!enderecos.has(id)) {
            const blob = await Armazenamento.lerImagem(id);
            if (!blob) return "";
            // Outra chamada pode ter terminado enquanto esta esperava
            if (!enderecos.has(id)) enderecos.set(id, URL.createObjectURL(blob));
        }
        return enderecos.get(id);
    }

    // De onde mostrar a capa: a cópia do aparelho ou, se não houver, o endereço
    async function enderecoDe(capa) {
        if (capa.imagem) {
            const guardada = await enderecoDaGuardada(capa.imagem).catch(() => "");
            if (guardada) return guardada;
        }
        return capa.url;
    }

    return Object.freeze({ carregar, reduzir, copiar, enderecoDe, paraTexto, deTexto });
})();
