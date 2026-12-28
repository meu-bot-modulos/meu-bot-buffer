// A conversa com o Buffer (developers.buffer.com): GraphQL para canais e posts, tus para enviar o arquivo.
// A chave só vai para os dois endereços abaixo e nunca entra em mensagem de erro.
import fs from 'node:fs'; import path from 'node:path';

const UM_PEDIDO = 95 * 1024 * 1024; // o Buffer aceita 100 MB por pedido
const PARTE = 48 * 1024 * 1024;
export const FILA_CHEIA = 'FILA_CHEIA';
/** `incerto`: não dá para saber se o Buffer fez o que foi pedido (a resposta se perdeu ou o servidor falhou). */
export class ErroBuffer extends Error { constructor(m, { incerto = false, codigo = null } = {}) { super(m); this.incerto = incerto; this.codigo = codigo; } }

const espera = r => { const s = Number(r.headers.get('retry-after')); return s > 0 ? ` Tente de novo em ${s < 90 ? `${Math.ceil(s)} s` : `${Math.ceil(s / 60)} min`}.` : ''; };

export class Api {
  constructor({ chave, api = 'https://api.buffer.com', uploads = 'https://uploads.buffer.com/uploads', umPedido = UM_PEDIDO, parte = PARTE }) { Object.assign(this, { chave, api, uploads, umPedido, parte }); }

  cabecalho() {
    const k = this.chave(); if (!k) throw new ErroBuffer('Falta a chave do Buffer. Cole-a no campo do módulo, na página Módulos.');
    if (!/^[\x21-\x7e]+$/.test(k)) throw new ErroBuffer('A chave do Buffer tem caracteres inválidos. Cole-a de novo.');
    return { authorization: `Bearer ${k}` };
  }
  async gql(query, variables = {}) {
    const headers = { ...this.cabecalho(), 'content-type': 'application/json' };
    let r, j;
    try { r = await fetch(this.api, { method: 'POST', headers, body: JSON.stringify({ query, variables }), redirect: 'error', signal: AbortSignal.timeout(45_000) }); }
    catch { throw new ErroBuffer('Não consegui falar com o Buffer.', { incerto: true }); }
    if (r.status === 401) throw new ErroBuffer('O Buffer recusou a chave. Confira se ela foi colada inteira e ainda vale.');
    if (r.status === 429) throw new ErroBuffer(`O limite de pedidos do Buffer acabou.${espera(r)}`);
    try { j = await r.json(); } catch { throw new ErroBuffer(`O Buffer respondeu ${r.status} sem conteúdo legível.`, { incerto: true }); }
    const e = j.errors?.[0];
    if (e) {
      const c = e.extensions?.code;
      if (c === 'UNAUTHORIZED') throw new ErroBuffer('O Buffer recusou a chave. Confira se ela foi colada inteira e ainda vale.');
      throw new ErroBuffer(`Buffer: ${String(e.message).slice(0, 300)}`, { incerto: !c || c === 'UNEXPECTED' || r.status >= 500, codigo: c });
    }
    if (!r.ok || !j.data) throw new ErroBuffer(`O Buffer respondeu ${r.status}.`, { incerto: r.status >= 500 });
    return j.data;
  }
  /** Os canais de todas as organizações da chave. */
  async canais() {
    const orgs = (await this.gql('query { account { organizations { id name } } }')).account.organizations, out = [];
    for (const o of orgs) {
      const d = await this.gql('query($o: OrganizationId!) { channels(input: { organizationId: $o }) { id name displayName service type isDisconnected isLocked isQueuePaused } }', { o: o.id });
      for (const c of d.channels) out.push({ id: c.id, nome: c.displayName || c.name, servico: c.service, tipo: c.type, desconectado: c.isDisconnected, travado: c.isLocked, pausado: c.isQueuePaused, org: o.id });
    }
    return out;
  }
  /** Envia o arquivo e devolve o id dele no Buffer. */
  async enviar(arquivo, org) {
    const total = fs.statSync(arquivo).size, b64 = s => Buffer.from(s).toString('base64');
    const base = { ...this.cabecalho(), 'tus-resumable': '1.0.0' };
    const novo = { ...base, 'upload-length': String(total), 'upload-metadata': `filename ${b64(path.basename(arquivo))},organizationId ${b64(org)}` };
    const pedir = async (url, o) => { try { return await fetch(url, { ...o, redirect: 'error', signal: AbortSignal.timeout(15 * 60_000) }); } catch { return null; } };
    const recusa = async r => {
      if (!r) return new ErroBuffer('A conexão caiu durante o envio do vídeo.');
      const d = await r.json().catch(() => ({}));
      const m = { 401: 'O Buffer recusou a chave.', 403: 'A chave não tem permissão para enviar vídeo (assets:write). Crie uma chave nova no Buffer.', 413: 'O vídeo é grande demais para o Buffer.', 415: 'O Buffer não aceita este formato de vídeo.', 429: `Envios demais em pouco tempo.${espera(r)}` };
      return new ErroBuffer(m[r.status] || `O Buffer não aceitou o vídeo (${r.status})${d.error ? `: ${String(d.error).slice(0, 200)}` : '.'}`);
    };
    const pronto = async r => { const a = await r.json().catch(() => null); if (!a?.id || (a.status && a.status !== 'ready')) throw new ErroBuffer('O Buffer recebeu o vídeo, mas não confirmou que ele está pronto.'); return a.id; };
    if (total <= this.umPedido) {
      const r = await pedir(this.uploads, { method: 'POST', headers: { ...novo, 'content-type': 'application/offset+octet-stream' }, body: fs.readFileSync(arquivo) });
      if (r?.status !== 201) throw await recusa(r);
      return pronto(r);
    }
    const c = await pedir(this.uploads, { method: 'POST', headers: novo });
    if (c?.status !== 201) throw await recusa(c);
    const url = new URL(c.headers.get('location') || '', this.uploads);
    if (url.origin !== new URL(this.uploads).origin) throw new ErroBuffer('O Buffer mandou enviar o vídeo para um endereço inesperado.');
    const f = fs.openSync(arquivo, 'r');
    try {
      let pos = 0, falhas = 0;
      for (;;) {
        const b = Buffer.alloc(Math.min(this.parte, total - pos)); fs.readSync(f, b, 0, b.length, pos);
        const r = await pedir(url, { method: 'PATCH', headers: { ...base, 'content-type': 'application/offset+octet-stream', 'upload-offset': String(pos) }, body: b });
        if (r?.status === 200) return pronto(r);
        if (r?.status === 204) { pos += b.length; falhas = 0; if (pos < total) continue; throw new ErroBuffer('O Buffer recebeu tudo, mas não confirmou o vídeo.'); }
        if ((r && r.status < 500 && r.status !== 409) || ++falhas > 3) throw await recusa(r);
        // conexão caída: pergunta até onde chegou e continua dali
        await new Promise(ok => setTimeout(ok, 500 * falhas));
        const h = await pedir(url, { method: 'HEAD', headers: base }), o = Number(h?.headers.get('upload-offset') ?? NaN);
        if (h?.ok && Number.isInteger(o) && o >= 0 && o < total) pos = o;
      }
    } finally { fs.closeSync(f); }
  }
  /** Cria um post programado. Devolve o id. */
  async criarPost({ canal, texto, quando, asset, metadata }) {
    const input = { channelId: canal, text: texto, schedulingType: 'automatic', mode: 'customScheduled', dueAt: quando, needsApproval: false, assets: [{ video: { id: asset } }], ...(metadata ? { metadata } : {}) };
    const r = (await this.gql('mutation($i: CreatePostInput!) { createPost(input: $i) { ... on PostActionSuccess { post { id } } ... on MutationError { message } } }', { i: input })).createPost;
    if (r?.post?.id) return r.post.id;
    if (/limit reached|scheduled posts limit/i.test(r?.message || '')) throw new ErroBuffer('A fila do seu plano no Buffer está cheia. Tente de novo quando um post sair.', { codigo: FILA_CHEIA });
    throw new ErroBuffer(r?.message ? `Buffer: ${String(r.message).slice(0, 300)}` : 'O Buffer não confirmou o post.', { incerto: !r?.message });
  }
  /** Um post pelo id, ou null se ele não existe mais no Buffer. */
  async post(id) {
    try { return (await this.gql('query($i: PostInput!) { post(input: $i) { id status dueAt sentAt externalLink error { message } } }', { i: { id } })).post; }
    catch (e) { if (e.codigo === 'NOT_FOUND') return null; throw e; }
  }
  /** Quantos posts o plano do Buffer aceita por dia neste canal, ou null se não há limite. */
  async limiteDia({ canal, quando }) {
    const l = (await this.gql('query($i: DailyPostingLimitsInput!) { dailyPostingLimits(input: $i) { channelId limit } }', { i: { channelIds: [canal], date: quando } })).dailyPostingLimits.find(x => x.channelId === canal)?.limit;
    return Number.isInteger(l) && l > 0 ? l : null;
  }
  /** Os posts de um canal com data a partir de `desde` (filtro dueAt: o startDate antigo do Buffer devolve sempre vazio, sem erro). `completo` = leu todas as páginas. */
  async posts({ org, canal, desde }) {
    const posts = []; let after = null;
    for (let i = 0; i < 5; i++) {
      const d = (await this.gql('query($i: PostsInput!, $a: String) { posts(input: $i, first: 50, after: $a) { edges { node { id via text status dueAt sentAt externalLink error { message } } } pageInfo { hasNextPage endCursor } } }', { i: { organizationId: org, filter: { channelIds: [canal], dueAt: { start: desde } } }, a: after })).posts;
      posts.push(...d.edges.map(e => e.node));
      if (!d.pageInfo.hasNextPage) return { posts, completo: true };
      after = d.pageInfo.endCursor;
    }
    return { posts, completo: false };
  }
}
