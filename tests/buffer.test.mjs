import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Api } from '../buffer/api.mjs'; import { Posts, listarVideos, tamanho } from '../buffer/posts.mjs'; import { bufferFalso } from './buffer-falso.mjs';
async function novo(t, { bytes = 1000, umPedido, parte } = {}) {
  const f = await bufferFalso(); t.after(f.fechar); const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'buffer-'))), v = path.join(base, 'video/v191'); fs.mkdirSync(v, { recursive: true }); fs.writeFileSync(path.join(v, 'a.mp4'), Buffer.alloc(bytes, 7));
  const o = { f, base, t: new Date('2026-12-27T10:00:00Z'), chave: 'chave-boa', ocupados: new Set(), marcados: [] };
  o.serie = { videoDe: a => /video\/(v\d+)\//.exec(a)?.[1] ?? null, ocupado: x => o.ocupados.has(x), marcar: (x, q) => o.marcados.push([x, q]) };
  o.abrir = () => new Posts({ pasta: path.join(base, 'dados'), api: new Api({ chave: () => o.chave, api: f.url, uploads: `${f.url}/uploads`, ...(umPedido ? { umPedido, parte } : {}) }), pastas: () => [path.join(base, 'video')], serie: o.serie, agora: () => new Date(o.t) });
  o.p = o.abrir(); o.video = listarVideos([path.join(base, 'video')])[0].id;
  o.pedido = (m = {}) => ({ video: o.video, redes: ['instagram', 'x', 'youtube'], quando: '2026-12-28T15:00:00Z', titulo: 'Título', textos: { instagram: 'Legenda', x: 'Curto', youtube: 'Descrição' }, canais: { instagram: 'ci', x: 'cx', youtube: 'cy' }, ...m });
  o.publicados = () => JSON.parse(fs.readFileSync(path.join(base, 'dados/publicados.json'), 'utf8')); return o;
}
const estados = i => Object.fromEntries(Object.entries(i.redes).map(([k, r]) => [k, r.estado]));

test('as três redes: um envio só, os dados de cada rede, e depois publicado com link', async t => {
  const o = await novo(t), i = o.p.preparar(o.pedido()); assert.equal(o.f.pedidos, 0, 'preparar não fala com o Buffer'); await o.p.programar(i.id);
  assert.deepEqual(estados(i), { instagram: 'programado', x: 'programado', youtube: 'programado' }); assert.equal(o.f.envios.length, 1); assert.deepEqual(o.f.meta, { filename: 'a.mp4', organizationId: 'o1' });
  const de = c => o.f.posts.find(p => p.channelId === c).input; for (const c of ['ci', 'cx', 'cy']) { assert.equal(de(c).mode, 'customScheduled'); assert.equal(de(c).schedulingType, 'automatic'); assert.equal(de(c).dueAt, '2026-12-28T15:00:00.000Z'); assert.deepEqual(de(c).assets, [{ video: { id: o.f.envios[0] } }]); }
  assert.deepEqual(de('ci').metadata, { instagram: { type: 'reel', shouldShareToFeed: true } }); assert.equal(de('cy').metadata.youtube.title, 'Título'); assert.equal(de('cx').metadata, undefined);
  assert.deepEqual(o.marcados, [['v191', '2026-12-28T15:00:00.000Z']]); assert.deepEqual(o.publicados().posts, {}); assert.deepEqual(o.publicados().youtube, ['v191']);
  assert.deepEqual(Object.keys(o.publicados().programados).sort(), [i.redes.instagram.post, i.redes.x.post, i.redes.youtube.post].sort()); assert.deepEqual(o.publicados().programados[i.redes.youtube.post], { rede: 'youtube', quando: '2026-12-28T15:00:00.000Z' }, 'o Foco lê o que está programado para sair');
  await assert.rejects(o.p.programar(i.id), /já foram programadas/); assert.throws(() => o.p.remover(i.id), /Cancele-o lá/);
  assert.equal(await o.p.conferir(), 0, 'antes da hora não pergunta'); o.t = new Date('2026-12-28T15:05:00Z');
  Object.assign(o.f.posts[0], { status: 'sent', sentAt: '2026-12-28T15:01:00Z', externalLink: 'https://instagram.test/1' }); Object.assign(o.f.posts[1], { status: 'error', error: { message: 'vídeo longo' } }); Object.assign(o.f.posts[2], { status: 'sent', sentAt: '2026-12-28T15:02:00Z', externalLink: 'javascript:alert(1)' });
  await o.p.conferir(); assert.deepEqual(estados(i), { instagram: 'publicado', x: 'erro', youtube: 'publicado' }); assert.equal(i.redes.instagram.link, 'https://instagram.test/1'); assert.equal(i.redes.youtube.link, null); assert.match(i.redes.x.erro, /vídeo longo/);
  assert.deepEqual(Object.values(o.publicados().posts), [{ rede: 'instagram', em: '2026-12-28T15:01:00Z' }, { rede: 'youtube', em: '2026-12-28T15:02:00Z' }]);
  assert.deepEqual(o.publicados().programados, {}, 'o que saiu ou deu erro deixa de estar por sair');
});
test('falha em uma rede: tentar de novo refaz só ela, sem reenviar o vídeo', async t => {
  const o = await novo(t), i = o.p.preparar(o.pedido()); o.f.modo.cx = 'recusa'; await o.p.programar(i.id); assert.deepEqual(estados(i), { instagram: 'programado', x: 'erro', youtube: 'programado' }); assert.match(i.redes.x.erro, /longo demais/);
  o.p.editar(i.id, o.pedido({ redes: ['x'], textos: { x: 'Mais curto' }, quando: '2026-12-29T15:00:00Z' })); assert.equal(i.textos.instagram, 'Legenda'); assert.equal(i.redes.instagram.quando, '2026-12-28T15:00:00.000Z');
  o.f.modo = {}; await o.p.programar(i.id); assert.equal(o.f.posts.length, 3); assert.equal(o.f.envios.length, 1); assert.equal(o.f.posts[2].text, 'Mais curto');
});
test('resposta perdida: procura no Buffer antes de repetir, mesmo depois de reabrir', async t => {
  const o = await novo(t), id = o.p.preparar(o.pedido()).id; o.f.modo.cx = 'perdida'; o.f.modo.cy = 'some'; await o.p.programar(id); assert.deepEqual(estados(o.p.item(id)), { instagram: 'programado', x: 'duvida', youtube: 'duvida' });
  assert.throws(() => o.p.remover(id)); o.f.modo = {}; o.p = o.abrir(); await o.p.programar(id);
  assert.deepEqual(estados(o.p.item(id)), { instagram: 'programado', x: 'programado', youtube: 'programado' }); for (const c of ['ci', 'cx', 'cy']) assert.equal(o.f.posts.filter(p => p.channelId === c).length, 1, c);
});
test('queda no meio da criação (estado "criando") também procura antes', async t => {
  const o = await novo(t), i = o.p.preparar(o.pedido({ redes: ['x'] })); await o.p.programar(i.id); i.redes.x.estado = 'criando'; delete i.redes.x.post; o.p.gravar(); o.p = o.abrir(); await o.p.programar(i.id); assert.equal(o.f.posts.length, 1);
});
test('a conta é sempre escolhida; conta pessoal do Instagram e conta desconectada não passam', async t => {
  const o = await novo(t), tenta = async (m, re) => { const i = o.p.preparar(o.pedido(m)); await assert.rejects(o.p.programar(i.id), re); };
  await tenta({ redes: ['youtube'], canais: {} }, /escolha a conta/); await tenta({ canais: { instagram: 'cp', x: 'cx', youtube: 'cy' } }, /conta pessoal/); await tenta({ redes: ['x'], canais: { x: 'cy' } }, /não está mais/);
  o.f.canais[2].isDisconnected = true; await tenta({ redes: ['x'] }, /desconectou/); assert.equal(o.f.envios.length + o.f.criados, 0);
});
test('chave ruim, limite de pedidos, falta de permissão e fila cheia: frase clara, sem a chave', async t => {
  const o = await novo(t), i = o.p.preparar(o.pedido()); const erro = async () => { try { await o.p.programar(i.id); } catch (e) { return e.message; } };
  o.chave = 'chave-ruim'; const m = await erro(); assert.match(m, /recusou a chave/); assert.ok(!m.includes('chave-ruim')); o.chave = ''; assert.match(await erro(), /Falta a chave/); o.chave = 'chave-boa';
  o.f.modo.limite = true; assert.match(await erro(), /2 min/); o.f.modo = { semPermissao: true }; assert.match(await erro(), /assets:write/); assert.equal(o.f.criados, 0);
  o.f.modo = { cx: 'cheio' }; await o.p.programar(i.id); assert.deepEqual(estados(i), { instagram: 'programado', x: 'espera', youtube: 'programado' }); assert.equal(i.redes.x.erro, undefined);
});
test('arquivo grande vai em partes, continua depois de uma queda e não segue para outro endereço', async t => {
  const o = await novo(t, { bytes: 1050, umPedido: 500, parte: 200 }), i = o.p.preparar(o.pedido({ redes: ['x'] })); o.f.modo.cairParte = true; await o.p.programar(i.id); assert.equal(o.f.partes, 5); assert.equal(o.f.envios.length, 1); assert.equal(i.redes.x.estado, 'programado');
  const j = o.p.preparar(o.pedido({ redes: ['x'] })); o.f.modo.outroLugar = true; await assert.rejects(o.p.programar(j.id), /endereço inesperado/);
});
test('vídeo da série já na agenda não vai de novo ao YouTube', async t => {
  const o = await novo(t); o.ocupados.add('v191'); const i = o.p.preparar(o.pedido()); await assert.rejects(o.p.programar(i.id), /v191 já está/); assert.equal(o.f.envios.length, 0);
  o.p.editar(i.id, o.pedido({ redes: ['instagram', 'x'] })); await o.p.programar(i.id); assert.deepEqual(o.marcados, []); assert.deepEqual(o.publicados().youtube, []);
});
test('limites de texto, título, hora e pedidos inválidos', async t => {
  const o = await novo(t); assert.equal(tamanho('x', 'oi 😀 https://exemplo.com/um/endereco/bem/longo'), 29); assert.equal(tamanho('x', 'ação…'), 6); assert.equal(tamanho('instagram', 'a\nb'), 4);
  const p = m => o.p.problemas(o.p.preparar(o.pedido(m))).join(' '); assert.equal(p({}), ''); assert.match(p({ textos: { x: 'a'.repeat(281) } }), /281/); assert.match(p({ titulo: '' }), /falta o título/); assert.match(p({ titulo: 'a<b' }), /</); assert.match(p({ quando: '2026-12-27T10:01:00Z' }), /2 minutos/);
  assert.throws(() => o.p.preparar(o.pedido({ video: '../../etc/passwd' })), /Não achei/); assert.throws(() => o.p.preparar(o.pedido({ redes: ['constructor'] })), /rede/); assert.throws(() => o.p.item('__proto__'), /Não achei/); assert.equal(fs.statSync(path.join(o.base, 'dados/estado.json')).mode & 0o777, 0o600);
});
test('TikTok: legenda, avisos e publicado; os avisos só valem quando marcados', async t => {
  const o = await novo(t), m = x => o.pedido({ redes: ['tiktok'], textos: { tiktok: 'Legenda' }, canais: { tiktok: 'ct' }, titulo: '', ...x }), meta = () => o.f.posts.at(-1).input.metadata;
  const i = o.p.preparar(m({ tiktok: { ia: 'sim', proprio: true } })); o.p.editar(i.id, m({ tiktok: { proprio: true } })); await o.p.programar(i.id); assert.equal(i.redes.tiktok.estado, 'programado'); assert.deepEqual(meta(), { tiktok: { isAiGenerated: false, isBrandOrganic: true } });
  await o.p.programar(o.p.preparar(m()).id); assert.deepEqual(meta(), { tiktok: { isAiGenerated: false, isBrandOrganic: false } }); await o.p.programar(o.p.preparar(m({ tiktok: { ia: true } })).id); assert.equal(meta().tiktok.isAiGenerated, true);
  assert.match(o.p.problemas(o.p.preparar(m({ textos: { tiktok: 'a'.repeat(2201) } }))).join(), /TikTok: a legenda tem 2201/); await assert.rejects(o.p.programar(o.p.preparar(m({ canais: {} })).id), /TikTok: escolha a conta/);
  o.t = new Date('2026-12-28T15:05:00Z'); Object.assign(o.f.posts[0], { status: 'sent', sentAt: '2026-12-28T15:01:00Z' }); await o.p.conferir(); assert.deepEqual(Object.values(o.publicados().posts), [{ rede: 'tiktok', em: '2026-12-28T15:01:00Z' }]);
});
test('post apagado no Buffer vira erro; o falso "não está mais" da 0.2.0 se corrige ao reabrir', async t => {
  const o = await novo(t), i = o.p.preparar(o.pedido({ redes: ['instagram', 'x'] })); await o.p.programar(i.id); o.t = new Date('2026-12-28T15:05:00Z');
  Object.assign(o.f.posts[0], { status: 'sent', sentAt: '2026-12-28T15:01:00Z' }); o.f.posts.splice(1, 1); await o.p.conferir(); assert.deepEqual(estados(i), { instagram: 'publicado', x: 'erro' }); assert.match(i.redes.x.erro, /não está mais/);
  Object.assign(i.redes.instagram, { estado: 'erro', erro: 'O post não está mais no Buffer.' }); o.p.gravar(); o.p = o.abrir(); await o.p.conferir();
  assert.deepEqual(estados(o.p.item(i.id)), { instagram: 'publicado', x: 'erro' }); assert.equal(o.p.item(i.id).redes.instagram.erro, undefined); assert.equal(o.f.criados, 2, 'conferir nunca cria post');
});
test('YouTube com limite por dia: só ele vai para a próxima vaga; as outras redes saem na hora', async t => {
  const o = await novo(t); o.f.limites.cy = 1; const um = async m => { const i = o.p.preparar(o.pedido(m)); await o.p.programar(i.id); return i; }, yt = i => i.redes.youtube.quando;
  const a = await um(), b = await um(), c = await um(); assert.equal(yt(a), '2026-12-28T15:00:00.000Z'); assert.equal(a.redes.youtube.limite, undefined); assert.equal(yt(b), '2026-12-29T15:10:00.000Z'); assert.equal(b.redes.youtube.limite, 1); assert.equal(yt(c), '2026-12-30T15:20:00.000Z');
  for (const i of [a, b, c]) { assert.deepEqual(estados(i), { instagram: 'programado', x: 'programado', youtube: 'programado' }); assert.equal(i.redes.instagram.quando, '2026-12-28T15:00:00.000Z'); } assert.equal(o.marcados.at(-1)[1], '2026-12-30T15:20:00.000Z', 'a agenda da série leva a data real');
  assert.equal(yt(await um({ quando: '2027-01-05T12:00:00Z' })), '2027-01-05T12:00:00.000Z', 'dia livre não muda');
  assert.equal(o.f.criados, 12, 'nenhuma tentativa recusada');
});
test('YouTube: post feito direto na rede não ocupa a vaga; sem a consulta do limite, a recusa passa para o dia seguinte', async t => {
  const o = await novo(t); o.f.limites.cy = 1; o.f.posts.push({ id: 'n1', via: 'network', input: {}, channelId: 'cy', text: 'z', status: 'sent', dueAt: '2026-12-28T14:00:00Z', sentAt: '2026-12-28T14:00:00Z' });
  const i = o.p.preparar(o.pedido({ redes: ['youtube'] })); await o.p.programar(i.id); assert.equal(i.redes.youtube.quando, '2026-12-28T15:00:00.000Z');
  o.f.modo.semLimite = true; const j = o.p.preparar(o.pedido({ redes: ['youtube'] })); await o.p.programar(j.id); assert.equal(j.redes.youtube.estado, 'programado'); assert.equal(j.redes.youtube.quando, '2026-12-30T15:00:00.000Z'); assert.equal(j.redes.youtube.erro, undefined);
});
test('YouTube recusado antes, com a hora já passada: tentar de novo acha a vaga e não repete as outras', async t => {
  const o = await novo(t); o.f.limites.cy = 1; const a = o.p.preparar(o.pedido()); await o.p.programar(a.id); const b = o.p.preparar(o.pedido({ quando: '2026-12-28T20:00:00Z' })); await o.p.programar(b.id);
  o.f.posts = o.f.posts.filter(p => p.id !== b.redes.youtube.post); b.redes.youtube = { estado: 'erro', quando: b.quando, erro: 'limite' }; o.t = new Date('2026-12-28T21:00:00Z'); const n = o.f.posts.length;
  await o.p.programar(b.id); assert.equal(b.redes.youtube.estado, 'programado'); assert.equal(b.redes.youtube.quando, '2026-12-29T15:10:00.000Z'); assert.equal(o.f.posts.length, n + 1);
  const c = o.p.preparar(o.pedido({ redes: ['youtube'], quando: '2026-12-28T20:00:00Z' })); await assert.rejects(o.p.programar(c.id), /2 minutos/, 'post novo no passado continua recusado');
});
test('fila cheia: espera, não gasta envio nem pedidos, e entra sozinho pela data quando um post sai', async t => {
  const o = await novo(t), so = quando => o.p.preparar(o.pedido({ redes: ['x'], quando })), no = await so('2026-12-28T15:00:00Z'); await o.p.programar(no.id);
  o.f.modo.cx = 'cheio'; const a = so('2026-12-30T15:00:00Z'), c = so('2027-01-02T15:00:00Z'), b = so('2026-12-31T15:00:00Z'); for (const i of [a, c, b]) await o.p.programar(i.id);
  assert.deepEqual([a, b, c].map(i => i.redes.x.estado), ['espera', 'espera', 'espera']); assert.equal(o.f.envios.length, 2, 'quem entra atrás não envia o vídeo');
  const n = o.f.pedidos; assert.equal(await o.p.avancar(), 0); assert.equal(o.f.pedidos, n, 'antes da hora não fala com o Buffer');
  o.p = o.abrir(); o.t = new Date('2026-12-28T15:05:00Z'); Object.assign(o.f.posts[0], { status: 'sent', sentAt: '2026-12-28T15:01:00Z' }); await o.p.conferir();
  o.f.modo = { cx: 'umaVaga' }; assert.equal(await o.p.avancar(), 1); const e = i => o.p.item(i.id).redes.x.estado; assert.deepEqual([a, b, c].map(e), ['programado', 'espera', 'espera']);
  assert.equal(o.f.posts.at(-1).dueAt, '2026-12-30T15:00:00.000Z'); assert.equal(o.f.posts.length, 2);
  o.f.modo = {}; assert.equal(await o.p.avancar(), 0); o.t = new Date('2026-12-28T22:00:00Z'); assert.equal(await o.p.avancar(), 2, 'vaga aberta à mão no Buffer'); assert.equal(o.f.posts.length, 4);
});
test('na espera dá para editar e tirar; hora passada vira erro e não trava os de trás; Buffer fora do ar não perde a vez', async t => {
  const o = await novo(t), so = quando => o.p.preparar(o.pedido({ redes: ['x'], quando })); o.f.modo.cx = 'cheio'; const a = so('2026-12-28T15:00:00Z'), b = so('2026-12-31T15:00:00Z'), c = so('2027-01-02T15:00:00Z'); for (const i of [a, b, c]) await o.p.programar(i.id);
  o.p.editar(b.id, o.pedido({ redes: ['x'], quando: '2026-12-31T15:00:00Z', textos: { x: 'Texto novo' } })); assert.equal(b.redes.x.estado, 'espera'); o.p.remover(c.id);
  o.t = new Date('2026-12-28T16:00:00Z'); o.f.modo = { limite: true }; await o.p.avancar(); assert.deepEqual([a, b].map(i => i.redes.x.estado), ['espera', 'espera']);
  o.t = new Date('2026-12-28T18:00:00Z'); o.f.modo = {}; assert.equal(await o.p.avancar(), 1); assert.match(a.redes.x.erro, /2 minutos/); assert.equal(b.redes.x.estado, 'programado'); assert.equal(o.f.posts[0].text, 'Texto novo');
});
test('ao abrir, a fila cheia que a versão antiga gravou como erro passa a esperar; outra recusa continua erro', async t => {
  const o = await novo(t), i = o.p.preparar(o.pedido()), r = (canal, erro) => ({ estado: 'erro', canal, conta: 'x', org: 'o1', erro });
  i.redes = { instagram: r('ci', 'Buffer: Vídeo longo demais'), x: r('cx', 'A fila do seu plano no Buffer está cheia. Tente de novo quando um post sair.'), youtube: r('cy', 'Buffer: You have already scheduled the maximum number of posts YouTube allows in a day (0). Please') }; o.p.gravar(); o.p = o.abrir();
  assert.deepEqual(estados(o.p.item(i.id)), { instagram: 'erro', x: 'espera', youtube: 'espera' }); assert.equal(await o.p.avancar(), 2); assert.deepEqual(estados(o.p.item(i.id)), { instagram: 'erro', x: 'programado', youtube: 'programado' });
});
