import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Api } from '../buffer/api.mjs'; import { Chaves } from '../buffer/chaves.mjs'; import { Posts, listarVideos, tamanho } from '../buffer/posts.mjs'; import { bufferFalso } from './buffer-falso.mjs';
async function novo(t) {
  const f = await bufferFalso(); t.after(f.fechar); const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'chaves-'))), v = path.join(base, 'v'); fs.mkdirSync(v); fs.writeFileSync(path.join(v, 'a.mp4'), 'video');
  const o = { f, principal: 'chave-boa', arq: path.join(base, 'buffer.chaves.json'), t: new Date('2026-12-27T10:00:00Z') };
  o.abrir = () => { o.c = new Chaves({ arquivo: o.arq, principal: () => o.principal, criar: chave => new Api({ chave, api: f.url, uploads: `${f.url}/uploads` }) }); o.p = new Posts({ pasta: path.join(base, 'dados'), api: o.c, pastas: () => [v], serie: { videoDe: () => null, ocupado: () => false, marcar() {} }, agora: () => new Date(o.t) }); };
  o.abrir(); o.preparar = (m = {}) => o.p.preparar({ video: listarVideos([v])[0].id, redes: ['instagram', 'x'], quando: '2026-12-28T15:00:00Z', titulo: '', textos: { instagram: 'Legenda', x: 'Curto' }, canais: { instagram: 'ci', x: 'cx2' }, ...m }); return o;
}
const estados = i => Object.fromEntries(Object.entries(i.redes).map(([k, r]) => [k, r.estado]));

test('um clique programa o mesmo vídeo nos dois Buffers, cada rede com a sua chave, e confere os dois', async t => {
  const o = await novo(t), r = await o.c.adicionar(' chave-dois\n'); assert.equal(r.contas[0], 'X do outro Buffer'); assert.equal(fs.statSync(o.arq).mode & 0o777, 0o600);
  assert.deepEqual((await o.c.canais()).filter(c => c.servico === 'twitter').map(c => [c.id, c.chave]), [['cx', 'principal'], ['cx2', r.id]]);
  const i = o.preparar(); await o.p.programar(i.id); assert.deepEqual(estados(i), { instagram: 'programado', x: 'programado' }); assert.equal(o.f.envios.length, 2, 'um envio por Buffer');
  assert.throws(() => o.c.remover(r.id, o.p.pendentes()), /post programado/);
  o.abrir(); o.t = new Date('2026-12-28T15:05:00Z'); for (const p of o.f.posts) Object.assign(p, { status: 'sent', sentAt: '2026-12-28T15:01:00Z' }); await o.p.conferir();
  assert.deepEqual(estados(o.p.item(i.id)), { instagram: 'publicado', x: 'publicado' }); o.c.remover(r.id, o.p.pendentes()); assert.equal((await o.c.canais()).length, 5);
});
test('chave repetida, do mesmo Buffer, ruim ou vazia não entra, e a chave não aparece no erro', async t => {
  const o = await novo(t); await o.c.adicionar('chave-dois'); for (const [k, re] of [['chave-dois', /já está/], ['chave-boa', /já está/], ['', /Cole/], ['chave-ruim', /recusou/], ['com espaço', /inválidos/]]) await assert.rejects(o.c.adicionar(k), e => re.test(e.message) && !(k && e.message.includes(k)));
  assert.equal(o.c.extras().length, 1); fs.writeFileSync(o.arq, '{'); await assert.rejects(o.c.adicionar('chave-dois'), /Não consegui ler/); assert.equal(fs.readFileSync(o.arq, 'utf8'), '{');
});
test('uma chave que deixa de valer não para a outra, e o motivo é a chave', async t => {
  const o = await novo(t); await o.c.adicionar('chave-dois'); const i = o.preparar(); await o.p.programar(i.id); const j = o.preparar();
  o.f.outro.chave = 'trocada'; const l = await o.c.canais(); assert.equal(l.length, 5); assert.match(l.falhas[0].erro, /X do outro Buffer.*recusou/);
  await assert.rejects(o.p.programar(j.id), /^Error: X: Chave de X do outro Buffer.*recusou/); assert.equal(o.f.posts.length, 2);
  await o.p.programar(o.preparar({ redes: ['instagram'] }).id); assert.equal(o.f.posts.length, 3);
  o.t = new Date('2026-12-28T15:05:00Z'); for (const p of o.f.posts) Object.assign(p, { status: 'sent', sentAt: '2026-12-28T15:01:00Z' }); await assert.rejects(o.p.conferir(), /recusou/);
  assert.deepEqual(estados(i), { instagram: 'publicado', x: 'programado' }, 'sem a chave não dá para dizer que sumiu');
});
test('resposta perdida no segundo Buffer: procura lá, com a chave certa', async t => {
  const o = await novo(t); await o.c.adicionar('chave-dois'); const i = o.preparar(); o.f.modo.cx2 = 'perdida'; await o.p.programar(i.id); assert.equal(i.redes.x.estado, 'duvida'); o.f.modo = {}; o.abrir(); await o.p.programar(i.id); assert.equal(o.f.posts.length, 2);
});
test('trocar a chave principal por outro Buffer não faz post antigo parecer apagado', async t => {
  const o = await novo(t), i = o.preparar({ redes: ['instagram'] }); await o.p.programar(i.id); o.principal = 'chave-dois'; o.t = new Date('2026-12-28T15:05:00Z'); await assert.rejects(o.p.conferir(), /não está mais no módulo/); assert.equal(i.redes.instagram.estado, 'programado');
});
test('seis redes em dois Buffers com um clique; LinkedIn e Substack com os limites deles', async t => {
  const o = await novo(t); await o.c.adicionar('chave-dois'); const redes = ['instagram', 'x', 'youtube', 'tiktok', 'linkedin', 'substack'], canais = { instagram: 'ci', x: 'cx2', youtube: 'cy', tiktok: 'ct', linkedin: 'cl2', substack: 'cs2' };
  const i = o.preparar({ redes, canais, titulo: 'Título', textos: Object.fromEntries(redes.map(r => [r, `Texto ${r}`])) }); assert.deepEqual(o.p.problemas(i), []); await o.p.programar(i.id);
  assert.deepEqual(new Set(Object.values(estados(i))), new Set(['programado'])); assert.equal(o.f.posts.length, 6); assert.equal(o.f.envios.length, 2);
  for (const c of ['cl2', 'cs2']) { const p = o.f.posts.find(x => x.channelId === c).input; assert.equal(p.metadata, undefined); assert.equal(p.assets.length, 1); }
  assert.equal(tamanho('linkedin', 'oi https://exemplo.com/um/endereco/bem/longo'), 27); const p = (r, n) => o.p.problemas(o.preparar({ redes: [r], textos: { [r]: 'a'.repeat(n) } })).join();
  assert.equal(p('linkedin', 3000), ''); assert.match(p('linkedin', 3001), /LinkedIn.*3001/); assert.equal(p('substack', 10000), ''); assert.match(p('substack', 10001), /Substack.*10001/);
});
