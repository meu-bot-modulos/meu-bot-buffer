// A conta que já vem escolhida na página: última usada, a única que serve, ou nenhuma.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const js = fs.readFileSync(new URL('../buffer/ui/app.js', import.meta.url), 'utf8'), linha = i => js.split('\n').find(l => l.startsWith(i));
const contaPronta = new Function(`${linha('const serve =')}\n${linha('function contaPronta')}\nreturn contaPronta;`)(), c = (id, mais = {}) => ({ id, ...mais });

test('a conta pronta: preferida que existe, depois a única que serve; com várias, a pessoa escolhe', () => {
  assert.equal(contaPronta([c('a'), c('b')], undefined, '', 'b'), 'b', 'a última usada');
  assert.equal(contaPronta([c('a'), c('b')], 'a', '', 'b'), 'a', 'a do rascunho vence');
  assert.equal(contaPronta([c('nova')], 'trocada', '', 'trocada'), 'nova', 'conta trocada no Buffer: vem a nova');
  assert.equal(contaPronta([c('a'), c('b')], 'sumiu'), '', 'várias contas: não adivinha');
  assert.equal(contaPronta([c('a', { desconectado: true }), c('b')]), 'b'); assert.equal(contaPronta([c('a', { travado: true })]), ''); assert.equal(contaPronta([]), '');
});
