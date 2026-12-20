import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, deleteField } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyBKLINIzK2rkRKx6fE0kjZKSH8L2-JuNrc',
  authDomain: 'northstar-1427c.firebaseapp.com',
  projectId: 'northstar-1427c',
  storageBucket: 'northstar-1427c.firebasestorage.app',
  messagingSenderId: '1018213806062',
  appId: '1:1018213806062:web:72ea7cbb86ae9abb4928ff'
});
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

// Este código é público. Metas, nomes e checks ficam somente no banco.
const NIVEIS = ['Partida','Primeiros passos','Rumo traçado','Chave na mão','Casa nova','Ritmo próprio','Meio do caminho','Céu aberto','Reta final','Quase lá','Norte à vista','Constelação','North Star'];

let user = null, config = null, semanas = {}, marcos = {}, aba = 'g', off = 0;
let erro = '', pendente = false, semConfig = false, confirmar = '', parar = [];
try { aba = localStorage.getItem('ns-aba') || 'g'; } catch (e) {}

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const data = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const wk = d => iso(monday(d));
const ref = () => { const d = monday(new Date()); d.setDate(d.getDate() + 7 * off); return d; };
const mref = () => off === 0 ? new Date() : ref();
const fmt = d => d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
const nomes = () => ({ g: config.nomes?.g || 'Pessoa 1', a: config.nomes?.a || 'Pessoa 2', c: 'Nós' });
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- cálculo ----------
const todos = () => Object.entries(semanas).flatMap(([s, v]) => Object.entries(v.c || {}).map(([id, c]) => ({ id, s, ...c })));
let cache = null;
const checks = () => cache || (cache = todos());
const periodo = (m, d) => m.tipo === 's' ? wk(d) : iso(d).slice(0, 7);
const doPeriodo = (m, d) => checks().filter(c => c.m === m.id && periodo(m, data(c.d)) === periodo(m, d)).sort((a, b) => a.id.localeCompare(b.id));
const ativa = (m, d) => (!m.inicio || periodo(m, d) >= periodo(m, data(m.inicio))) && (!m.fim || periodo(m, d) <= periodo(m, data(m.fim)));
const leve = (q, d) => !!semanas[wk(d)]?.leve?.[q];
function alvo(m, d) {
  let v = m.alvo;
  for (const h of m.hist || []) if (h.de <= wk(d)) v = h.v;
  return m.tipo === 's' && leve(m.q, d) ? Math.ceil(v / 2) : v;
}
function feito(m, d) {
  let n = doPeriodo(m, d).length;
  const outra = m.soma && config.metas.find(x => x.id === m.soma);
  if (outra) n += doPeriodo(outra, d).length;
  return Math.min(n, alvo(m, d));
}
const grupo = (d, q) => config.metas.filter(m => m.tipo === 's' && m.q === q && ativa(m, d));
function xpGrupo(d, q) {
  const l = grupo(d, q);
  return l.length ? 100 * l.reduce((s, m) => s + feito(m, d) / alvo(m, d), 0) / l.length : 0;
}
function pctSemana(d) {
  const q = ['g', 'a', 'c'].filter(k => grupo(d, k).length);
  return q.length ? q.reduce((s, k) => s + xpGrupo(d, k), 0) / q.length / 100 : 0;
}
const comChecks = () => [...new Set(checks().map(c => wk(data(c.d))))].sort().reverse();
function xpTotal() {
  let x = comChecks().reduce((s, w) => s + ['g', 'a', 'c'].reduce((t, q) => t + xpGrupo(data(w), q), 0), 0);
  for (const m of config.metas) if (m.tipo === 'm') x += 20 * new Set(checks().filter(c => c.m === m.id).map(c => c.d.slice(0, 7))).size;
  for (const k of config.marcos) if (marcos[k.id]) x += k.xp;
  return Math.round(x);
}

// ---------- gravação (sem esperar: funciona offline) ----------
const falhou = e => { erro = e.code === 'permission-denied' ? 'Sem permissão para gravar. Confira as regras no Firebase.' : 'Não foi possível salvar: ' + e.code; render(); };
const semanaRef = s => doc(db, 'semanas', s);
function marcar(id) {
  const d = off === 0 ? new Date() : ref();
  setDoc(semanaRef(wk(d)), { c: { [novoId()]: { m: id, d: iso(d), por: user.uid } } }, { merge: true }).catch(falhou);
}
function desfazer(id) {
  const m = config.metas.find(x => x.id === id), u = doPeriodo(m, m.tipo === 'm' ? mref() : ref()).pop();
  if (u) updateDoc(semanaRef(u.s), { ['c.' + u.id]: deleteField() }).catch(falhou);
}
const salvarConfig = () => setDoc(doc(db, 'app', 'config'), config).catch(falhou);

// ---------- telas ----------
function ceu(p) {
  const pts = [[14,62],[54,40],[92,52],[132,24],[172,44],[214,18],[252,38],[292,20],[332,36],[368,12]];
  const n = Math.round(p * pts.length);
  return `<svg class="sky" viewBox="0 0 384 76" role="img" aria-label="${n} de 10 estrelas acesas"><polyline points="${pts.join(' ')}" fill="none" stroke="var(--line)"/>${n > 1 ? `<polyline points="${pts.slice(0, n).join(' ')}" fill="none" stroke="var(--gfill)" stroke-width="2"/>` : ''}${pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i < n ? 5 : 3}" fill="${i < n ? 'var(--gfill)' : 'var(--mute)'}"/>`).join('')}</svg>`;
}
function item(m, d) {
  const a = alvo(m, d), n = feito(m, d), ok = n >= a, tem = doPeriodo(m, d).length;
  return `<li class="${ok ? 'done' : ''}"><div class="row"><div class="name"><strong>${esc(m.nome)}</strong><div class="dots" aria-label="${n} de ${a}">${Array.from({ length: a }, (_, i) => `<b class="${i < n ? 'on' : ''}"></b>`).join('')}</div>${tem ? `<button class="undo" data-undo="${esc(m.id)}">Desfazer</button>` : ''}</div><button class="tap" data-add="${esc(m.id)}" aria-label="Marcar ${esc(m.nome)}" ${ok || off > 0 ? 'disabled' : ''} ${ok ? 'data-ok' : ''}>${ok ? '✓' : '+'}</button></div></li>`;
}
function lista(tipo, d) {
  const l = config.metas.filter(m => m.tipo === tipo && m.q === aba && ativa(m, d));
  l.sort((x, y) => (feito(x, d) >= alvo(x, d)) - (feito(y, d) >= alvo(y, d)));
  return l.length ? `<ul>${l.map(m => item(m, d)).join('')}</ul>` : '<p class="mute">Nenhuma meta aqui. Crie em Ajustes.</p>';
}
function telaPessoa() {
  const d = ref(), fim = new Date(d); fim.setDate(fim.getDate() + 6);
  return `${ceu(pctSemana(d))}<div class="row nav"><button data-w="-1" aria-label="Semana anterior">‹</button><span>${off === 0 ? 'Esta semana' : 'Semana'}: ${fmt(d)} a ${fmt(fim)}</span><button data-w="1" aria-label="Próxima semana">›</button></div>
  <div class="row"><h2>${esc(nomes()[aba])} na semana</h2><button class="chip small" data-leve="${aba}" aria-pressed="${leve(aba, d)}">${leve(aba, d) ? 'Semana leve ✓' : 'Semana leve'}</button></div>
  ${leve(aba, d) ? '<p class="mute">Alvos pela metade. O XP cheio continua valendo.</p>' : ''}${lista('s', d)}
  <h2>No mês de ${mref().toLocaleDateString('pt-BR', { month: 'long' })}</h2>${lista('m', mref())}`;
}
function telaJornada() {
  const s = comChecks();
  return `<h2>Marcos e conquistas</h2><ul>${config.marcos.map(k => `<li class="${marcos[k.id] ? 'done' : ''}"><div class="row"><div class="name"><strong>${esc(k.nome)}</strong><div class="mute">${marcos[k.id] ? 'Conquistado em ' + fmt(data(marcos[k.id])) : k.xp + ' XP'}</div></div><button class="chip" data-marco="${esc(k.id)}">${marcos[k.id] ? 'Desfazer' : 'Concluir'}</button></div></li>`).join('')}</ul>
  <h2>Nossas semanas</h2>${s.length ? `<ul>${s.map(w => { const p = Math.round(100 * pctSemana(data(w))); return `<li><div class="row"><span>Semana de ${fmt(data(w))}</span><span>${p}%</span></div><div class="bar"><i style="width:${p}%"></i></div></li>`; }).join('')}</ul>` : '<p class="mute">Marque o primeiro hábito e a semana aparece aqui.</p>'}`;
}
function telaAjustes() {
  const n = nomes(), hoje = new Date();
  const metas = q => config.metas.filter(m => m.q === q && (!m.fim || m.fim >= iso(hoje))).map(m => {
    const v = m.tipo === 's' ? (m.hist?.length ? m.hist.at(-1).v : m.alvo) : 1;
    return `<li><div class="row"><div class="name"><strong>${esc(m.nome)}</strong><div class="mute">${m.tipo === 's' ? v + ' por semana' : 'mensal'}</div></div>${m.tipo === 's' ? `<button class="chip" data-alvo="${esc(m.id)}" data-delta="-1" aria-label="Diminuir">−</button><button class="chip" data-alvo="${esc(m.id)}" data-delta="1" aria-label="Aumentar">+</button>` : ''}</div>
    <button class="undo" data-nome="${esc(m.id)}">Renomear</button> · <button class="undo" data-fim="${esc(m.id)}">${confirmar === 'fim' + m.id ? 'Toque de novo para encerrar' : 'Encerrar'}</button></li>`;
  }).join('');
  return `<h2>Nova meta</h2><form id="nova" class="box"><input id="nv-nome" placeholder="Nome da meta" required maxlength="60">
    <select id="nv-q"><option value="g">${esc(n.g)}</option><option value="a">${esc(n.a)}</option><option value="c">Nós</option></select>
    <select id="nv-tipo"><option value="s">Semanal</option><option value="m">Mensal</option><option value="marco">Marco (uma vez)</option></select>
    <input id="nv-alvo" type="number" min="1" max="7" value="1" aria-label="Vezes por semana (ou XP, se for marco)"><p class="mute">Número: vezes por semana. Em marcos, ele é ignorado e vale 200 XP.</p><button class="chip">Criar</button></form>
  ${['g', 'a', 'c'].map(q => `<h2>${esc(n[q])}</h2><ul>${metas(q)}</ul>`).join('')}
  <h2>Metas</h2><p><label class="chip">Importar metas (metas.json)<input type="file" id="arquivo" accept=".json,application/json" hidden></label></p><p class="mute">Substitui a lista de metas. Os checks já marcados continuam.</p><h2>Seus dados</h2><p><button class="chip" data-exportar>Baixar cópia de segurança</button></p>
  <p><button class="undo" data-limpar>${confirmar === 'limpar' ? 'Toque de novo para apagar' : 'Apagar checks de teste (antes de 28/12/2026)'}</button></p>
  <p><button class="undo" data-sair>Sair da conta</button></p>`;
}

function render() {
  cache = null;
  const tabs = $('tabs'), el = $('app');
  // não redesenhar enquanto alguém digita
  if (document.activeElement && el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
  if (!user || !config) {
    tabs.hidden = true;
    if (!user) {
      if (!$('entrar')) el.innerHTML = `<h1>North Star 2027</h1><form id="entrar" class="box"><input id="email" type="email" placeholder="E-mail" autocomplete="username" required><input id="senha" type="password" placeholder="Senha" autocomplete="current-password" required><button class="chip">Entrar</button><p id="msg" class="mute" role="alert"></p></form>`;
      return;
    }
    el.innerHTML = `<h1>North Star 2027</h1>${erro ? `<p>${esc(erro)}</p><p class="mute">Seu UID, para colar nas regras:</p><p class="uid">${esc(user.uid)}</p><p><button class="undo" data-sair>Sair</button></p>` : semConfig ? '<p>Primeiro acesso: importe o arquivo <strong>metas.json</strong>.</p><p><input type="file" id="arquivo" accept=".json,application/json"></p>' : '<p class="mute">Carregando…</p>'}`;
    return;
  }
  tabs.hidden = false;
  const tot = xpTotal(), niv = Math.floor(tot / 1000);
  el.innerHTML = `<div class="row"><h1>North Star 2027</h1><span class="mute">Nível ${niv + 1}: ${NIVEIS[Math.min(niv, NIVEIS.length - 1)]}</span></div>
    <div class="bar" style="margin-top:8px"><i style="width:${(tot % 1000) / 10}%"></i></div><p class="mute">${tot} XP do casal, faltam ${1000 - tot % 1000} para o próximo nível</p>
    ${erro ? `<p role="alert">${esc(erro)}</p>` : ''}${aba === 'j' ? telaJornada() : aba === 'x' ? telaAjustes() : telaPessoa()}
    <p class="mute" style="margin-top:18px">${!navigator.onLine ? 'Sem internet: salvo no aparelho, envia depois.' : pendente ? 'Enviando…' : 'Sincronizado.'}</p>`;
  const n = nomes();
  tabs.innerHTML = [['g', n.g], ['a', n.a], ['c', 'Nós'], ['j', 'Jornada'], ['x', 'Ajustes']].map(([k, t]) => `<button data-aba="${k}" ${aba === k ? 'aria-current="page"' : ''}>${esc(t)}</button>`).join('');
}

function ouvir() {
  const nega = e => { erro = e.code === 'permission-denied' ? 'Esta conta ainda não tem permissão. Confira as regras no Firebase.' : 'Erro ao carregar: ' + e.code; config = null; render(); };
  parar = [
    onSnapshot(doc(db, 'app', 'config'), { includeMetadataChanges: true }, s => {
      if (s.exists()) { config = structuredClone(s.data()); semConfig = false; }
      else if (!s.metadata.fromCache) { config = null; semConfig = true; }
      render();
    }, nega),
    onSnapshot(doc(db, 'app', 'feitos'), s => { marcos = s.data() || {}; render(); }, nega),
    onSnapshot(collection(db, 'semanas'), { includeMetadataChanges: true }, s => {
      semanas = {}; s.forEach(d => { semanas[d.id] = d.data(); }); pendente = s.metadata.hasPendingWrites; render();
    }, nega)
  ];
}
onAuthStateChanged(auth, u => {
  parar.forEach(f => f()); parar = [];
  user = u; config = null; semanas = {}; marcos = {}; erro = ''; semConfig = false;
  $('app').innerHTML = '';
  if (u) ouvir();
  render();
});

document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'entrar') {
    $('msg').textContent = 'Entrando…';
    signInWithEmailAndPassword(auth, $('email').value.trim(), $('senha').value).catch(x => {
      $('msg').textContent = x.code === 'auth/network-request-failed' ? 'Sem conexão. Tente de novo.' : x.code === 'auth/too-many-requests' ? 'Muitas tentativas. Espere alguns minutos.' : 'E-mail ou senha incorretos.';
    });
  }
  if (e.target.id === 'nova') {
    const nome = $('nv-nome').value.trim(), q = $('nv-q').value, tipo = $('nv-tipo').value;
    if (!nome) return;
    if (tipo === 'marco') config.marcos.push({ id: novoId(), nome, xp: 200 });
    else config.metas.push({ id: novoId(), q, tipo, nome, inicio: wk(new Date()), alvo: tipo === 's' ? Math.min(7, Math.max(1, +$('nv-alvo').value || 1)) : 1 });
    document.activeElement.blur(); salvarConfig(); e.target.reset(); render();
  }
});
document.addEventListener('change', async e => {
  if (e.target.id !== 'arquivo') return;
  try {
    const c = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(c.metas) || !Array.isArray(c.marcos)) throw 0;
    config = c; e.target.blur(); salvarConfig(); render();
  } catch (x) { alert('Esse arquivo não é o metas.json.'); }
});
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.form) return;
  document.activeElement?.blur(); // no iPhone o toque no botão não tira o foco do campo
  const x = b.dataset, antes = confirmar; confirmar = '';
  if (x.aba) { aba = x.aba; try { localStorage.setItem('ns-aba', aba); } catch (_) {} document.activeElement.blur(); scrollTo(0, 0); }
  if (x.w) off += +x.w;
  if (x.add) marcar(x.add);
  if (x.undo) desfazer(x.undo);
  if (x.leve) { const d = ref(); setDoc(semanaRef(wk(d)), { leve: { [x.leve]: !leve(x.leve, d) } }, { merge: true }).catch(falhou); }
  if (x.marco) setDoc(doc(db, 'app', 'feitos'), { [x.marco]: marcos[x.marco] ? deleteField() : iso(new Date()) }, { merge: true }).catch(falhou);
  const meta = config && config.metas.find(m => m.id === (x.alvo || x.nome || x.fim));
  if (x.alvo) {
    const de = wk(new Date()), atual = meta.hist?.length ? meta.hist.at(-1).v : meta.alvo, v = Math.min(7, Math.max(1, atual + +x.delta));
    if (v !== atual) { meta.hist = [...(meta.hist || []).filter(h => h.de !== de), { de, v }]; salvarConfig(); }
  }
  if (x.nome) { const n = prompt('Novo nome', meta.nome); if (n && n.trim()) { meta.nome = n.trim().slice(0, 60); salvarConfig(); } }
  if (x.fim) {
    if (antes === 'fim' + meta.id) { const d = monday(new Date()); d.setDate(d.getDate() - 1); meta.fim = iso(d); salvarConfig(); }
    else confirmar = 'fim' + meta.id;
  }
  if ('limpar' in x) {
    if (antes === 'limpar') Object.keys(semanas).filter(s => s < '2026-12-28').forEach(s => deleteDoc(semanaRef(s)).catch(falhou));
    else confirmar = 'limpar';
  }
  if ('exportar' in x) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ config, marcos, semanas }, null, 1)], { type: 'application/json' }));
    a.download = 'northstar-copia-' + iso(new Date()) + '.json'; a.click();
  }
  if ('sair' in x) signOut(auth);
  render();
});
addEventListener('online', render);
addEventListener('offline', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
