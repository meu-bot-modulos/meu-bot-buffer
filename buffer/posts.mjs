// O que foi preparado e o que já está no Buffer. Cada rede tem o seu estado: preparado → criando → programado → publicado,
// ou "erro" (o Buffer recusou) e "duvida" (a resposta se perdeu). Em dúvida, procura o post no Buffer antes de criar outro.
// "espera": a pessoa já mandou programar, mas a fila do plano está cheia. Entra sozinho quando abre vaga, o de data mais próxima primeiro.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { ErroBuffer, FILA_CHEIA } from './api.mjs';

export const REDES = { instagram: { nome: 'Instagram', servico: 'instagram', max: 2200 }, x: { nome: 'X', servico: 'twitter', max: 280 }, youtube: { nome: 'YouTube', servico: 'youtube', max: 5000 }, tiktok: { nome: 'TikTok', servico: 'tiktok', max: 2200 }, linkedin: { nome: 'LinkedIn', servico: 'linkedin', max: 3000 }, substack: { nome: 'Substack', servico: 'substack', max: 10000 } };
export const CATEGORIAS = ['1', '2', '10', '15', '17', '19', '20', '22', '23', '24', '25', '26', '27', '28', '29'];
const EXTENSOES = /\.(mp4|mov|m4v|webm)$/i, MAX_VIDEO = 1024 ** 3;
const ASSET_VALE = 6 * 86400_000;   // o Buffer apaga em 7 dias o arquivo que nenhum post usa
const UM_DIA = 24 * 3600_000, INTERVALO = UM_DIA + 10 * 60_000; // o limite por dia do Buffer conta 24 horas corridas; 10 min de folga
const RETENTAR = 6 * 3600_000;       // quem libera a vaga é um post que sai; isto cobre o que foi apagado direto no Buffer
const CHEIA = 'A fila do seu plano no Buffer está cheia.'; // como a recusa ficava gravada até a 0.7.2
const LIMITE_DIA = /maximum number of posts .* in a day/i;
const NO_AR = ['programado', 'publicado'], INCERTO = ['criando', 'duvida'], SUMIU = 'O post não está mais no Buffer.';
export const casa = p => p.replace(/^~(?=\/|$)/, os.homedir());

/** O tamanho como cada rede conta: no X, link vale 23 e emoji vale 2; no Instagram, quebra de linha vale 2; no LinkedIn, link vale 24. */
export function tamanho(rede, texto) {
  if (rede === 'instagram') return texto.length + (texto.match(/\n/g) || []).length;
  if (rede === 'linkedin') return texto.replace(/https?:\/\/\S+/g, 'x'.repeat(24)).length;
  if (rede !== 'x') return texto.length;
  let n = 0; const t = texto.normalize('NFC').replace(/https?:\/\/\S+/g, () => { n += 23; return ''; });
  for (const { segment: s } of new Intl.Segmenter('pt', { granularity: 'grapheme' }).segment(t)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s)) { n += 2; continue; }
    for (const c of s) { const p = c.codePointAt(0); n += p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2; }
  }
  return n;
}
/** Os vídeos das pastas, do mais novo para o mais antigo. O id é do caminho: a página nunca manda um caminho. */
export function listarVideos(pastas, max = 300) {
  const out = new Map();
  const andar = (d, fundo) => {
    let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of l) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (fundo < 6) andar(p, fundo + 1); }
      else if (e.isFile() && EXTENSOES.test(e.name)) { try { const s = fs.statSync(p); out.set(p, { id: crypto.createHash('sha256').update(p).digest('hex').slice(0, 16), arquivo: p, nome: e.name, pasta: path.basename(d), bytes: s.size, em: s.mtimeMs }); } catch {} }
    }
  };
  for (const p of pastas) { try { andar(fs.realpathSync(casa(p)), 0); } catch {} }
  return [...out.values()].sort((a, b) => b.em - a.em).slice(0, max);
}

export class Posts {
  /** serie: { videoDe(arquivo) → "vN" | null, ocupado(vN) → bool, marcar(vN, iso) } cuida do registro da agenda do YouTube. */
  constructor({ pasta, api, pastas, serie, aprontar = async a => ({ arquivo: a, limpar() {} }), agora = () => new Date() }) {
    Object.assign(this, { pasta, api, pastas, serie, aprontar, agora }); this.arq = path.join(pasta, 'estado.json'); this.enviando = new Map();
    fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
    // arquivo estragado: para com erro, em vez de recomeçar do zero e repetir posts
    this.e = fs.existsSync(this.arq) ? JSON.parse(fs.readFileSync(this.arq, 'utf8')) : { itens: {} };
    // até a 0.2.0, post publicado podia ficar como "não está mais no Buffer": pergunta de novo
    for (const i of Object.values(this.e.itens)) for (const r of Object.values(i.redes)) if (r.estado === 'erro' && r.post && r.erro === SUMIU) { r.estado = 'programado'; delete r.erro; }
    // até a 0.7.2, fila cheia virava erro e dependia de outro clique
    for (const i of Object.values(this.e.itens)) for (const [rede, r] of Object.entries(i.redes)) if (r.estado === 'erro' && !r.post && (r.erro?.startsWith(CHEIA) || LIMITE_DIA.test(r.erro))) i.redes[rede] = this.espera(r, r.erro.startsWith(CHEIA) ? 'fila' : 'dia', 0);
  }
  escrever(nome, o) { const a = path.join(this.pasta, nome), t = `${a}.novo`; fs.writeFileSync(t, JSON.stringify(o, null, 1), { mode: 0o600 }); fs.renameSync(t, a); }
  /** Grava o estado e, ao lado, o que o Foco lê: os posts publicados, os vN da série que foram ao YouTube por aqui e os
   * posts programados para sair (só a rede e a hora; quem espera vaga ainda não tem hora certa e não entra). */
  gravar() {
    this.escrever('estado.json', this.e);
    const posts = {}, programados = {}, youtube = new Set();
    for (const i of Object.values(this.e.itens)) for (const [rede, r] of Object.entries(i.redes)) {
      if (rede === 'youtube' && i.serie && NO_AR.includes(r.estado)) youtube.add(i.serie);
      if (r.estado === 'publicado') posts[r.post] = { rede, em: r.em };
      if (r.estado === 'programado' && r.post) programados[r.post] = { rede, quando: r.quando };
    }
    this.escrever('publicados.json', { posts, youtube: [...youtube], programados });
  }
  item(id) { const i = Object.hasOwn(this.e.itens, id) ? this.e.itens[id] : null; if (!i) throw new Error('Não achei este item.'); return i; }
  lista() { return Object.values(this.e.itens).map(i => ({ ...i, arquivo: undefined, enviando: this.enviando.get(i.id) || null })).sort((a, b) => b.criado.localeCompare(a.criado)); }

  /** Confere o pedido e devolve só os campos conhecidos. */
  limpar(p) {
    const s = (v, m) => { if (v !== undefined && typeof v !== 'string') throw new Error('Texto inválido.'); return (v || '').replace(/\r\n/g, '\n').trim().slice(0, m); };
    const redes = [...new Set(Array.isArray(p.redes) ? p.redes : [])]; if (!redes.length || redes.some(r => !Object.hasOwn(REDES, r))) throw new Error('Escolha pelo menos uma rede.');
    const quando = new Date(p.quando || NaN); if (Number.isNaN(+quando)) throw new Error('Escolha a data e a hora.');
    const titulo = s(p.titulo, 500), textos = Object.fromEntries(redes.map(r => [r, s(p.textos?.[r], 20000)])), canais = Object.fromEntries(redes.map(r => [r, s(p.canais?.[r], 80)]).filter(x => x[1]));
    return { redes, quando: quando.toISOString(), titulo, textos, canais, categoria: CATEGORIAS.includes(p.categoria) ? p.categoria : '22', tiktok: { ia: p.tiktok?.ia === true, proprio: p.tiktok?.proprio === true } };
  }
  /** Os problemas que o Buffer ou a rede recusariam. Lista vazia = pode programar. */
  problemas(d, redes = Object.keys(d.redes).filter(r => !NO_AR.includes(d.redes[r].estado)), horas = {}) {
    const out = [];
    for (const r of redes) { const n = tamanho(r, d.textos[r]); if (n > REDES[r].max) out.push(`${REDES[r].nome}: a legenda tem ${n} caracteres e o limite é ${REDES[r].max}.`); }
    if (redes.includes('youtube')) {
      if (!d.titulo) out.push('YouTube: falta o título.'); else if (d.titulo.length > 100) out.push(`YouTube: o título tem ${d.titulo.length} caracteres e o limite é 100.`);
      if (/[<>]/.test(d.titulo + d.textos.youtube)) out.push('YouTube: o título e a descrição não podem ter < nem >.');
    }
    if (redes.some(r => new Date(horas[r] || d.quando) - this.agora() < 2 * 60_000)) out.push('A hora precisa ser pelo menos 2 minutos à frente.');
    return out;
  }
  preparar(p) {
    const v = listarVideos(this.pastas()).find(x => x.id === p.video); if (!v) throw new Error('Não achei o vídeo nas pastas do módulo.');
    if (v.bytes > MAX_VIDEO) throw new Error('O vídeo passa de 1 GB, o limite do Buffer.');
    const { redes, ...d } = this.limpar(p), id = crypto.randomBytes(8).toString('hex');
    this.e.itens[id] = { id, criado: this.agora().toISOString(), video: v.id, arquivo: v.arquivo, nome: v.nome, serie: this.serie.videoDe(v.arquivo), ...d, redes: Object.fromEntries(redes.map(r => [r, { estado: 'preparado' }])), aviso: null };
    this.gravar(); return this.e.itens[id];
  }
  /** Muda o que ainda não está no ar. As redes já criadas, ou em dúvida, ficam como foram. */
  editar(id, p) {
    const i = this.item(id); if (this.enviando.has(id)) throw new Error('Este item está sendo enviado.');
    const d = this.limpar(p), presas = Object.keys(i.redes).filter(r => ![undefined, 'preparado', 'erro', 'espera'].includes(i.redes[r].estado));
    const redes = Object.fromEntries(presas.map(r => [r, i.redes[r]])), textos = Object.fromEntries(presas.map(r => [r, i.textos[r]])), canais = {};
    for (const r of presas) if (i.canais[r]) canais[r] = i.canais[r];
    for (const r of d.redes) if (!presas.includes(r)) { redes[r] = i.redes[r] || { estado: 'preparado' }; textos[r] = d.textos[r]; if (d.canais[r]) canais[r] = d.canais[r]; }
    for (const [r, x] of Object.entries(redes)) if (x.estado === 'espera' && x.canal !== canais[r]) redes[r] = canais[r] ? { estado: 'espera', motivo: x.motivo, canal: canais[r], proxima: this.agora().toISOString() } : { estado: 'preparado' };
    Object.assign(i, { redes, textos, canais, titulo: d.titulo, quando: d.quando, categoria: d.categoria, tiktok: presas.includes('tiktok') ? i.tiktok : d.tiktok }); this.gravar(); return i;
  }
  /** Tira da lista daqui. O que está programado no Buffer precisa ser cancelado lá. */
  remover(id) {
    const i = this.item(id); if (this.enviando.has(id)) throw new Error('Este item está sendo enviado.');
    if (Object.values(i.redes).some(r => r.estado === 'programado' || INCERTO.includes(r.estado))) throw new Error('Há post programado ou sem confirmação no Buffer. Cancele-o lá primeiro.');
    if (Object.values(i.redes).some(r => r.estado === 'publicado')) throw new Error('Já foi publicado: fica no histórico.');
    delete this.e.itens[id]; this.gravar();
  }

  /** O canal de cada rede, ou o motivo de não dar. A conta é sempre escolhida pela pessoa: o mesmo Buffer pode ter contas de clientes. */
  escolherCanal(rede, canais, pedido) {
    const { nome, servico } = REDES[rede], l = canais.filter(c => c.servico === servico);
    if (!l.length) throw new Error(`${nome}: a conta não está conectada no Buffer.`);
    const c = pedido ? l.find(x => x.id === pedido) : null;
    if (!c) throw new Error(pedido ? `${nome}: a conta escolhida não está mais no Buffer.` : `${nome}: escolha a conta.`);
    if (c.desconectado) throw new Error(`${nome}: a conta se desconectou do Buffer. Conecte-a de novo lá.`);
    if (c.travado) throw new Error(`${nome}: a conta está travada pelo plano do Buffer.`);
    if (c.pausado) throw new Error(`${nome}: a fila desta conta está pausada no Buffer.`);
    if (rede === 'instagram' && c.tipo === 'profile') throw new Error('Instagram: em conta pessoal o Buffer só manda lembrete. Mude a conta para comercial ou de criador.');
    return c;
  }
  /** A última conta em que a pessoa programou, por rede: a página já a sugere. */
  ultimas() { const o = {}; for (const i of Object.values(this.e.itens).sort((a, b) => a.criado.localeCompare(b.criado))) for (const [r, x] of Object.entries(i.redes)) if (NO_AR.includes(x.estado)) o[r] = x.canal; return o; }
  metadata(rede, i) {
    if (rede === 'instagram') return { instagram: { type: 'reel', shouldShareToFeed: true } };
    if (rede === 'youtube') return { youtube: { type: 'short', title: i.titulo, categoryId: i.categoria, privacy: 'public', madeForKids: false } };
    if (rede === 'tiktok') return { tiktok: { isAiGenerated: !!i.tiktok?.ia, isBrandOrganic: !!i.tiktok?.proprio } }; // os avisos que o TikTok exige
    return null;
  }
  /** O YouTube tem limite de posts por dia no Buffer (1 no plano grátis): a primeira hora, a partir da pedida, em que cabe mais um. */
  async vagaYoutube(i, { id: canal, org }) {
    // tentar de novo depois da hora: se as outras redes já foram, o YouTube sai assim que der
    const cedo = +this.agora() + 10 * 60_000, base = +new Date(i.quando) < cedo && Object.values(i.redes).some(r => NO_AR.includes(r.estado)) ? cedo : +new Date(i.quando);
    if (base - this.agora() < 2 * 60_000) return { quando: i.quando }; // hora passada: quem avisa é a conferência
    try {
      const limite = await this.api.limiteDia({ org, canal, quando: new Date(base).toISOString() }); if (!limite) return { quando: new Date(base).toISOString() };
      const { posts } = await this.api.posts({ org, canal, desde: new Date(base - 2 * UM_DIA).toISOString() });
      // o que foi postado direto no YouTube (via "network") não conta
      const horas = posts.filter(p => p.via !== 'network' && !['draft', 'error'].includes(p.status)).map(p => +new Date(p.sentAt || p.dueAt));
      const vaga = [base, ...horas.map(h => h + INTERVALO)].filter(h => h >= base).sort((a, b) => a - b).find(c => horas.filter(h => Math.abs(h - c) < INTERVALO).length < limite);
      return { quando: new Date(vaga).toISOString(), ...(vaga > base ? { limite } : {}) };
    } catch { return { quando: new Date(base).toISOString() }; } // sem a resposta, segue: se o Buffer recusar pelo limite, a criação passa para o dia seguinte
  }
  espera({ canal, conta, org }, motivo, daqui = RETENTAR) { return { estado: 'espera', motivo, canal, conta, org, proxima: new Date(+this.agora() + daqui).toISOString() }; }
  /** O que espera vaga, por canal, da data mais próxima para a mais distante. */
  filas() {
    const f = new Map();
    for (const i of Object.values(this.e.itens)) for (const [rede, r] of Object.entries(i.redes)) if (r.estado === 'espera') f.set(r.canal, [...(f.get(r.canal) || []), { i, rede, r }]);
    for (const l of f.values()) l.sort((a, b) => a.i.quando.localeCompare(b.i.quando) || a.i.criado.localeCompare(b.i.criado));
    return f;
  }
  /** Tenta pôr no Buffer quem espera: um por vez em cada canal, até a fila encher de novo. A pessoa já clicou em Programar nestes. */
  async avancar() {
    let n = 0;
    for (const l of this.filas().values()) {
      if (+new Date(l[0].r.proxima) > +this.agora()) continue;
      for (const { i, rede } of l) {
        if (this.enviando.has(i.id)) break;
        if (this.e.itens[i.id] !== i || i.redes[rede]?.estado !== 'espera') continue; // a pessoa mexeu no meio
        try { await this.programar(i.id, [rede]); }
        catch (e) {
          const r = i.redes[rede]; if (r?.estado !== 'espera') break;
          if (e instanceof ErroBuffer) { r.proxima = new Date(+this.agora() + 3600_000).toISOString(); this.gravar(); break; } // Buffer fora do ar, chave: passa
          i.redes[rede] = { ...r, estado: 'erro', erro: e.message }; this.gravar(); continue;                              // hora passada, conta que saiu: é com a pessoa
        }
        if (i.redes[rede].estado === 'programado') n++; else if (i.redes[rede].estado !== 'erro') break;
      }
    }
    return n;
  }
  /** Envia o vídeo uma vez e cria um post em cada rede que ainda falta. Só o clique na página, ou a espera que ele abriu, chama isto. */
  async programar(id, so = null) {
    const i = this.item(id); if (this.enviando.has(id)) throw new Error('Este item já está sendo enviado.');
    this.enviando.set(id, 'Conferindo as contas no Buffer');
    try {
      const falta = Object.keys(i.redes).filter(r => !NO_AR.includes(i.redes[r].estado) && (!so || so.includes(r))); if (!falta.length) throw new Error('Todas as redes já foram programadas.');
      const canais = await this.api.canais(), canal = {};
      for (const r of falta) {
        const pedido = INCERTO.includes(i.redes[r].estado) ? i.redes[r].canal : i.canais[r];
        // conta de um Buffer que não respondeu: o motivo é a chave, não a conta
        if (pedido && canais.falhas?.length && !canais.some(c => c.id === pedido)) throw new ErroBuffer(`${REDES[r].nome}: ${canais.falhas.map(f => f.erro).join(' ')}`);
        canal[r] = this.escolherCanal(r, canais, pedido);
      }
      // 1º as dúvidas: o post pode já existir
      for (const r of falta.filter(x => INCERTO.includes(i.redes[x].estado))) {
        const t = i.redes[r], { posts, completo } = await this.api.posts({ org: canal[r].org, canal: canal[r].id, desde: new Date(Math.min(+new Date(t.quando), +new Date(t.tentativa)) - 86400_000).toISOString() });
        const p = posts.find(x => (x.text || '').trim() === t.texto && Math.abs(new Date(x.dueAt) - new Date(t.quando)) < 60_000 && x.status !== 'draft');
        if (p) { i.redes[r] = { ...t, estado: 'programado', post: p.id }; this.gravar(); if (r === 'youtube') this.marcarSerie(i, t.quando); }
        else if (completo) { i.redes[r] = { estado: 'preparado' }; this.gravar(); }
        else throw new Error(`${REDES[r].nome}: não deu para saber se o post já existe. Confira no Buffer.`);
      }
      const criar = falta.filter(r => i.redes[r].estado !== 'programado'); if (!criar.length) return i;
      // já há gente antes dele esperando neste canal: entra atrás, sem gastar o envio do vídeo
      const filas = this.filas(), atras = criar.filter(r => i.redes[r].estado !== 'espera' && filas.get(canal[r].id)?.[0].i.quando <= i.quando), ja = criar.filter(r => !atras.includes(r));
      const vaga = ja.includes('youtube') ? await this.vagaYoutube(i, canal.youtube) : null;
      const ruins = this.problemas(i, criar, vaga ? { youtube: vaga.quando } : {}); if (ruins.length) throw new Error(ruins.join(' '));
      if (criar.includes('youtube') && i.serie && this.serie.ocupado(i.serie)) throw new Error(`YouTube: o ${i.serie} já está programado ou publicado na agenda. Desmarque o YouTube.`);
      const s = fs.statSync(i.arquivo, { throwIfNoEntry: false }); if (!s) throw new Error('O arquivo do vídeo não está mais no lugar.');
      const marca = `${s.size}-${Math.round(s.mtimeMs)}`; i.assets ??= {};
      for (const r of atras) i.redes[r] = this.espera({ canal: canal[r].id, conta: canal[r].nome, org: canal[r].org }, filas.get(canal[r].id)[0].r.motivo);
      if (atras.length) this.gravar();
      for (const r of ja) {
        const { id: c, org } = canal[r]; let a = i.assets[org];
        if (!a || a.marca !== marca || this.agora() - new Date(a.em) > ASSET_VALE) {
          const v = await this.aprontar(i.arquivo, this.pasta, m => this.enviando.set(id, m));
          try { this.enviando.set(id, 'Enviando o vídeo ao Buffer'); a = i.assets[org] = { id: await this.api.enviar(v.arquivo, org), marca, em: this.agora().toISOString() }; } finally { v.limpar(); }
          this.gravar();
        }
        this.enviando.set(id, `Programando no ${REDES[r].nome}`);
        const t = { estado: 'criando', canal: c, conta: canal[r].nome, org, texto: i.textos[r], quando: i.quando, tentativa: this.agora().toISOString(), ...(r === 'youtube' ? vaga : {}) }; i.redes[r] = t; this.gravar();
        const criarPost = () => this.api.criarPost({ canal: c, org, texto: t.texto, quando: t.quando, asset: a.id, metadata: this.metadata(r, i) });
        try {
          for (let dias = 0; !t.post; dias++) {
            try { t.post = await criarPost(); }
            // recusa clara pelo limite do dia: nada foi criado, então passa para o dia seguinte
            catch (e) { if (r !== 'youtube' || e.incerto || !LIMITE_DIA.test(e.message) || dias >= 3) throw e; t.quando = new Date(+new Date(t.quando) + UM_DIA).toISOString(); t.limite ??= 1; this.gravar(); }
          }
          t.estado = 'programado';
        }
        catch (e) {
          const motivo = e.incerto ? null : e.codigo === FILA_CHEIA ? 'fila' : r === 'youtube' && LIMITE_DIA.test(e.message) ? 'dia' : null;
          if (motivo) { i.redes[r] = this.espera(t, motivo); this.gravar(); continue; }
          t.estado = e.incerto ? 'duvida' : 'erro'; t.erro = e.incerto ? 'O Buffer não confirmou. Clique em Tentar de novo: antes de repetir, eu procuro o post lá.' : e.message;
        }
        this.gravar(); if (r === 'youtube' && t.estado === 'programado') this.marcarSerie(i, t.quando);
      }
      return i;
    } finally { this.enviando.delete(id); }
  }
  marcarSerie(i, quando) {
    if (!i.serie) return;
    try { this.serie.marcar(i.serie, quando); } catch (e) { i.aviso = `Programado, mas não consegui marcar o ${i.serie} na agenda: ${e.message}`; this.gravar(); }
  }

  /** As organizações com post que ainda precisa da chave: programado, esperando vaga ou sem confirmação. */
  pendentes() { return new Set(Object.values(this.e.itens).flatMap(i => Object.values(i.redes)).filter(r => ['programado', 'espera'].includes(r.estado) || INCERTO.includes(r.estado)).map(r => r.org).filter(Boolean)); }
  vencidos() { const t = +this.agora() - 60_000; return Object.values(this.e.itens).flatMap(i => Object.entries(i.redes).filter(([, r]) => r.estado === 'programado' && +new Date(r.quando) <= t).map(([rede, r]) => ({ i, rede, r }))); }
  /** Pergunta ao Buffer, pelo id, por cada post cuja hora já passou. Um Buffer que falha não segura os posts dos outros. */
  async conferir() {
    const v = this.vencidos(); let falhou = null;
    for (const { rede, r } of v) {
      let p; try { p = await this.api.post(r.post, r.org); } catch (e) { falhou ??= e; continue; }
      if (p?.status === 'sent') Object.assign(r, { estado: 'publicado', em: p.sentAt || r.quando, link: /^https:\/\//.test(p.externalLink || '') ? p.externalLink : null, erro: undefined });
      else if (p?.status === 'error') Object.assign(r, { estado: 'erro', erro: `${REDES[rede].nome} recusou: ${String(p.error?.message || 'sem motivo informado').slice(0, 300)}` });
      else if (p?.status === 'scheduled' && p.dueAt) r.quando = new Date(p.dueAt).toISOString(); // a pessoa mudou a hora no Buffer
      else if (!p) Object.assign(r, { estado: 'erro', erro: SUMIU });
      if (r.estado !== 'programado') { const f = this.filas().get(r.canal); if (f) f[0].r.proxima = this.agora().toISOString(); } // saiu da fila do Buffer: abriu vaga
      this.gravar();
    }
    if (falhou) throw falhou; return v.length;
  }
}
