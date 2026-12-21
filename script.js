
const $ = id => document.getElementById(id);

const meses = [
    "Janeiro", "Fevereiro", "Março", "Abril",
    "Maio", "Junho", "Julho", "Agosto",
    "Setembro", "Outubro", "Novembro", "Dezembro"
];

const servicosIniciais = [
    "Mão",
    "Pé",
    "Mão e pé",
    "Esmaltação em gel",
    "Alongamento",
    "Manutenção"
];

const CHAVE = "minha-agenda-v1";
let dataSelecionada = new Date();
let modo = "mes";
let editando = null;
let dados = dadosVazios();

function dadosVazios() {
    return { agendamentos: [], clientes: [], servicos: [...servicosIniciais] };
}

function mensagem(texto, titulo = "Minha Agenda", confirmar = false, rotulo = "OK", perigoso = false) {
    const janela = $("janela-aviso");
    if (janela.open) return Promise.resolve(false);
    $("titulo-aviso").textContent = titulo;
    $("texto-aviso").textContent = texto;
    $("confirmar-aviso").textContent = rotulo;
    $("confirmar-aviso").className = perigoso ? "botao-excluir" : "botao-principal";
    $("cancelar-aviso").hidden = !confirmar;
    return new Promise(resolve => {
        janela.returnValue = "";
        janela.addEventListener("close", () => resolve(janela.returnValue === "sim"), { once: true });
        janela.showModal();
    });
}
$("confirmar-aviso").onclick = () => $("janela-aviso").close("sim");
$("cancelar-aviso").onclick = () => $("janela-aviso").close("nao");
function aviso(texto, titulo) { return mensagem(texto, titulo); }

function validarBackup(objeto) {
    if (!objeto ||
        !Array.isArray(objeto.agendamentos) ||
        !Array.isArray(objeto.clientes) ||
        !Array.isArray(objeto.servicos)) {
        return false;
    }

    if (!objeto.clientes.every(nome =>
        typeof nome === "string"
    ) || !objeto.servicos.every(servico =>
        typeof servico === "string"
    )) {
        return false;
    }

    const ids = new Set();

    for (const item of objeto.agendamentos) {
        if (!item ||
            typeof item.id !== "string" ||
            ids.has(item.id) ||
            typeof item.data !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(item.data) ||
            chaveData(converterData(item.data)) !== item.data ||
            typeof item.cliente !== "string" ||
            !item.cliente.trim() ||
            typeof item.servico !== "string" ||
            !item.servico.trim() ||
            !Number.isInteger(item.inicio) ||
            !Number.isInteger(item.duracao) ||
            item.inicio < 480 ||
            item.inicio % 30 !== 0 ||
            item.duracao < 30 ||
            item.duracao % 30 !== 0 ||
            item.inicio + item.duracao > 1200) {
            return false;
        }

        ids.add(item.id);
    }

    const ordenados = [...objeto.agendamentos].sort((a,b) =>
        a.data.localeCompare(b.data) || a.inicio - b.inicio);
    return !ordenados.some((item, i) => i > 0 &&
        item.data === ordenados[i-1].data &&
        item.inicio < ordenados[i-1].inicio + ordenados[i-1].duracao);
}

function salvarDados(novosDados, restaurando = false) {
    if (!validarBackup(novosDados)) {
        aviso("Os dados são inválidos ou apresentam horários sobrepostos.");
        return false;
    }
    return salvarLocal(novosDados, restaurando);
}

function chaveData(data) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");

    return `${ano}-${mes}-${dia}`;
}

function converterData(texto) {
    const [ano, mes, dia] = texto.split("-").map(Number);

    return new Date(ano, mes - 1, dia);
}

function formatarData(data) {
    return data.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}

function formatarHorario(minutos) {
    const hora = String(Math.floor(minutos / 60)).padStart(2, "0");
    const minuto = String(minutos % 60).padStart(2, "0");

    return `${hora}:${minuto}`;
}

function inicioSemana(data) {
    const inicio = new Date(data);

    inicio.setDate(inicio.getDate() - inicio.getDay());

    return inicio;
}

function compromissosDoDia(data) {
    return dados.agendamentos
        .filter(item => item.data === chaveData(data))
        .sort((a, b) => a.inicio - b.inicio);
}

function criarElemento(tag, classe, texto) {
    const elemento = document.createElement(tag);

    if (classe) {
        elemento.className = classe;
    }

    if (texto !== undefined) {
        elemento.textContent = texto;
    }

    return elemento;
}

function selecionarData(data, novoModo = modo) {
    dataSelecionada = new Date(data);
    modo = novoModo;

    renderizar();
}

function renderizar() {
    document.querySelectorAll("[data-modo]").forEach(botao => {
        const ativo = botao.dataset.modo === modo;

        botao.classList.toggle("ativo", ativo);
        botao.setAttribute("aria-pressed", ativo);
    });

    $("painel-mensal").hidden = modo !== "mes";
    $("painel-semanal").hidden = modo !== "semana";
    $("painel-diario").hidden = modo === "semana";

    if (modo === "mes") {
        $("mes-ano").textContent =
            meses[dataSelecionada.getMonth()] + " de " +
            dataSelecionada.getFullYear();

        gerarCalendario();

    } else if (modo === "semana") {
        const inicio = inicioSemana(dataSelecionada);
        const fim = new Date(inicio);

        fim.setDate(fim.getDate() + 6);

        $("mes-ano").textContent =
            inicio.toLocaleDateString("pt-BR") + " – " +
            fim.toLocaleDateString("pt-BR");

        gerarSemana();

    } else {
        $("mes-ano").textContent =
            dataSelecionada.toLocaleDateString("pt-BR");
    }

    if (modo !== "semana") {
        gerarHorarios();
    }
}

function gerarCalendario() {
    const calendario = $("calendario");

    calendario.replaceChildren();

    const ano = dataSelecionada.getFullYear();
    const mes = dataSelecionada.getMonth();

    const primeiroDia = new Date(ano, mes, 1).getDay();
    const totalDias = new Date(ano, mes + 1, 0).getDate();

    for (let i = 0; i < primeiroDia; i++) {
        calendario.appendChild(document.createElement("div"));
    }

    for (let dia = 1; dia <= totalDias; dia++) {
        const data = new Date(ano, mes, dia);

        const botao = criarElemento("button", "dia", dia);

        if (chaveData(data) === chaveData(new Date())) {
            botao.classList.add("hoje");
        }

        if (chaveData(data) === chaveData(dataSelecionada)) {
            botao.classList.add("selecionado");
            botao.setAttribute("aria-pressed", "true");
        }

        const quantidade = compromissosDoDia(data).length;

        if (quantidade > 0) {
            const indicador = criarElemento(
                "span", "indicador", quantidade
            );

            botao.appendChild(indicador);
        }

        botao.setAttribute(
            "aria-label",
            formatarData(data) + ", " + quantidade + " agendamentos"
        );

        botao.addEventListener("click", () => {
            selecionarData(data);
        });

        calendario.appendChild(botao);
    }
}

function gerarSemana() {
    const painel = $("painel-semanal");

    painel.replaceChildren();

    const inicio = inicioSemana(dataSelecionada);

    for (let i = 0; i < 7; i++) {
        const data = new Date(inicio);

        data.setDate(inicio.getDate() + i);

        const card = criarElemento("div", "dia-semana-card");

        card.appendChild(
            criarElemento("h3", "", formatarData(data))
        );

        const compromissos = compromissosDoDia(data);

        if (compromissos.length === 0) {
            card.appendChild(
                criarElemento("p", "disponivel", "Sem agendamentos")
            );
        }

        compromissos.forEach(item => {
            const resumo = criarElemento(
                "div",
                "resumo-compromisso",
                formatarHorario(item.inicio) + " – " +
                formatarHorario(item.inicio + item.duracao) +
                " | " + item.cliente + " — " + item.servico
            );

            card.appendChild(resumo);
        });

        const botao = criarElemento(
            "button", "botao-secundario", "Abrir dia"
        );

        botao.addEventListener("click", () => {
            selecionarData(data, "dia");
        });

        card.appendChild(botao);
        painel.appendChild(card);
    }
}

function gerarHorarios() {
    const lista = $("lista-horarios");

    lista.replaceChildren();

    $("data-selecionada").textContent =
        formatarData(dataSelecionada);

    const compromissos = compromissosDoDia(dataSelecionada);

    for (let minutos = 480; minutos < 1200; minutos += 30) {

        const item = compromissos.find(compromisso =>
            minutos >= compromisso.inicio &&
            minutos < compromisso.inicio + compromisso.duracao
        );

        const botao = criarElemento("button", "horario");
        const hora = criarElemento(
            "span", "hora", formatarHorario(minutos)
        );

        const detalhe = criarElemento(
            "span", "detalhe-horario"
        );

        if (item) {
            botao.classList.add("ocupado");

            detalhe.appendChild(
                criarElemento("strong", "", item.cliente)
            );

            detalhe.appendChild(
                criarElemento(
                    "small", "",
                    item.servico + " · " +
                    formatarHorario(item.inicio) + " às " +
                    formatarHorario(item.inicio + item.duracao)
                )
            );

        } else {
            detalhe.appendChild(
                criarElemento("span", "disponivel", "Disponível")
            );
        }

        botao.append(hora, detalhe);

        botao.addEventListener("click", () => {
            abrirAgendamento(minutos, item);
        });

        lista.appendChild(botao);
    }
}

function navegar(direcao) {
    const data = new Date(dataSelecionada);

    if (modo === "mes") {
        data.setDate(1);
        data.setMonth(data.getMonth() + direcao);

    } else if (modo === "semana") {
        data.setDate(data.getDate() + direcao * 7);

    } else {
        data.setDate(data.getDate() + direcao);
    }

    selecionarData(data);
}

function atualizarSugestoes() {
    $("lista-clientes").replaceChildren();
    $("lista-servicos").replaceChildren();

    dados.clientes.forEach(nome => {
        const opcao = document.createElement("option");
        opcao.value = nome;

        $("lista-clientes").appendChild(opcao);
    });

    dados.servicos.forEach(servico => {
        const opcao = document.createElement("option");
        opcao.value = servico;

        $("lista-servicos").appendChild(opcao);
    });
}

function abrirAgendamento(minutos = 480, item = null) {
    editando = item;

    $("form-agendamento").reset();

    atualizarSugestoes();

    $("titulo-formulario").textContent =
        item ? "Editar agendamento" : "Novo agendamento";

    $("data").value =
        item ? item.data : chaveData(dataSelecionada);

    $("cliente").value = item ? item.cliente : "";
    $("servico").value = item ? item.servico : "";

    $("horario").value = item ? item.inicio : minutos;

    $("duracao").value = item
        ? item.duracao
        : Math.min(60, 1200 - minutos);

    $("excluir-agendamento").hidden = !item;
    $("whatsapp").hidden = !item;

    $("janela-agendamento").showModal();
}

$("form-agendamento").addEventListener("submit", evento => {
    evento.preventDefault();

    const data = $("data").value;
    const cliente = $("cliente").value.trim();
    const servico = $("servico").value.trim();
    const inicio = Number($("horario").value);
    const duracao = Number($("duracao").value);

    if (!data || !cliente || !servico) {
        aviso("Preencha todas as informações.");
        return;
    }

    if (inicio + duracao > 1200) {
        aviso("O atendimento precisa terminar até as 20h.");
        return;
    }

    if (editando && !mesmoItem(editando, dados.agendamentos.find(a => a.id === editando.id))) {
        aviso("Este agendamento mudou em outro aparelho. Feche a janela e abra novamente.");
        return;
    }
    const conflito = dados.agendamentos.some(item =>
        item.id !== editando?.id &&
        item.data === data &&
        inicio < item.inicio + item.duracao &&
        inicio + duracao > item.inicio
    );

    if (conflito) {
        aviso("Já existe um atendimento nesse horário!");
        return;
    }

    const id = editando?.id ||
        Date.now().toString(36) +
        Math.random().toString(36).slice(2);

    const novoCompromisso = {
        id,
        data,
        cliente,
        servico,
        inicio,
        duracao
    };

    const novosDados = {
        agendamentos: [
            ...dados.agendamentos.filter(item => item.id !== id),
            novoCompromisso
        ],

        clientes: [...new Set([...dados.clientes, cliente])],

        servicos: [...new Set([...dados.servicos, servico])]
    };

    if (salvarDados(novosDados)) {
        $("janela-agendamento").close();

        selecionarData(converterData(data));

        editando = null;
    }
});

$("excluir-agendamento").addEventListener("click", async () => {
    if (!editando) return;

    const alvo = editando;
    if (!await mensagem("Excluir o agendamento de " + alvo.cliente + "?",
        "Excluir agendamento?", true, "Excluir", true)) return;
    if (!editando || !mesmoItem(alvo, dados.agendamentos.find(a => a.id === alvo.id))) {
        aviso("O agendamento mudou. Abra-o novamente antes de excluir.");
        return;
    }

    const novosDados = {
        ...dados,
        agendamentos: dados.agendamentos.filter(
            item => item.id !== editando.id
        )
    };

    if (salvarDados(novosDados)) {
        $("janela-agendamento").close();

        editando = null;

        renderizar();
    }
});

$("whatsapp").addEventListener("click", () => {
    if (!editando) return;

    const data = converterData(editando.data)
        .toLocaleDateString("pt-BR");

    const mensagem =
        `Olá, ${editando.cliente}! Tudo bem?\n\n` +
        `Passando para confirmar seu agendamento:\n\n` +
        `Data: ${data}\n` +
        `Horário: ${formatarHorario(editando.inicio)}\n` +
        `Serviço: ${editando.servico}\n\n` +
        `Pode confirmar sua presença, por favor?`;

    const url = "https://wa.me/?text=" +
        encodeURIComponent(mensagem);

    window.open(url, "_blank", "noopener,noreferrer");
});

function baixarBackup(conteudo = dados, prefixo = "agenda-backup") {
    const arquivo = new Blob(
        [JSON.stringify(conteudo, null, 2)],
        { type: "application/json" }
    );

    const url = URL.createObjectURL(arquivo);
    const link = document.createElement("a");

    link.href = url;
    link.download = prefixo + "-" +
        chaveData(new Date()) + ".json";

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("exportar").addEventListener("click", () => baixarBackup());

$("importar").addEventListener("click", () => {
    $("arquivo-backup").click();
});

$("arquivo-backup").addEventListener("change", async evento => {
    const arquivo = evento.target.files[0];

    if (!arquivo) return;

    try {
        const restaurado = JSON.parse(await arquivo.text());

        if (!validarBackup(restaurado)) {
            throw new Error("Arquivo inválido");
        }

        if (!await mensagem("O backup substituirá os dados atuais. Guarde uma cópia antes de prosseguir. Continuar?",
            "Restaurar backup?", true, "Restaurar", true)) return;
        if (!guardarCopia(dados)) return;
        baixarBackup(dados, "agenda-antes-da-restauracao");

        if (salvarDados(restaurado, true)) {
            renderizar();
            aviso("Backup restaurado neste aparelho. Confira a situação da sincronização.");
        }

    } catch (erro) {
        aviso("Não foi possível restaurar este arquivo.");

    } finally {
        evento.target.value = "";
    }
});

document.querySelectorAll("[data-modo]").forEach(botao => {
    botao.addEventListener("click", () => {
        modo = botao.dataset.modo;
        renderizar();
    });
});

$("mes-anterior").addEventListener("click", () => navegar(-1));

$("proximo-mes").addEventListener("click", () => navegar(1));

$("ir-hoje").addEventListener("click", () => {
    selecionarData(new Date());
});

$("novo-agendamento").addEventListener("click", () => {
    abrirAgendamento();
});

$("cancelar-agendamento").addEventListener("click", () => {
    $("janela-agendamento").close();
});

for (let minutos = 480; minutos < 1200; minutos += 30) {
    const opcao = document.createElement("option");

    opcao.value = minutos;
    opcao.textContent = formatarHorario(minutos);

    $("horario").appendChild(opcao);
}

for (let minutos = 30; minutos <= 720; minutos += 30) {
    const opcao = document.createElement("option");

    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;

    opcao.value = minutos;

    opcao.textContent =
        (horas ? horas + "h " : "") +
        (resto ? resto + " min" : "");

    $("duracao").appendChild(opcao);
}

renderizar();
