// Buffer: a "pagina" do módulo buffer (contrato do modulos.json do meu-bot), só em 127.0.0.1.
//   pelo meu-bot: o instalar.sh sobe com MODULO_PAGINA_TOKEN, MODULO_ENV, MODULO_OPCOES e PORTA
//   sozinho:      node buffer/server.mjs   →  http://127.0.0.1:8890
// Programar só pela página: exige o cookie dela e a origem dela. Quem usa o token direto (a linha de comando) só prepara.
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process'; import { pipeline } from 'node:stream/promises'; import { Transform } from 'node:stream'; import { fileURLToPath } from 'node:url';
import { Api } from './api.mjs'; import { Chaves } from './chaves.mjs'; import { aprontar } from './video.mjs'; import { Posts, casa, listarVideos } from './posts.mjs'; import { Titulos } from './titulos.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url)), UI = path.join(AQUI, 'ui');
const PORTA = Number(process.env.PORTA || 8890), CASA = os.homedir();
const OPCOES = process.env.MODULO_OPCOES || path.join(CASA, '.local/share/meu-bot/modulos/buffer/opcoes.json');
const ENV = process.env.MODULO_ENV || path.join(CASA, '.config/meu-bot/modulos/buffer.env'), TOKEN_ARQ = process.env.MODULO_PAGINA_TOKEN || '';
const log = (...a) => console.log(new Date().toLocaleTimeString('pt-BR'), ...a);

const opcao = (k, d) => { try { const v = JSON.parse(fs.readFileSync(OPCOES, 'utf8'))[k]; return v === undefined || v === '' ? d : String(v); } catch { return d; } };
const DADOS = process.env.BUFFER_DIR || path.join(CASA, '.local/share/meu-bot-buffer'), RECEBIDOS = path.join(DADOS, 'recebidos');
const pastas = () => [RECEBIDOS, ...opcao('PASTAS', '~/Desktop/vídeos/flovatar/entregas/3-videos').split(';').map(s => s.trim()).filter(Boolean)];
const chave = () => { try { return /^BUFFER_API_KEY=(.*)$/m.exec(fs.readFileSync(ENV, 'utf8'))?.[1].trim() || ''; } catch { return ''; } };
// A agenda do YouTube da série: só vale para <SERIE_DIR>/video/vN, porque outras séries também numeram os vídeos com v.
const serieDir = () => casa(opcao('SERIE_DIR', '~/Desktop/vídeos')), motor = () => path.join(serieDir(), 'motor');
const serie = {
  videoDe(arquivo) { let r; try { r = fs.realpathSync(path.join(serieDir(), 'video')); } catch { return null; } return /^(v\d+)\//.exec(path.relative(r, arquivo))?.[1] ?? null; },
  ocupado(v) { const f = path.join(motor(), 'serie/postados.json'); if (!fs.existsSync(f)) return false; return ['programado', 'publicado'].includes(JSON.parse(fs.readFileSync(f, 'utf8'))[v]?.estado); },
  marcar(v, iso) {
    const r = spawnSync(process.execPath, [path.join(motor(), 'video-biblia/serie.mjs'), 'postado', v, iso], { encoding: 'utf8', timeout: 20_000 });
    if (r.status !== 0) throw new Error((r.stderr || 'o comando da série falhou').trim().slice(0, 200));
  },
};
const api = new Chaves({ arquivo: ENV.replace(/(\.env)?$/, '.chaves.json'), principal: chave, criar: chave => new Api({ chave, ...(process.env.BUFFER_API_TESTE ? { api: process.env.BUFFER_API_TESTE, uploads: `${process.env.BUFFER_API_TESTE}/uploads` } : {}) }) });
const titulos = new Titulos(), videoDe = id => { const v = listarVideos(pastas()).find(x => x.id === id); if (!v) throw new Error('Não achei o vídeo nas pastas do módulo.'); return v; };
const posts = new Posts({ pasta: DADOS, api, pastas, serie, aprontar });

// Cópia de vídeo que ficou de um envio interrompido.
for (const d of fs.readdirSync(posts.pasta)) if (/^envio-\w{6}$/.test(d)) fs.rmSync(path.join(posts.pasta, d), { recursive: true, force: true });
// Vídeos enviados pela página: a máquina do módulo pode não ser a do computador da pessoa. A cópia daqui sai 7 dias depois
// de publicada, ou de recebida sem uso; o original está com a pessoa.
const MAX_VIDEO = 1024 ** 3;
async function receber(req, nome) {
  const limpo = path.basename(String(nome || '')).replace(/[^\p{L}\p{N} ._()-]/gu, '_').replace(/^\.+/, '').slice(-120);
  if (!/^.+\.(mp4|mov|m4v|webm)$/i.test(limpo)) throw new Error('Envie um vídeo MP4, MOV, M4V ou WebM.');
  const total = Number(req.headers['content-length'] || NaN); if (total > MAX_VIDEO) throw new Error('O vídeo passa de 1 GB, o limite do Buffer.');
  const dir = path.join(RECEBIDOS, crypto.randomBytes(6).toString('hex')), parte = path.join(dir, '.parte'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); let n = 0;
  try {
    await pipeline(req, new Transform({ transform(b, _, ok) { n += b.length; ok(n > MAX_VIDEO ? new Error('O vídeo passa de 1 GB, o limite do Buffer.') : null, b); } }), fs.createWriteStream(parte, { mode: 0o600 }));
    if (!n || (total && n !== total)) throw new Error('O envio parou no meio. Tente de novo.');
    fs.renameSync(parte, path.join(dir, limpo));
  } catch (e) { fs.rmSync(dir, { recursive: true, force: true }); throw e; }
  return listarVideos([RECEBIDOS]).find(v => v.arquivo === path.join(fs.realpathSync(dir), limpo)).id;
}
function faxina() {
  const antigo = Date.now() - 7 * 86400_000, emUso = new Set(posts.lista().filter(i => Object.values(i.redes).some(r => r.estado !== 'publicado' || +new Date(r.em) > antigo)).map(i => i.video));
  for (const v of listarVideos([RECEBIDOS], Infinity)) if (v.em < antigo && !emUso.has(v.id)) fs.rmSync(path.dirname(v.arquivo), { recursive: true, force: true });
}
let contas = null, falha = {};
async function lerContas(fresco) { const k = api.marca(); if (fresco || !contas || contas.k !== k || contas.l.falhas.length || Date.now() - contas.em > 60_000) contas = { k, em: Date.now(), l: await api.canais() }; return contas.l; }
/** As chaves para a página: de quais contas é cada uma, sem a chave. */
const listarChaves = (l, falhas) => { try { return api.todas().map(k => { const c = l.filter(x => x.chave === k.id).map(x => x.nome); return { id: k.id, contas: c.length ? c : k.contas || [], erro: falhas.some(f => f.id === k.id) }; }); } catch { return []; } };

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'";
const json = (res, s, o) => { res.writeHead(s, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(o)); };
const corpo = req => new Promise(ok => { const b = []; let n = 0; req.on('data', d => { n += d.length; if (n > 1e5) req.destroy(); else b.push(d); }); req.on('end', () => { try { ok(JSON.parse(Buffer.concat(b).toString('utf8') || '{}')); } catch { ok(null); } }); req.on('error', () => ok(null)); });
const tokenAtual = () => { try { return fs.readFileSync(TOKEN_ARQ, 'utf8').trim() || null; } catch { return null; } };
const igual = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieDe = req => { for (const p of String(req.headers.cookie || '').split(';')) { const [k, ...v] = p.trim().split('='); if (k === 'modulo') return v.join('='); } return null; };

function mandarVideo(req, res, v) {
  const t = fs.statSync(v.arquivo).size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); let a = 0, z = t - 1;
  if (m && (m[1] || m[2])) { if (m[1]) { a = Number(m[1]); if (m[2]) z = Math.min(z, Number(m[2])); } else a = Math.max(0, t - Number(m[2])); if (a > z) { res.writeHead(416, { 'content-range': `bytes */${t}` }); return res.end(); } }
  res.writeHead(m ? 206 : 200, { 'content-type': TIPOS[path.extname(v.nome).toLowerCase()], 'accept-ranges': 'bytes', 'content-length': z - a + 1, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(m ? { 'content-range': `bytes ${a}-${z}/${t}` } : {}) });
  fs.createReadStream(v.arquivo, { start: a, end: z }).on('error', () => res.destroy()).pipe(res);
}

export const servidor = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1'), rota = u.pathname, host = req.headers.host || '';
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return json(res, 403, { erro: 'só em 127.0.0.1' });
    let daPagina = true;
    if (TOKEN_ARQ) {
      const t = tokenAtual(), naUrl = u.searchParams.get('token');
      if (naUrl !== null && t !== null && igual(naUrl, t)) { u.searchParams.delete('token'); res.writeHead(303, { location: u.pathname + u.search, 'set-cookie': `modulo=${t}; HttpOnly; SameSite=Strict; Path=/`, 'cache-control': 'no-store' }); return res.end(); }
      const auth = String(req.headers.authorization || ''); daPagina = t !== null && igual(cookieDe(req), t);
      if (!daPagina && !(t !== null && auth.startsWith('Bearer ') && igual(auth.slice(7).trim(), t))) return json(res, 403, { erro: 'sem token' });
    }
    if (req.method === 'POST') {
      const origem = req.headers.origin;
      if (origem !== undefined && origem !== `http://${host}`) return json(res, 403, { erro: 'origem recusada' });
      if (rota === '/api/receber') { try { return json(res, 200, { video: await receber(req, u.searchParams.get('nome')) }); } catch (e) { return json(res, 400, { erro: e.message }); } }
      if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return json(res, 415, { erro: 'só JSON' });
      const c = await corpo(req); if (!c || typeof c !== 'object') return json(res, 400, { erro: 'pedido inválido' });
      try {
        if (rota === '/api/preparar') { const i = posts.preparar(c); return json(res, 200, { id: i.id, problemas: posts.problemas(i) }); }
        if (rota === '/api/chave') return json(res, 200, await api.adicionar(c.chave)); // o terminal também pode: guardar chave não programa nada
        if (rota === '/api/chave-remover') { api.remover(c.id, posts.pendentes()); return json(res, 200, { ok: true }); } // sem botão na página: um clique errado tirava as redes
        if (!daPagina || origem === undefined) return json(res, 403, { erro: 'Isto só pela página do módulo.' });
        if (rota === '/api/titulos') return json(res, 200, { pedido: await titulos.escrever(videoDe(c.video), c.estilo, c.denovo === true) });
        if (rota === '/api/editar') { const i = posts.editar(c.id, c); return json(res, 200, { id: i.id, problemas: posts.problemas(i) }); }
        if (rota === '/api/remover') { posts.remover(c.id); return json(res, 200, { ok: true }); }
        if (rota === '/api/programar') {
          posts.item(c.id); delete falha[c.id];
          // o envio pode levar minutos: responde já, e a página acompanha pelo estado
          posts.programar(c.id).catch(e => { falha[c.id] = e.message; log('programar:', e.message); });
          return json(res, 202, { ok: true });
        }
      } catch (e) { return json(res, 400, { erro: e.message }); }
      return json(res, 404, { erro: 'não existe' });
    }
    if (req.method !== 'GET') return json(res, 405, { erro: 'método' });
    if (rota === '/api/saude') return json(res, 200, { ok: true });
    if (rota === '/api/estado') return json(res, 200, { itens: posts.lista().map(i => ({ ...i, falha: falha[i.id] || null })), ultimas: posts.ultimas(), temChave: api.todas().length > 0, titulos: titulos.ligado() });
    if (rota === '/api/titulos') { try { return json(res, 200, { pedido: await titulos.estado(videoDe(u.searchParams.get('video'))) }); } catch (e) { return json(res, 400, { erro: e.message }); } }
    if (rota === '/api/videos') return json(res, 200, { videos: listarVideos(pastas()).map(({ arquivo, ...v }) => ({ ...v, serie: serie.videoDe(arquivo) })) });
    if (rota === '/api/contas') {
      try { const l = await lerContas(u.searchParams.get('fresco') === '1'); return json(res, 200, { contas: l.map(({ org, ...c }) => c), chaves: listarChaves(l, l.falhas), ...(l.falhas.length ? { erro: l.falhas.map(f => f.erro).join(' ') } : {}) }); }
      catch (e) { return json(res, 200, { contas: [], chaves: listarChaves([], []), erro: e.message }); }
    }
    if (rota === '/api/video') { const v = listarVideos(pastas()).find(x => x.id === u.searchParams.get('id')); return v ? mandarVideo(req, res, v) : json(res, 404, { erro: 'não existe' }); }
    const nome = rota === '/' ? 'index.html' : rota.slice(1), arq = path.join(UI, nome);
    if (!/^[a-z0-9-]+\.(html|js|css)$/.test(nome) || !fs.existsSync(arq)) return json(res, 404, { erro: 'não existe' });
    res.writeHead(200, { 'content-type': TIPOS[path.extname(nome)], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': CSP, 'referrer-policy': 'no-referrer' });
    fs.createReadStream(arq).pipe(res);
  } catch (e) { log('ERRO', e.message); if (!res.headersSent) json(res, 500, { erro: e.message }); else res.destroy(); }
});

// Post com a hora vencida: pergunta ao Buffer logo depois e, se ainda não saiu, a cada 3 min; passada meia hora, a cada 15.
let ultima = 0, conferidos = '', conferindo = false;
async function vigiar() {
  if (conferindo) return; const v = posts.vencidos(), k = v.map(x => x.r.post).sort().join(), pausa = v.some(x => Date.now() - new Date(x.r.quando) < 30 * 60_000) ? 3 : 15;
  if (!v.length || (k === conferidos && Date.now() - ultima < pausa * 60_000)) return;
  conferindo = true; ultima = Date.now(); conferidos = k;
  try { await posts.conferir(); } catch (e) { log('conferir:', e.message); } finally { conferindo = false; }
}
// Quem espera vaga na fila do Buffer entra sozinho. Quase sempre não há nada a perguntar: avancar() só fala com o Buffer na hora marcada.
let avancando = false;
async function andar() {
  await vigiar(); if (avancando) return; avancando = true;
  try { const n = await posts.avancar(); if (n) log(`${n} post(s) saíram da espera`); } catch (e) { log('espera:', e.message); } finally { avancando = false; }
}
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
servidor.requestTimeout = 60 * 60_000; // vídeo grande em conexão lenta
posts.gravar(); // refaz o publicados.json ao subir: depois de uma atualização, o Foco já lê os campos novos sem esperar o próximo post
servidor.listen(PORTA, '127.0.0.1', () => { log(`Buffer em http://127.0.0.1:${PORTA}${TOKEN_ARQ ? ' (com token)' : ''}`); faxina(); setInterval(faxina, 86400_000); andar(); setInterval(andar, Number(process.env.BUFFER_VIGIA_TESTE || 60_000)); });
