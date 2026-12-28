// Um Buffer de mentira, só em 127.0.0.1. `modo` troca o comportamento de cada pedido.
import http from 'node:http';
export async function bufferFalso(porta = 0) {
  const f = { chave: 'chave-boa', posts: [], envios: [], partes: 0, criados: 0, pedidos: 0, modo: {}, limites: {}, canais: [
    { id: 'ci', name: 'insta', displayName: 'Insta da casa', service: 'instagram', type: 'business' }, { id: 'cp', name: 'pessoal', displayName: 'Insta pessoal', service: 'instagram', type: 'profile' },
    { id: 'cx', name: 'xis', displayName: 'X da casa', service: 'twitter', type: 'profile' }, { id: 'cy', name: 'yt', displayName: 'Canal do cliente', service: 'youtube', type: 'channel' }, { id: 'ct', name: 'tt', displayName: 'TikTok da casa', service: 'tiktok', type: 'account' }] };
  // um segundo Buffer, com a própria chave: um não enxerga o outro
  f.outro = { chave: 'chave-dois', org: 'o2', canais: [{ id: 'cx2', name: 'xis2', displayName: 'X do outro Buffer', service: 'twitter', type: 'profile' }, { id: 'cl2', name: 'li', displayName: 'LinkedIn do outro Buffer', service: 'linkedin', type: 'profile' }, { id: 'cs2', name: 'sub', displayName: 'Substack do outro Buffer', service: 'substack', type: 'profile' }] };
  const up = new Map(); let n = 0;
  const s = http.createServer(async (req, res) => {
    const b = []; for await (const d of req) b.push(d); const c = Buffer.concat(b), h = (s, o, x = {}) => { res.writeHead(s, { 'content-type': 'application/json', ...x }); res.end(o === null ? undefined : JSON.stringify(o)); };
    f.pedidos++;
    const eu = req.headers.authorization === `Bearer ${f.chave}` ? { org: 'o1', canais: f.canais } : req.headers.authorization === `Bearer ${f.outro.chave}` ? f.outro : null;
    if (!eu) return h(401, { errors: [{ message: 'x' }] });
    if (f.modo.limite) return h(429, {}, { 'retry-after': '120' });
    const asset = () => { const id = `a${++n}`; f.envios.push(id); return { id, type: 'video', status: 'ready' }; };
    if (req.url === '/uploads' && req.method === 'POST') {
      if (f.modo.semPermissao) return h(403, { error: 'insufficient_scope' });
      const meta = Object.fromEntries(req.headers['upload-metadata'].split(',').map(x => x.split(' ')).map(([k, v]) => [k, Buffer.from(v, 'base64').toString()])); f.meta = meta; if (meta.organizationId !== eu.org) return h(403, { error: 'organização de outra chave' });
      const total = Number(req.headers['upload-length']);
      if (c.length) return c.length === total ? h(201, asset()) : h(400, {});
      const id = `u${++n}`; up.set(id, { total, pos: 0 }); return h(201, null, { location: f.modo.outroLugar ? 'http://127.0.0.1:1/roubo' : `/uploads/${id}` });
    }
    const u = up.get(req.url.split('/')[2]);
    if (u) {
      if (req.method === 'HEAD') return h(200, null, { 'upload-offset': String(u.pos) });
      if (f.modo.cairParte) { f.modo.cairParte = false; u.pos += c.length; return req.socket.destroy(); }
      if (Number(req.headers['upload-offset']) !== u.pos) return h(409, {});
      u.pos += c.length; f.partes++; return u.pos === u.total ? h(200, asset()) : h(204, null);
    }
    const { query, variables: v } = JSON.parse(c.toString());
    if (query.includes('organizations')) return h(200, { data: { account: { organizations: [{ id: eu.org, name: 'org' }] } } });
    if (query.includes('channels(')) return h(200, { data: { channels: eu.canais.map(x => ({ isDisconnected: false, isLocked: false, isQueuePaused: false, ...x })) } });
    if (query.includes('dailyPostingLimits')) { if (f.modo.semLimite) return h(400, { errors: [{ message: 'fora do ar' }] }); return h(200, { data: { dailyPostingLimits: v.i.channelIds.map(channelId => ({ channelId, limit: f.limites[channelId] ?? null })) } }); }
    if (query.includes('createPost')) {
      const i = v.i, m = f.modo[i.channelId]; f.criados++; if (!eu.canais.some(x => x.id === i.channelId)) return h(200, { data: { createPost: { message: 'canal de outra chave' } } }); if (m === 'recusa') return h(200, { data: { createPost: { message: 'Vídeo longo demais' } } });
      if (m === 'cheio') return h(200, { data: { createPost: { message: 'Limit reached: Scheduled posts limit reached.' } } });
      if (m === 'umaVaga') f.modo[i.channelId] = 'cheio';
      if (m === 'some') return req.socket.destroy();
      // como o Buffer: recusa se já há posts dele (não os feitos direto na rede) nas 24 horas em volta
      const L = f.limites[i.channelId]; if (L && f.posts.filter(p => p.channelId === i.channelId && p.via !== 'network' && Math.abs(new Date(p.dueAt) - new Date(i.dueAt)) <= 864e5).length >= L) return h(200, { data: { createPost: { message: `You have already scheduled the maximum number of posts YouTube allows in a day (${L}). Please consider scheduling this post for another day.` } } });
      const p = { id: `p${++n}`, via: 'api', input: i, channelId: i.channelId, text: i.text, status: 'scheduled', dueAt: i.dueAt, sentAt: null, externalLink: null, error: null }; f.posts.push(p);
      if (m === 'perdida') return req.socket.destroy(); return h(200, { data: { createPost: { post: { id: p.id } } } });
    }
    if (query.includes('post(input')) { const p = f.posts.find(x => x.id === v.i.id && eu.canais.some(c => c.id === x.channelId)); if (!p) return h(200, { errors: [{ message: 'Post not found', extensions: { code: 'NOT_FOUND' } }], data: null }); const { input, channelId, ...post } = p; return h(200, { data: { post } }); }
    if (query.includes('posts(')) return h(200, { data: { posts: { edges: f.posts.filter(p => v.i.filter.channelIds.includes(p.channelId) && !v.i.filter.startDate && !(new Date(p.dueAt) < new Date(v.i.filter.dueAt?.start || 0))).map(({ input, channelId, ...node }) => ({ node })), pageInfo: { hasNextPage: false, endCursor: null } } } });
    h(400, { errors: [{ message: 'pedido desconhecido' }] });
  });
  await new Promise(ok => s.listen(porta, '127.0.0.1', ok)); f.url = `http://127.0.0.1:${s.address().port}`; f.fechar = () => { s.closeAllConnections(); s.close(); }; return f;
}
if (process.argv[2]) { const f = await bufferFalso(Number(process.argv[2])); setInterval(() => { for (const p of f.posts) if (p.status === 'scheduled' && new Date(p.dueAt) <= new Date()) Object.assign(p, { status: 'sent', sentAt: new Date().toISOString(), externalLink: 'https://exemplo.test/p' }); }, 500); }
