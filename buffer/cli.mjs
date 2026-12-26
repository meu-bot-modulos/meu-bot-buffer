// A linha de comando do módulo, usada pelo chat. Ela lê e prepara; programar é só pela página, com o clique da pessoa.
//   node cli.mjs videos | contas | estado
//   node cli.mjs receber nome.mp4 < arquivo      guarda o vídeo na máquina do módulo e devolve o id dele
//   node cli.mjs preparar pedido.json|-     { "video": "<id>", "redes": ["instagram","x","youtube","tiktok","linkedin","substack"], "quando": "2027-01-05T12:00:00-03:00",
//                                           "titulo": "…", "textos": { "instagram": "…", "x": "…", "youtube": "…" }, "canais": { "x": "<id da conta>" },
//                                           "tiktok": { "ia": false, "proprio": true } }   avisos do TikTok: feito com IA, divulga o próprio negócio
//   node cli.mjs chave-adicionar < arquivo  guarda a chave de mais um Buffer (só pela entrada: argumento fica à vista na máquina)
//   node cli.mjs chave-remover <id>         tira uma chave adicional (o id vem em `contas`); só quando a pessoa pedir
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [, , cmd, arq] = process.argv, porta = process.env.PORTA || 8890;
const token = () => { try { return fs.readFileSync(process.env.MODULO_PAGINA_TOKEN || path.join(os.homedir(), '.local/share/meu-bot/modulos/buffer/pagina.token'), 'utf8').trim(); } catch { return ''; } };
const pedir = async (rota, corpo) => {
  const t = token(), r = await fetch(`http://127.0.0.1:${porta}/api/${rota}`, { method: corpo ? 'POST' : 'GET', headers: { ...(t ? { authorization: `Bearer ${t}` } : {}), ...(corpo ? { 'content-type': 'application/json' } : {}) }, body: corpo && JSON.stringify(corpo) })
    .catch(() => { throw new Error('O módulo Buffer está desligado. Ligue-o na página Módulos do meu-bot.'); });
  const j = await r.json(); if (!r.ok) throw new Error(j.erro); return j;
};
try {
  if (['videos', 'contas', 'estado'].includes(cmd)) console.log(JSON.stringify(await pedir(cmd), null, 1));
  else if (cmd === 'receber' && arq) {
    const t = token(), r = await fetch(`http://127.0.0.1:${porta}/api/receber?nome=${encodeURIComponent(arq)}`, { method: 'POST', headers: { ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: process.stdin, duplex: 'half' }), j = await r.json(); if (!r.ok) throw new Error(j.erro); console.log(JSON.stringify(j));
  } else if (cmd === 'preparar' && arq) { const r = await pedir('preparar', JSON.parse(fs.readFileSync(arq === '-' ? 0 : arq, 'utf8'))); console.log(JSON.stringify({ ...r, falta: 'A pessoa confere e clica em Programar na página Buffer.' }, null, 1)); }
  else if (cmd === 'chave-adicionar') console.log(JSON.stringify(await pedir('chave', { chave: fs.readFileSync(0, 'utf8').trim() }), null, 1));
  else if (cmd === 'chave-remover' && arq) console.log(JSON.stringify(await pedir('chave-remover', { id: arq })));
  else { console.error('uso: videos | contas | estado | chave-remover <id> | chave-adicionar < arquivo | receber <nome.mp4> | preparar <pedido.json|->'); process.exitCode = 2; }
} catch (e) { console.error(e.message); process.exitCode = 1; }
