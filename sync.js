// Configuração pública do aplicativo Web; a autorização é feita pelas regras do Firestore.
const firebaseConfig = {
    apiKey: "AIzaSyBQHH9WoG8LGc4FV1jxGJh8eJg3GyzhFYs",
    authDomain: "minha-agenda-69d62.firebaseapp.com",
    projectId: "minha-agenda-69d62",
    storageBucket: "minha-agenda-69d62.firebasestorage.app",
    messagingSenderId: "142620698879",
    appId: "1:142620698879:web:45991f2366657318a304ca"
};
let auth, banco, usuario = null, registro = null, brutoLocal = null;
let sincronizando = false, precisaSync = false, conflitoSync = null;
let geracao = 0, ultimoErro = "", bloqueado = false;
const limite = 750000;
const chaveConta = uid => "minha-agenda-v2:" + uid;
const chaveCopia = uid => chaveConta(uid) + ":recuperacao";
const tamanho = d => new TextEncoder().encode(JSON.stringify(d)).length;

// Mantém a comparação estável mesmo quando as propriedades vêm em outra ordem.
function normalizar(d) {
    return {
        agendamentos: d.agendamentos.map(a => ({
            id:a.id, data:a.data, cliente:a.cliente, servico:a.servico,
            inicio:a.inicio, duracao:a.duracao
        })).sort((a,b) => a.id.localeCompare(b.id)),
        clientes: [...new Set(d.clientes)].sort(),
        servicos: [...new Set(d.servicos)].sort()
    };
}
const mesmoItem = (a,b) => {
    if (!a || !b) return !a && !b;
    return ["id","data","cliente","servico","inicio","duracao"].every(k => a[k] === b[k]);
};
const iguais = (a,b) => JSON.stringify(normalizar(a)) === JSON.stringify(normalizar(b));
class Conflito extends Error { constructor(msg) { super(msg); this.name = "Conflito"; } }

function combinar(base, local, remoto) {
    const map = d => new Map(d.agendamentos.map(a => [a.id,a]));
    const b = map(base), l = map(local), r = map(remoto);
    const ids = new Set([...b.keys(),...l.keys(),...r.keys()]);
    const lista = [];
    for (const id of ids) {
        const original = b.get(id), atual = l.get(id), nuvem = r.get(id);
        let escolhido;
        if (mesmoItem(atual,nuvem)) escolhido = atual;
        else if (mesmoItem(atual,original)) escolhido = nuvem;
        else if (mesmoItem(nuvem,original)) escolhido = atual;
        else {
            const a = atual || nuvem || original;
            throw new Conflito("O atendimento de " + a.cliente + " (" + a.data + ") foi alterado de formas diferentes. Nenhuma versão foi descartada.");
        }
        if (escolhido) lista.push(escolhido);
    }
    const unir = (a,b) => [...new Set([...a,...b])];
    const d = normalizar({
        agendamentos: lista,
        clientes: unir(unir(local.clientes, remoto.clientes), lista.map(a => a.cliente)),
        servicos: unir(unir(local.servicos, remoto.servicos), lista.map(a => a.servico))
    });
    if (!validarBackup(d)) {
        const ordem = [...lista].sort((a,b) => a.data.localeCompare(b.data) || a.inicio-b.inicio);
        const i = ordem.findIndex((a,i) => i && a.data === ordem[i-1].data && a.inicio < ordem[i-1].inicio+ordem[i-1].duracao);
        if (i > 0) throw new Conflito("Horários sobrepostos em " + ordem[i].data + ": " + ordem[i-1].cliente + " e " + ordem[i].cliente + ". Revise antes de sincronizar.");
        throw new Conflito("Os dados combinados não são válidos.");
    }
    if (tamanho(d) > limite) throw new Conflito("A agenda atingiu o limite seguro de armazenamento desta versão. Faça backup e solicite uma atualização.");
    return d;
}

function estado(texto, tipo = "", detalhe = "") {
    $("estado-sync").textContent = texto;
    $("estado-sync").dataset.tipo = tipo;
    $("detalhe-sync").textContent = detalhe;
    $("detalhe-sync").hidden = !detalhe;
    $("resolver-sync").hidden = !conflitoSync;
}
function ocupadoLocal() { return registro && !iguais(registro.base, registro.dados); }

function validarRegistro(r) {
    return r && validarBackup(r.base) && validarBackup(r.dados) &&
        typeof r.conhecido === "boolean";
}
function lerLocal(uid) {
    const raw = localStorage.getItem(chaveConta(uid));
    const r = raw ? JSON.parse(raw) : { base:normalizar(dadosVazios()), dados:normalizar(dadosVazios()), conhecido:false };
    if (!validarRegistro(r)) throw Error("Dados locais inválidos");
    return {raw,r};
}
function gravarRegistro(r) {
    if (!usuario) throw Error("Sessão encerrada");
    const raw = JSON.stringify(r);
    localStorage.setItem(chaveConta(usuario.uid),raw);
    brutoLocal = raw;
    registro = r;
    dados = r.dados;
}
function atualizarLocalExterno() {
    const {raw,r} = lerLocal(usuario.uid);
    if (raw === brutoLocal) return false;
    brutoLocal = raw;
    registro = r;
    dados = r.dados;
    renderizar();
    return true;
}
function salvarLocal(novosDados) {
    if (!usuario || !registro || bloqueado || !registro.conhecido) {
        aviso("Aguarde a primeira sincronização ou recupere a conexão.");
        return false;
    }
    try {
        if (atualizarLocalExterno()) {
            aviso("A agenda mudou em outra janela. Abra o atendimento novamente e confira os dados.");
            return false;
        }
        const n = normalizar(novosDados);
        if (tamanho(n) > limite) { aviso("A agenda atingiu o limite seguro desta versão. Faça backup antes de continuar."); return false; }
        gravarRegistro({ ...registro, dados:n });
        conflitoSync = null;
        ultimoErro = "";
        estado("Salvo neste aparelho · aguardando nuvem");
        precisaSync = true;
        void sincronizar();
        return true;
    } catch(e) {
        aviso("Não foi possível salvar neste aparelho. O agendamento não foi confirmado. Confira o armazenamento disponível.");
        return false;
    }
}
function guardarCopia(conteudo) {
    try {
        if (!usuario) return false;
        localStorage.setItem(chaveCopia(usuario.uid), JSON.stringify(conteudo));
        $("copia-seguranca").hidden = false;
        return true;
    } catch(e) {
        aviso("Não consegui guardar a cópia de recuperação. Exporte um backup manual antes de prosseguir.");
        return false;
    }
}
function remotoDe(snapshot) {
    if (!snapshot.exists) return normalizar(dadosVazios());
    const d = JSON.parse(snapshot.data().conteudo);
    if (!validarBackup(d) || tamanho(d) > limite) throw new Conflito("A versão na nuvem não pôde ser validada. Seus dados locais foram preservados.");
    return normalizar(d);
}
function mostrarAgenda() {
    $("tela-login").hidden = true;
    $("app-agenda").hidden = false;
    $("legado").hidden = !localStorage.getItem(CHAVE);
    $("copia-seguranca").hidden = !localStorage.getItem(chaveCopia(usuario.uid));
    renderizar();
}
async function sincronizar() {
    if (!usuario || !registro || bloqueado) return;
    if (sincronizando) { precisaSync = true; return; }
    if (!navigator.onLine) {
        estado("Offline · " + (ocupadoLocal() ? "alterações pendentes" : "cópia local"),
            "", "Os dados deste aparelho estão disponíveis. A nuvem será atualizada ao reconectar.");
        return;
    }
    const uid = usuario.uid;
    const token = geracao;
    const ref = banco.collection("agendas").doc(uid);
    sincronizando = true;
    precisaSync = false;
    conflitoSync = null;
    estado("Sincronizando...");
    try {
        atualizarLocalExterno();
        const inicio = registro;
        const enviado = inicio.dados;
        const recebido = await banco.runTransaction(async tx => {
            const snap = await tx.get(ref);
            const remoto = remotoDe(snap);
            if (!snap.exists && inicio.conhecido && inicio.base.agendamentos.length) {
                throw new Conflito("O documento da nuvem desapareceu. Os dados locais foram preservados. Não será recriado automaticamente.");
            }
            const unido = combinar(inicio.base, enviado, remoto);
            if (!snap.exists || !iguais(unido,remoto)) {
                tx.set(ref,{ conteudo:JSON.stringify(unido), versao:2,
                    atualizadoEm:firebase.firestore.FieldValue.serverTimestamp() });
            }
            return unido;
        });
        if (geracao !== token || usuario?.uid !== uid) return;
        atualizarLocalExterno();
        // Uma edição feita enquanto a transação estava em andamento fica pendente,
        // e não é substituída pelo resultado anterior.
        let atual;
        try { atual = combinar(enviado,registro.dados,recebido); }
        catch(e) { throw new Conflito("Houve uma alteração simultânea durante a sincronização. Seus dados locais foram preservados; revise antes de continuar."); }
        gravarRegistro({base:recebido,dados:atual,conhecido:true});
        ultimoErro = "";
        mostrarAgenda();
        if (ocupadoLocal()) { precisaSync = true; estado("Salvo neste aparelho · aguardando nuvem"); }
        else estado("Sincronizado com a nuvem", "ok");
    } catch(e) {
        if (geracao !== token || usuario?.uid !== uid) return;
        ultimoErro = e.code || e.name || "erro";
        if (e instanceof Conflito) {
            conflitoSync = e.message;
            estado("Sincronização pausada · conflito", "erro", e.message);
        } else {
            estado("Nuvem indisponível · cópia local preservada", "erro",
                "Não foi possível confirmar a sincronização. Tente novamente com internet. " +
                (e.code === "permission-denied" ? "Confira as regras do Firebase." : ""));
        }
        if (!registro.conhecido) {
            $("estado-login").textContent = "Não foi possível carregar a agenda na nuvem. Verifique a internet e as regras do banco, depois recarregue.";
        }
    } finally {
        if (geracao === token) {
            sincronizando = false;
            if (precisaSync && !ultimoErro && !conflitoSync) setTimeout(sincronizar,0);
        }
    }
}
$("sincronizar").onclick = () => void sincronizar();
$("resolver-sync").onclick = async () => {
    if (!usuario || !conflitoSync || sincronizando) return;
    const uid = usuario.uid;
    if (!await mensagem(
        conflitoSync + "\n\nVocê pode voltar e ajustar o horário local, ou carregar a versão da nuvem. Antes de carregar, uma cópia dos dados locais será guardada neste aparelho. Baixe-a também para não depender do celular.",
        "Revisar conflito", true, "Carregar versão da nuvem", true)) return;
    if (usuario?.uid !== uid || sincronizando) return;
    try {
        atualizarLocalExterno();
        const raw = brutoLocal;
        const local = dados;
        // Primeiro preserva a versão local. Nenhuma gravação na nuvem nesta ação.
        if (!guardarCopia(local)) return;
        baixarBackup(local,"agenda-recuperacao");
        const snap = await banco.collection("agendas").doc(uid).get({source:"server"});
        if (usuario?.uid !== uid || localStorage.getItem(chaveConta(uid)) !== raw) {
            aviso("A agenda mudou durante a recuperação. Tente novamente."); return;
        }
        const nuvem = remotoDe(snap);
        gravarRegistro({base:nuvem,dados:nuvem,conhecido:true});
        conflitoSync = null;
        ultimoErro = "";
        mostrarAgenda();
        estado("Sincronizado com a nuvem","ok");
        aviso("A versão da nuvem foi carregada. A cópia anterior permanece disponível em Meus dados. Reagende manualmente os atendimentos pendentes que precisar manter.");
    } catch(e) { aviso("Não foi possível recuperar a nuvem. Nenhum dado local foi substituído."); }
};
$("copia-seguranca").onclick = () => {
    try {
        const c = JSON.parse(localStorage.getItem(chaveCopia(usuario.uid)));
        if (!validarBackup(c)) throw Error();
        baixarBackup(c,"agenda-recuperacao");
    } catch(e) { aviso("Não foi possível abrir a cópia de recuperação."); }
};
$("legado").onclick = async () => {
    const uid = usuario?.uid;
    if (!uid) return;
    if (!await mensagem("Importe somente se os agendamentos antigos deste aparelho pertencem a esta conta. Os dados atuais serão preservados e horários sobrepostos serão recusados.", "Importar agenda anterior?", true, "Importar")) return;
    if (uid !== usuario?.uid) return;
    try {
        const anterior = JSON.parse(localStorage.getItem(CHAVE));
        if (!validarBackup(anterior)) throw Error("Dados antigos inválidos");
        const combinado = combinar(dadosVazios(), anterior, dados);
        if (salvarDados(combinado)) {
            // Mantém a versão antiga intacta para recuperação; não migra sem autorização.
            renderizar();
            aviso("Dados anteriores importados. Verifique se a nuvem confirma a sincronização.");
        }
    } catch(e) { aviso(e instanceof Conflito ? e.message : "Não foi possível importar a agenda anterior."); }
};

function erroLogin(e) {
    return ({
        "auth/invalid-credential":"E-mail ou senha incorretos.",
        "auth/user-not-found":"E-mail ou senha incorretos.",
        "auth/wrong-password":"E-mail ou senha incorretos.",
        "auth/too-many-requests":"Muitas tentativas. Aguarde um pouco.",
        "auth/network-request-failed":"Sem conexão com a internet.",
        "auth/operation-not-allowed":"O login por e-mail e senha ainda não está habilitado."
    })[e.code] || "Não foi possível entrar. Confira a conexão e a configuração do Firebase.";
}
$("form-login").onsubmit = async e => {
    e.preventDefault();
    $("entrar").disabled = true;
    $("estado-login").textContent = "Entrando...";
    try {
        await auth.signInWithEmailAndPassword($("email-login").value.trim(), $("senha-login").value);
        $("senha-login").value = "";
    } catch(e) { $("estado-login").textContent = erroLogin(e); }
    finally { $("entrar").disabled = false; }
};
$("recuperar-senha").onclick = async () => {
    const email = $("email-login").value.trim();
    if (!$("email-login").checkValidity() || !email) { aviso("Informe seu e-mail primeiro."); return; }
    try {
        await auth.sendPasswordResetEmail(email);
        aviso("Se existir uma conta com esse e-mail, procure as instruções de recuperação na caixa de entrada ou no spam.");
    } catch(e) { aviso(erroLogin(e)); }
};
$("sair-conta").onclick = async () => {
    if (!usuario) return;
    if (sincronizando || ocupadoLocal() || conflitoSync) {
        aviso("Existem alterações que ainda não foram confirmadas na nuvem. Sincronize e faça backup antes de sair.");
        return;
    }
    if (!await mensagem("Deseja sair da sua conta? A agenda ficará protegida até o próximo login.","Sair da conta?",true,"Sair")) return;
    if (sincronizando || ocupadoLocal() || conflitoSync) {
        aviso("A situação da sincronização mudou. Confira antes de sair."); return;
    }
    try { await auth.signOut(); } catch(e) { aviso("Não foi possível sair."); }
};
window.addEventListener("online", () => void sincronizar());
window.addEventListener("offline", () => { if (usuario && registro) estado("Offline · " + (ocupadoLocal()?"alterações pendentes":"cópia local")); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && !conflitoSync) void sincronizar(); });
window.addEventListener("storage", e => {
    if (usuario && e.key === chaveConta(usuario.uid)) {
        try { atualizarLocalExterno(); if (!conflitoSync) void sincronizar(); }
        catch(e) { estado("Não foi possível ler os dados locais","erro"); }
    }
});
setInterval(() => { if (!document.hidden && !conflitoSync) void sincronizar(); }, 45000);

async function iniciarFirebase() {
    try {
        if (!window.firebase) throw Error("SDK indisponível");
        firebase.initializeApp(firebaseConfig);
        auth = firebase.auth();
        banco = firebase.firestore();
        // A fila offline é nossa cópia local durável. As transações Firestore só
        // acontecem online, evitando gravações de último autor que apaguem dados.
        await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        $("entrar").disabled = false;
        $("recuperar-senha").disabled = false;
        auth.onAuthStateChanged(u => {
            geracao++;
            usuario = u;
            registro = null; brutoLocal = null; sincronizando = false;
            precisaSync = false; conflitoSync = null; ultimoErro = ""; bloqueado = false;
            dados = dadosVazios(); editando = null;
            $("janela-agendamento").close();
            if ($("janela-aviso").open) $("janela-aviso").close("nao");
            $("app-agenda").hidden = true;
            $("tela-login").hidden = false;
            $("estado-login").textContent = u ? "Carregando seus agendamentos..." : "Entre com a conta fornecida pela administradora.";
            $("senha-login").value = "";
            $("entrar").disabled = !!u;
            $("recuperar-senha").disabled = !!u;
            $("conta-email").textContent = u?.email || "";
            renderizar();
            if (!u) return;
            try {
                const {raw,r} = lerLocal(u.uid);
                brutoLocal = raw; registro = r; dados = r.dados;
                if (r.conhecido) mostrarAgenda();
                if (navigator.storage?.persist) navigator.storage.persist().catch(()=>{});
                void sincronizar();
            } catch(e) {
                bloqueado = true;
                $("estado-login").textContent = "Os dados locais não puderam ser lidos. Não limpe o armazenamento: peça suporte antes de continuar.";
            }
        });
    } catch(e) {
        $("estado-login").textContent = "Não foi possível iniciar o Firebase. Conecte-se à internet e reabra a agenda.";
    }
}
void iniciarFirebase();
