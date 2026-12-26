const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const codigo = html.match(/<script id="nucleo-ata">([\s\S]*?)<\/script>/)[1];
const Ata = new Function(`${codigo}; return Ata;`)();

const minimo = () => ({
    'comarca': 'Tauá', 'unidade-judiciaria': '1ª Vara Criminal', 'nome-digitador': 'Fulano', 'cargo-digitador': 'Diretor de Secretaria',
    'numero-processo': '0000001-11.2026.8.06.0171', 'numero-sessao': '1', 'data-sessao': '2026-11-10', 'hora-sessao': '09:05',
    'nome-juiz': 'Dra. J', 'nome-promotor': 'Dr. P', 'tipo-defensor': 'Defensor Público', 'nome-defensor': 'D',
    'suplentes': 'Não', 'houve-gravacao': 'Não', 'ha-vitima': 'Não', 'ha-testemunhas': 'Não', 'interrogatorio': 'Ficou em silêncio',
    'ha-diligencia': 'Não', 'hora-mp-inicio': '10:00', 'hora-mp-fim': '11:00', 'pedido-mp': 'absolvição.',
    'hora-defesa-inicio': '11:00', 'hora-defesa-fim': '12:00', 'pedido-defesa': 'absolvição', 'houve-replica': 'Não',
    'ha-esclarecimento': 'Não', 'ha-reclamacao-quesitos': 'Não', 'local-votacao': 'Sala especial',
    'resultado-julgamento': 'Absolvição', 'houve-recurso': 'Não', 'proxima-sessao': 'Não'
});
const contexto = extra => ({
    presentes: ['P1', 'P2'], semJustificativa: [], justificadas: [], reus: ['Réu A'],
    sorteio: { reus: ['Réu A'], conselho: ['P1'], recusadosDefesa: [], recusadosAcusacao: [], impedidos: [] }, ...extra
});

test('formulário vazio não gera ata', () => {
    assert.ok(Ata.pendencias({}, []).length > 20);
    assert.deepEqual(Ata.pendencias(minimo(), []), []);
});

test('atos não marcados e fatos não ocorridos ficam fora da ata', () => {
    const ata = Ata.montar(minimo(), contexto());
    assert.doesNotMatch(ata, /vídeo|Teams|compromisso|Assim o prometo|entrevista reservada|cédulas|condenação|réplica da|autodefesa|undefined|_{2}|\.\./i);
    assert.match(ata, /Não houve réplica/);
    assert.match(ata, /às 9h05min/);
});

test('cada ato marcado acrescenta texto à ata', () => {
    const base = Ata.montar(minimo(), contexto());
    for (const a of Ata.ATOS) assert.ok(Ata.montar({ ...minimo(), [a.id]: true }, contexto()).length > base.length, a.id);
});

test('ausentes constam com e sem justificativa, e a sanção é perguntada', () => {
    assert.match(Ata.pendencias(minimo(), ['F1']).join(), /sanção/);
    const ata = Ata.montar({ ...minimo(), 'houve-sancao': 'Sim', 'sancao-ausentes': 'multa de 1 salário mínimo' }, contexto({ semJustificativa: ['F1'], justificadas: ['F2'] }));
    assert.match(ata, /com justificativa, os jurados: F2\./);
    assert.match(ata, /sem justificativa, os jurados: F1\. Sanção aplicada: multa de 1 salário mínimo\./);
});

test('réplica e tréplica saem com o teor informado', () => {
    const d = { ...minimo(), 'houve-replica': 'Sim' };
    assert.equal(Ata.pendencias(d, []).length, 4);
    Object.assign(d, { 'hora-replica-inicio': '12:00', 'hora-replica-fim': '12:30', 'teor-replica': 'a absolvição por clemência', 'houve-treplica': 'Não' });
    assert.deepEqual(Ata.pendencias(d, []), []);
    const ata = Ata.montar(d, contexto());
    assert.match(ata, /sustentou: a absolvição por clemência\./);
    assert.match(ata, /Não houve tréplica/);
});

test('com vários réus, a ata identifica qual defesa recusou', () => {
    const reus = ['Réu A', 'Réu B'];
    const ata = Ata.montar(minimo(), contexto({ reus, sorteio: { reus, conselho: ['P1'], recusadosDefesa: [{ nome: 'X', reu: 1 }], recusadosAcusacao: [], impedidos: [] } }));
    assert.match(ata, /X \(defesa de Réu B\)/);
});

test('acusado ausente não gera entrevista nem interrogatório', () => {
    const ata = Ata.montar({ ...minimo(), 'interrogatorio': 'Acusado ausente', 'ato-entrevista': true, 'ato-silencio': true }, contexto());
    assert.match(ata, /interrogatório não foi realizado/);
    assert.doesNotMatch(ata, /entrevista|permanecer calado/);
});

test('a ata informa a forma do sorteio', () => {
    const com = modo => { const c = contexto(); c.sorteio.modo = modo; return Ata.montar(minimo(), c); };
    assert.match(com('fisica'), /retirada das cédulas da urna/);
    assert.doesNotMatch(com('fisica'), /por sistema eletrônico/);
    assert.match(com('eletronico'), /por sistema eletrônico/);
});
