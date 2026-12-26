// Vídeo pesado ou fora do H.264 vira uma cópia mais leve só para o envio; o original não é tocado.
// As redes recusam arquivo grande demais (no Instagram, 300 MB e 25 Mbps). Sem ffmpeg na máquina, vai o original.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
const MAX_BYTES = 200 * 1024 * 1024, MAX_BPS = 20e6;
const rodar = (cmd, args, tempo) => new Promise(ok => {
  let out = '', err = ''; const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: tempo }), fim = () => p.kill(); process.once('exit', fim);
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err = (err + d).slice(-500); }); p.on('error', () => { process.off('exit', fim); ok(null); }); p.on('close', c => { process.off('exit', fim); ok({ ok: c === 0, out, err }); });
});
/** Devolve o arquivo a enviar e como apagar a cópia depois. */
export async function aprontar(arquivo, pasta, avisar = () => {}) {
  const original = { arquivo, limpar() {} }, r = await rodar('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height:format=duration,size', '-of', 'json', arquivo], 30_000);
  if (!r) return original; if (!r.ok) throw new Error('O arquivo não parece ser um vídeo válido.');
  const j = JSON.parse(r.out), v = j.streams?.find(s => s.codec_type === 'video'), bytes = Number(j.format.size), bps = bytes * 8 / Number(j.format.duration); if (!v) throw new Error('O arquivo não tem imagem de vídeo.');
  if (v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && bytes <= MAX_BYTES && !(bps > MAX_BPS)) return original;
  avisar('Preparando uma cópia mais leve do vídeo');
  const dir = fs.mkdtempSync(path.join(pasta, 'envio-')), saida = path.join(dir, `${path.parse(arquivo).name}.mp4`), limpar = () => fs.rmSync(dir, { recursive: true, force: true });
  // o lado menor fica em até 1080; H.264 e AAC, com o índice no começo do arquivo
  const f = await rodar('ffmpeg', ['-y', '-v', 'error', '-i', arquivo, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)'", '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryfast', '-crf', '18', '-maxrate', '14M', '-bufsize', '28M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', saida], 30 * 60_000);
  if (!f) { limpar(); return original; } if (!f.ok) { limpar(); throw new Error(`Não consegui preparar o vídeo: ${f.err.trim().split('\n').pop()?.slice(0, 200)}`); }
  return { arquivo: saida, limpar };
}
