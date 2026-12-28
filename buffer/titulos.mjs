// O módulo Títulos (meu-bot-titulos) da mesma máquina: transcreve o vídeo e escreve título e descrição do YouTube.
// O vídeo vai por 127.0.0.1, com o token da página dele. Vídeo que já passou por lá não é transcrito de novo.
import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';

export const ESTILOS = ['chamativo', 'profissional', 'educativo', 'neutro'];
const EM_CURSO = ['fila', 'ouvindo', 'escrevendo'], VELHO = 'O módulo Títulos desta máquina é antigo. Atualize-o na página Módulos.';

export class Titulos {
  constructor({ pasta = process.env.TITULOS_TESTE || path.join(os.homedir(), '.local/share/meu-bot/modulos/titulos'), porta = Number(process.env.TITULOS_PORTA_TESTE || 8897) } = {}) { Object.assign(this, { pasta, porta }); this.enviando = new Map(); }
  ligado() { return fs.existsSync(path.join(this.pasta, 'ligado')) && fs.existsSync(path.join(this.pasta, 'pagina.token')); }
  #pedir(method, rota, { headers = {}, corpo = null, arquivo = null } = {}) {
    return new Promise((ok, falha) => {
      const fora = () => falha(new Error('O módulo Títulos não respondeu. Confira se ele está ligado na página Módulos.'));
      let token; try { token = fs.readFileSync(path.join(this.pasta, 'pagina.token'), 'utf8').trim(); } catch { return fora(); }
      const r = http.request({ host: '127.0.0.1', port: this.porta, method, path: rota, timeout: arquivo ? 10 * 60_000 : 15_000, headers: { authorization: `Bearer ${token}`, ...headers } }, res => {
        let t = ''; res.setEncoding('utf8'); res.on('error', fora); res.on('data', d => { t += d; }).on('end', () => {
          let j = null; try { j = JSON.parse(t); } catch {}
          if (res.statusCode === 200 && j) return ok(j);
          falha(new Error([403, 404].includes(res.statusCode) ? VELHO : j?.erro || 'O módulo Títulos não conseguiu atender.'));
        });
      });
      r.on('timeout', () => r.destroy()); r.on('error', fora);
      if (arquivo) fs.createReadStream(arquivo).on('error', () => r.destroy()).pipe(r); else r.end(corpo);
    });
  }
  /** O vídeo lá: o mesmo tamanho em bytes e a mesma extensão. O nome não serve: cada módulo limpa o nome do seu jeito. */
  async #achar(v) { const ext = n => path.extname(n).toLowerCase(); return (await this.#pedir('GET', '/api/estado')).itens.find(i => i.bytes === v.bytes && ext(i.nome) === ext(v.nome)) || null; }
  #ver(i) { return i && { estado: EM_CURSO.includes(i.estado) ? i.estado : i.estado === 'pronto' ? 'pronto' : 'erro', estilo: i.estilo, ...(i.estado === 'ouvindo' ? { andamento: i.andamento || 0 } : {}), ...(i.estado === 'pronto' ? { textos: { titulos: i.textos.titulos, descricao: i.textos.descricao, avisos: i.textos.avisos || [] } } : {}), ...(i.estado === 'erro' ? { erro: i.erro } : i.estado === 'parado' ? { erro: 'Você parou este vídeo no Títulos.' } : {}) }; }
  async estado(v) { return this.enviando.has(v.id) ? { estado: 'fila' } : this.#ver(await this.#achar(v)); }
  /** Pede os textos. Os que já existem no mesmo estilo voltam na hora; `denovo` escreve outros. */
  async escrever(v, estilo, denovo) {
    if (!ESTILOS.includes(estilo)) throw new Error('Escolha um estilo.');
    if (this.enviando.has(v.id)) return { estado: 'fila' };
    this.enviando.set(v.id, true);
    try {
      const i = await this.#achar(v);
      if (i && (EM_CURSO.includes(i.estado) || (i.estado === 'pronto' && i.estilo === estilo && !denovo))) return this.#ver(i);
      if (i?.temFala) await this.#pedir('POST', '/api/escrever', { headers: { 'content-type': 'application/json' }, corpo: JSON.stringify({ id: i.id, estilo }) });
      else await this.#pedir('POST', `/api/receber?${new URLSearchParams({ nome: v.nome, estilo })}`, { headers: { 'content-type': 'application/octet-stream', 'content-length': fs.statSync(v.arquivo).size }, arquivo: v.arquivo });
      return { estado: 'fila' };
    } finally { this.enviando.delete(v.id); }
  }
}
