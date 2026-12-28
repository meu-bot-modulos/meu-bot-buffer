// O pedido ao módulo Títulos, com um Títulos de mentira.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
import { Titulos, hashtags, semCapitulos } from '../buffer/titulos.mjs';

test('a descrição do Short: sem capítulos e com até três hashtags', () => {
  assert.equal(semCapitulos('Texto.\n\n0:00 A\n0:12 B\n1:01:40 C\n\nInscreva-se'), 'Texto.\n\nInscreva-se'); assert.equal(semCapitulos('0:00 A\n0:12 B\n0:30 C'), '');
  for (const t of ['Às 0:00 começa.\nE depois?', 'Agenda:\n9:00 café\n10:00 aula\n11:00 fim', '0:00 só um']) assert.equal(semCapitulos(t), t, 'o que não é capítulo fica');
  assert.equal(hashtags(['como criar vídeos com agentes de IA', 'pão de queijo', '2026', 'Claude Code', 'claude code', 'IA', 'x']), '#ClaudeCode #IA #X'); assert.equal(hashtags(['pão de queijo', 'como fazer pão de queijo']), '#PãoDeQueijo'); assert.equal(hashtags([]), '');
});
test('manda o vídeo uma vez, reaproveita a transcrição e só repete quando pedem', async t => {
  const b = fs.mkdtempSync(path.join(os.tmpdir(), 'buffer-tit-')), arquivo = path.join(b, 'v.mp4'); fs.writeFileSync(arquivo, 'conteudo'); fs.writeFileSync(path.join(b, 'pagina.token'), 'tok\n');
  const v = { id: 'v1', nome: 'Meu vídeo.mp4', arquivo, bytes: 8 }, itens = [{ id: 'outro', nome: 'a.mov', bytes: 8, estado: 'pronto' }], posts = []; let status = 200;
  const s = http.createServer((q, r) => { let c = ''; q.on('data', d => { c += d; }).on('end', () => {
    assert.equal(q.headers.authorization, 'Bearer tok'); assert.equal(q.headers.origin, undefined);
    if (q.method === 'POST') { posts.push([q.url, c]); if (status === 200 && q.url.startsWith('/api/receber')) itens.push({ id: 'x', nome: 'Meu video.mp4', bytes: c.length, estado: 'ouvindo', estilo: 'neutro', andamento: .4 }); }
    r.writeHead(status); r.end(JSON.stringify(q.method === 'GET' ? { itens } : status === 200 ? { ok: true } : { erro: 'Já há cinco vídeos na fila.' })); }); });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok)); t.after(() => { s.close(); fs.rmSync(b, { recursive: true, force: true }); });
  const T = new Titulos({ pasta: b, porta: s.address().port });
  assert.equal(T.ligado(), false); fs.writeFileSync(path.join(b, 'ligado'), ''); assert.equal(T.ligado(), true);
  assert.equal(await T.estado(v), null, 'mesmo tamanho com outra extensão não é o mesmo vídeo');
  await assert.rejects(T.escrever(v, 'constructor'), /estilo/); assert.equal(posts.length, 0);
  status = 403; await assert.rejects(T.escrever(v, 'neutro'), /antigo/); status = 200; posts.length = 0;
  await T.escrever(v, 'neutro'); assert.match(posts[0][0], /^\/api\/receber\?nome=Meu\+v%C3%ADdeo\.mp4&estilo=neutro$/); assert.equal(posts[0][1], 'conteudo');
  assert.deepEqual(await T.estado(v), { estado: 'ouvindo', estilo: 'neutro', andamento: .4 }); await T.escrever(v, 'educativo'); assert.equal(posts.length, 1, 'em andamento não repete');
  Object.assign(itens[1], { estado: 'pronto', temFala: true, textos: { titulos: ['a', 'b', 'c'], descricao: 'd', tags: ['x'] } });
  assert.deepEqual((await T.escrever(v, 'neutro')).textos, { titulos: ['a', 'b', 'c'], descricao: 'd\n\n#X', avisos: [] }); assert.equal(posts.length, 1, 'pronto no mesmo estilo volta na hora');
  await T.escrever(v, 'neutro', true); await T.escrever(v, 'educativo'); assert.deepEqual(posts.slice(1), [['/api/escrever', '{"id":"x","estilo":"neutro"}'], ['/api/escrever', '{"id":"x","estilo":"educativo"}']]);
  Object.assign(itens[1], { estado: 'erro', erro: 'Este vídeo não tem som.' }); assert.equal((await T.estado(v)).erro, 'Este vídeo não tem som.');
  s.closeAllConnections(); await new Promise(ok => s.close(ok)); await assert.rejects(T.estado(v), /não respondeu/);
});
