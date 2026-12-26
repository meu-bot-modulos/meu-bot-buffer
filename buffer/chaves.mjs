// Mais de um Buffer no mesmo módulo: a chave principal (o campo na página Módulos) e as adicionais, coladas na página daqui.
// Fala com cada Buffer pela chave dona da organização. Chave nunca sai daqui: nem em resposta, nem em erro, nem no log.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { ErroBuffer } from './api.mjs';

export class Chaves {
  /** principal() → a chave do campo do módulo ('' se falta); criar(() => chave) → Api. */
  constructor({ arquivo, principal, criar }) { Object.assign(this, { arquivo, principal, criar, donos: new Map(), vista: null }); }
  /** Arquivo estragado para com erro: recomeçar do zero apagaria as chaves na próxima gravação. */
  extras() {
    let t; try { t = fs.readFileSync(this.arquivo, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
    try { const l = JSON.parse(t); if (Array.isArray(l)) return l; } catch {} throw new ErroBuffer('Não consegui ler as chaves adicionais guardadas nesta máquina.');
  }
  gravar(l) { fs.mkdirSync(path.dirname(this.arquivo), { recursive: true, mode: 0o700 }); const t = `${this.arquivo}.novo`; fs.writeFileSync(t, JSON.stringify(l, null, 1), { mode: 0o600 }); fs.renameSync(t, this.arquivo); }
  todas() { const p = this.principal(); return [...(p ? [{ id: 'principal', chave: p }] : []), ...this.extras()]; }
  /** Muda quando qualquer chave muda. Só para comparar em memória. */
  marca() { return JSON.stringify(this.todas().map(k => [k.id, k.chave])); }
  api(k) { return this.criar(() => k.chave); }

  /** Os canais de todas as chaves, cada um com a `chave` dona. Uma chave com problema não esconde as outras: vai em `falhas`. */
  async canais() {
    const todas = this.todas(), marca = this.marca(); if (!todas.length) return this.criar(() => '').canais();
    const r = await Promise.allSettled(todas.map(k => this.api(k).canais())), out = [], falhas = [], donos = new Map();
    r.forEach((x, n) => {
      const k = todas[n];
      if (x.status === 'rejected') return falhas.push({ id: k.id, erro: todas.length === 1 ? x.reason.message : `${k.id === 'principal' ? 'Chave principal' : `Chave de ${k.contas.join(', ')}`}: ${x.reason.message}`, causa: x.reason });
      for (const c of x.value) { if (!donos.has(c.org)) donos.set(c.org, k.id); if (!out.some(y => y.id === c.id)) out.push({ ...c, chave: k.id }); }
    });
    if (falhas.length === todas.length) throw todas.length === 1 ? falhas[0].causa : new ErroBuffer(falhas.map(f => f.erro).join(' '));
    if (!falhas.length || this.vista !== marca) this.donos = donos; else for (const [o, id] of donos) this.donos.set(o, id);
    this.vista = marca; return Object.assign(out, { falhas: falhas.map(({ id, erro }) => ({ id, erro })) });
  }
  /** A conversa com o Buffer dono da organização. Perguntar com a chave errada diria que o post não existe. */
  async dona(org) {
    const achar = () => { const id = this.vista === this.marca() ? this.donos.get(org) : undefined, k = this.todas().find(x => x.id === id) || this.extras().find(x => x.orgs.includes(org)); return k && this.api(k); };
    const a = achar(); if (a) return a;
    const { falhas } = await this.canais(), b = achar(); if (b) return b;
    throw new ErroBuffer(falhas[0]?.erro || 'A chave do Buffer desta conta não está mais no módulo.');
  }
  async enviar(arquivo, org) { return (await this.dona(org)).enviar(arquivo, org); }
  async criarPost(p) { return (await this.dona(p.org)).criarPost(p); }
  async post(id, org) { return (await this.dona(org)).post(id); }
  async limiteDia(p) { return (await this.dona(p.org)).limiteDia(p); }
  async posts(p) { return (await this.dona(p.org)).posts(p); }

  /** Confere a chave no Buffer e só então guarda. */
  async adicionar(texto) {
    const chave = typeof texto === 'string' ? texto.trim() : ''; if (!chave) throw new ErroBuffer('Cole a chave do Buffer.');
    const nova = await this.criar(() => chave).canais(); if (!nova.length) throw new ErroBuffer('Este Buffer ainda não tem nenhuma rede conectada. Conecte-a lá e tente de novo.');
    const orgs = [...new Set(nova.map(c => c.org))], ja = this.todas().length ? await this.canais().catch(() => []) : [];
    // lido depois das esperas: duas chaves coladas ao mesmo tempo não se apagam
    const l = this.extras(); if (this.todas().some(k => k.chave === chave) || l.some(k => k.orgs.some(o => orgs.includes(o))) || ja.some(c => orgs.includes(c.org))) throw new ErroBuffer('Este Buffer já está no módulo.');
    const k = { id: crypto.randomBytes(6).toString('hex'), chave, orgs, contas: nova.map(c => c.nome) }; this.gravar([...l, k]); return { id: k.id, contas: k.contas };
  }
  /** `pendentes`: organizações com post que o módulo ainda acompanha. */
  remover(id, pendentes = new Set()) {
    const l = this.extras(), k = l.find(x => x.id === id); if (!k) throw new ErroBuffer('Não achei esta chave.');
    if (k.orgs.some(o => pendentes.has(o))) throw new ErroBuffer('Há post programado ou sem confirmação neste Buffer. Remova a chave depois que ele sair.');
    this.gravar(l.filter(x => x !== k));
  }
}
