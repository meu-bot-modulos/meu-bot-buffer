const el = id => document.getElementById(id), novo = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };
const REDES = { instagram: { nome: 'Instagram', servico: 'instagram', max: 2200, campo: 'Legenda do Instagram' }, x: { nome: 'X', servico: 'twitter', max: 280, campo: 'Texto do X' }, youtube: { nome: 'YouTube', servico: 'youtube', max: 5000, campo: 'Descrição do YouTube' }, tiktok: { nome: 'TikTok', servico: 'tiktok', max: 2200, campo: 'Legenda do TikTok' }, linkedin: { nome: 'LinkedIn', servico: 'linkedin', max: 3000, campo: 'Texto do LinkedIn' }, substack: { nome: 'Substack', servico: 'substack', max: 10000, campo: 'Nota do Substack' } };
const AVISOS = { ia: 'Feito com inteligência artificial', proprio: 'Divulga o meu próprio negócio' };
let contas = [], chaves = [], ultimas = {}, videos = [], editando = null, itens = [], tela = '';
const pedir = async (rota, corpo) => { const r = await fetch('api/' + rota, corpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : {}), j = await r.json(); if (!r.ok) throw new Error(j.erro || `erro ${r.status}`); return j; };
const erro = m => { el('erro').hidden = !m; el('erro').textContent = m || ''; };
const quandoTexto = iso => new Date(iso).toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const paraCampo = d => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// — formulário —
for (const [r, x] of Object.entries(REDES)) {
  const marca = novo('input', { type: 'checkbox', id: `usa-${r}` }), conta = novo('select', { id: `conta-${r}`, ariaLabel: `Conta do ${x.nome}` });
  el('redes').append(novo('div', { className: 'rede', id: `rede-${r}` }, novo('label', {}, marca, x.nome), conta)); marca.onchange = desenhar;
  const campos = novo('div', { id: `campos-${r}` });
  if (r === 'youtube') campos.append(campo('titulo', 'Título do YouTube', 'input', 100));
  campos.append(campo(`texto-${r}`, x.campo, 'textarea', x.max));
  if (r === 'tiktok') campos.append(novo('fieldset', { className: 'avisos' }, novo('legend', { textContent: 'O TikTok pede para avisar' }), ...Object.entries(AVISOS).map(([k, t]) => novo('label', {}, novo('input', { type: 'checkbox', id: `tiktok-${k}` }), t))));
  el('textos').append(campos);
}
function campo(id, rotulo, tag, max) {
  const c = novo('span', { className: 'conta' }), i = novo(tag, { id }), l = novo('label', { htmlFor: id }, rotulo, c);
  i.contar = () => { const n = tamanho(id, i.value); c.textContent = `${n} de ${max}`; c.classList.toggle('passou', n > max); };
  i.oninput = i.contar; i.contar(); return novo('div', { className: 'campo' }, l, i);
}
// Aproximado enquanto se digita; quem decide é o servidor, ao salvar.
function tamanho(id, t) {
  if (id === 'texto-instagram') return t.length + (t.match(/\n/g) || []).length;
  if (id === 'texto-linkedin') return t.replace(/https?:\/\/\S+/g, 'x'.repeat(24)).length;
  if (id !== 'texto-x') return t.length;
  let n = 0; t = t.replace(/https?:\/\/\S+/g, () => { n += 23; return ''; });
  for (const { segment: s } of new Intl.Segmenter('pt').segment(t)) n += /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s) ? 2 : [...s].length; return n;
}
function desenhar() { for (const r in REDES) { el(`campos-${r}`).hidden = !el(`usa-${r}`).checked; } }
const serve = c => !c.desconectado && !c.travado && !c.pausado;
/** A conta que já vem escolhida: a primeira das preferidas que ainda existe ou, se só uma da rede serve, ela. Com várias e nenhuma conhecida, a pessoa escolhe. */
function contaPronta(l, ...preferidas) { const p = preferidas.find(id => id && l.some(c => c.id === id)), boas = l.filter(serve); return p || (boas.length === 1 ? boas[0].id : ''); }
function encherContas(escolhidas = {}) {
  for (const [r, x] of Object.entries(REDES)) {
    const s = el(`conta-${r}`), l = contas.filter(c => c.servico === x.servico), pronta = contaPronta(l, escolhidas[r], s.value, ultimas[r]);
    s.replaceChildren(novo('option', { value: '', textContent: l.length ? 'Escolha a conta' : 'Nenhuma conta no Buffer' }), ...l.map(c => novo('option', { value: c.id, textContent: c.nome + (c.desconectado ? ' (desconectada)' : c.travado ? ' (travada)' : c.pausado ? ' (fila pausada)' : '') })));
    s.value = pronta; s.disabled = !l.length;
    // Rede sem conta não aparece; só fica se o rascunho aberto já a usa, para dar para desmarcar.
    el(`rede-${r}`).hidden = !l.length && !el(`usa-${r}`).checked;
  }
  el('sem-redes').hidden = Object.keys(REDES).some(r => !el(`rede-${r}`).hidden);
}
const mostrarDia = () => { const d = new Date(el('quando').value); el('dia').textContent = Number.isNaN(+d) ? '' : quandoTexto(d); };
el('quando').oninput = mostrarDia;
el('video').onchange = () => { const v = el('video').value; el('previa').hidden = !v; if (v) el('previa').src = `api/video?id=${v}`; else el('previa').removeAttribute('src'); };
// Post novo já vem com as redes conectadas marcadas, cada uma na conta que contaPronta escolheu; a pessoa desmarca o que não quiser.
function marcarProntas() { for (const [r, x] of Object.entries(REDES)) { const c = contas.find(y => y.id === el(`conta-${r}`).value && y.servico === x.servico); el(`usa-${r}`).checked = !!c && serve(c); } }
function limpar() {
  editando = null; el('form').reset(); el('video').disabled = false; el('video').onchange(); el('problemas').replaceChildren(); el('cancelar').hidden = true; el('salvar').textContent = 'Salvar para conferir';
  const d = new Date(Date.now() + 86400000); d.setHours(12, 0, 0, 0); el('quando').value = paraCampo(d); mostrarDia(); encherContas(); marcarProntas(); desenhar(); for (const i of document.querySelectorAll('.campo input, .campo textarea')) i.contar();
}
el('cancelar').onclick = limpar;
function editar(i) {
  limpar(); editando = i.id; el('cancelar').hidden = false; el('salvar').textContent = 'Salvar mudanças';
  if (![...el('video').options].some(o => o.value === i.video)) el('video').append(novo('option', { value: i.video, textContent: i.nome }));
  el('video').value = i.video; el('video').onchange(); el('video').disabled = true; el('quando').value = paraCampo(new Date(i.quando)); mostrarDia(); el('titulo').value = i.titulo;
  for (const r in REDES) { el(`usa-${r}`).checked = r in i.redes; el(`texto-${r}`).value = i.textos[r] || ''; }
  for (const k in AVISOS) el(`tiktok-${k}`).checked = !!i.tiktok?.[k];
  encherContas(i.canais); desenhar(); for (const x of document.querySelectorAll('.campo input, .campo textarea')) x.contar(); el('form').scrollIntoView({ block: 'start' }); el('quando').focus({ preventScroll: true });
}
el('form').onsubmit = async ev => {
  ev.preventDefault(); erro(''); const redes = Object.keys(REDES).filter(r => el(`usa-${r}`).checked), d = new Date(el('quando').value);
  const p = { redes, titulo: el('titulo').value, quando: Number.isNaN(+d) ? '' : d.toISOString(), textos: Object.fromEntries(redes.map(r => [r, el(`texto-${r}`).value])), canais: Object.fromEntries(redes.map(r => [r, el(`conta-${r}`).value])), tiktok: Object.fromEntries(Object.keys(AVISOS).map(k => [k, el(`tiktok-${k}`).checked])) };
  el('salvar').disabled = true;
  try {
    const r = editando ? await pedir('editar', { ...p, id: editando }) : await pedir('preparar', { ...p, video: el('video').value });
    await atualizar(); const i = itens.find(x => x.id === r.id);
    if (r.problemas.length) { if (i) editar(i); el('problemas').replaceChildren(...r.problemas.map(t => novo('li', { textContent: t }))); } else { limpar(); document.querySelector(`[data-id="${r.id}"]`)?.scrollIntoView({ block: 'center' }); }
  } catch (e) { erro(e.message); el('erro').scrollIntoView({ block: 'center' }); } finally { el('salvar').disabled = false; }
};

// — lista: só o que ainda não saiu; publicado em todas as redes, o item some sozinho —
const FRASE = { preparado: 'esperando você programar', criando: 'sem confirmação do Buffer', duvida: 'sem confirmação do Buffer', programado: 'programado', erro: 'não foi' };
function cartao(i) {
  const redes = Object.entries(i.redes), faltam = redes.filter(([, r]) => !['programado', 'publicado'].includes(r.estado)), presos = redes.some(([, r]) => !['preparado', 'erro'].includes(r.estado)), tentou = redes.some(([, r]) => r.estado !== 'preparado');
  const a = novo('article'); a.dataset.id = i.id; a.append(novo('h3', { textContent: i.titulo || i.nome }), novo('p', { className: 'nota', textContent: `${i.nome} · ${quandoTexto(i.quando)}` }));
  a.append(novo('ul', {}, ...redes.filter(([, x]) => x.estado !== 'publicado').map(([r, x]) => {
    const conta = x.conta || contas.find(c => c.id === i.canais[r])?.nome || 'conta não escolhida', li = novo('li', { className: x.erro ? 'erro' : '' }, `${REDES[r].nome} (${conta}): ${FRASE[x.estado]}${x.estado === 'programado' && x.quando !== i.quando ? ` para ${quandoTexto(x.quando)}${x.limite ? ` (o Buffer aceita ${x.limite} por dia no YouTube)` : ''}` : ''}${x.estado === 'preparado' && !i.textos[r] ? ' (sem texto)' : ''}${x.erro ? `. ${x.erro}` : ''} `); return li;
  })));
  if (i.enviando) a.append(novo('p', { className: 'nota', role: 'status', textContent: `${i.enviando}…` }));
  if (i.falha) a.append(novo('p', { className: 'erro', textContent: i.falha })); if (i.aviso) a.append(novo('p', { className: 'erro', textContent: i.aviso }));
  const b = novo('div', { className: 'acoes' });
  if (faltam.length && !i.enviando) {
    b.append(novo('button', { type: 'button', textContent: tentou ? 'Tentar de novo' : `Programar em ${faltam.length} ${faltam.length === 1 ? 'rede' : 'redes'}`, onclick: ev => agir(ev, 'programar', i) }), novo('button', { type: 'button', className: 'leve', textContent: 'Editar', onclick: () => editar(i) }));
    if (!presos) b.append(novo('button', { type: 'button', className: 'leve', textContent: 'Tirar da lista', onclick: ev => agir(ev, 'remover', i) }));
  }
  if (b.childElementCount) a.append(b); return a;
}
async function agir(ev, rota, i) { ev.target.disabled = true; erro(''); try { await pedir(rota, { id: i.id }); if (rota === 'remover' && editando === i.id) limpar(); tela = ''; await atualizar(); if (rota === 'programar') for (let k = 0; k < 6 && itens.find(x => x.id === i.id)?.enviando; k++) { await new Promise(ok => setTimeout(ok, 500)); await atualizar(); } } catch (e) { erro(e.message); ev.target.disabled = false; } }
async function atualizar() {
  const j = await pedir('estado'); itens = j.itens.filter(i => i.enviando || i.aviso || Object.values(i.redes).some(r => r.estado !== 'publicado')); ultimas = j.ultimas; const t = JSON.stringify([j, contas]); if (t === tela) return; tela = t;
  el('itens').replaceChildren(...(itens.length ? itens.map(cartao) : [novo('p', { className: 'nota', textContent: 'Nada na fila. Escolha um vídeo acima e salve.' })]));
}
// — os Buffers conectados: a chave entra e nunca volta à página —
function encherChaves() {
  el('chaves').replaceChildren(...chaves.map(k => novo('li', { className: k.erro ? 'erro' : '' }, novo('span', { textContent: `${k.contas.join(', ') || 'Sem contas conectadas'}${k.erro ? ' (o Buffer não aceitou esta chave agora)' : ''}` }),
    ...(k.id === 'principal' ? [novo('span', { className: 'nota', textContent: 'chave da página Módulos' })] : []))));
}
function avisoChave(m, ruim) { el('chave-aviso').textContent = m; el('chave-aviso').className = ruim ? 'erro' : 'ok'; }
async function lerContas(fresco) { const c = await pedir(`contas${fresco ? '?fresco=1' : ''}`); contas = c.contas; chaves = c.chaves; erro(c.erro); encherContas(); encherChaves(); await atualizar(); }
el('form-chave').onsubmit = async ev => {
  ev.preventDefault(); const chave = el('chave').value; el('adicionar').disabled = true; avisoChave('Conferindo no Buffer…');
  try { const r = await pedir('chave', { chave }); el('chave').value = ''; avisoChave(`Adicionado: ${r.contas.join(', ')}.`); await lerContas(true); } catch (e) { avisoChave(e.message, true); } finally { el('adicionar').disabled = false; }
};
function encherVideos(escolher = '') {
  el('video').replaceChildren(novo('option', { value: '', textContent: videos.length ? 'Escolha o vídeo' : 'Nenhum vídeo ainda' }), ...videos.map(x => novo('option', { value: x.id, textContent: `${x.nome} (${Math.max(1, Math.round(x.bytes / 1048576))} MB)` })));
  el('video').value = escolher; el('video').onchange();
}
el('arquivo').onchange = () => {
  const f = el('arquivo').files[0]; el('arquivo').value = ''; if (!f) return; erro('');
  const x = new XMLHttpRequest(), fim = m => { el('envio').textContent = m; el('arquivo').disabled = false; };
  el('arquivo').disabled = true; x.open('POST', `api/receber?nome=${encodeURIComponent(f.name)}`); x.setRequestHeader('content-type', 'application/octet-stream');
  x.upload.onprogress = e => { el('envio').textContent = `Enviando ${f.name}: ${Math.floor(e.loaded / e.total * 100)}%`; };
  x.onload = async () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} if (x.status !== 200) return fim(j.erro || 'O envio não deu certo. Tente de novo.'); videos = (await pedir('videos')).videos; if (editando) limpar(); encherVideos(j.video); fim('Vídeo recebido.'); };
  x.onerror = () => fim('O envio parou no meio. Tente de novo.'); x.send(f);
};
(async () => {
  try {
    const [v, c] = await Promise.all([pedir('videos'), pedir('contas'), atualizar()]); videos = v.videos; contas = c.contas; chaves = c.chaves; if (c.erro) erro(c.erro); encherChaves();
    encherVideos();
    limpar(); await atualizar();
  } catch (e) { erro(e.message); }
  const seguir = async () => { try { await atualizar(); } catch (e) { erro(`Não consegui atualizar: ${e.message}`); } setTimeout(seguir, itens.some(i => i.enviando) ? 700 : 3000); }; setTimeout(seguir, 3000);
})();
