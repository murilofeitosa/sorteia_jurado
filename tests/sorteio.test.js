// Rodar com: node --test   (Node 18 ou mais novo, sem dependências)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const codigo = html.match(/<script id="nucleo-sorteio">([\s\S]*?)<\/script>/)[1];
const Juri = new Function('crypto', `${codigo}; return Juri;`)(require('node:crypto').webcrypto);

const nomes = n => Array.from({ length: n }, (_, i) => `Jurado ${i + 1}`);
const primeiro = () => 0;
const criar = (n, reus = ['Réu A'], limiteMP = 3, modo = 'eletronico') => Juri.criar(nomes(n), reus, limiteMP, modo);
function aceitarProximo(s) {
    Juri.sortear(s, primeiro);
    Juri.semImpedimento(s);
    if (s.fase === 'defesa') Juri.manifestar(s, 'defesa', 'aceita');
    if (s.fase === 'acusacao') Juri.manifestar(s, 'acusacao', 'aceita');
}
function recusar(s, parte) {
    Juri.sortear(s, primeiro);
    Juri.semImpedimento(s);
    if (parte === 'acusacao' && s.fase === 'defesa') Juri.manifestar(s, 'defesa', 'aceita');
    Juri.manifestar(s, parte, 'recusa');
}

test('14 presentes não instalam a sessão; 15 instalam', () => {
    assert.throws(() => criar(14), /art\. 463/);
    assert.equal(criar(15).fase, 'sortear');
});

test('a defesa se manifesta antes do MP', () => {
    const s = criar(15);
    Juri.sortear(s);
    Juri.semImpedimento(s);
    assert.equal(s.fase, 'defesa');
    assert.throws(() => Juri.manifestar(s, 'acusacao', 'aceita'));
    Juri.manifestar(s, 'defesa', 'aceita');
    assert.equal(s.fase, 'acusacao');
});

test('decisão inválida ou exclusão sem motivo não coloca o jurado no Conselho', () => {
    const s = criar(15);
    Juri.sortear(s);
    assert.throws(() => Juri.excluir(s, ''));
    Juri.semImpedimento(s);
    for (const d of [undefined, null, '', '9']) assert.throws(() => Juri.manifestar(s, 'defesa', d));
    assert.equal(s.conselho.length, 0);
    assert.equal(s.fase, 'defesa');
});

test('jurado recusado sai da urna e não entra no Conselho', () => {
    const s = criar(15);
    recusar(s, 'defesa');
    assert.deepEqual(s.recusadosDefesa, [{ nome: 'Jurado 1', reu: 0 }]);
    assert.ok(!s.urna.includes('Jurado 1') && !s.conselho.includes('Jurado 1'));
});

test('cada parte tem no máximo 3 recusas; esgotadas, a etapa é pulada', () => {
    const s = criar(25);
    for (let i = 0; i < 3; i++) recusar(s, 'defesa');
    Juri.sortear(s, primeiro);
    Juri.semImpedimento(s);
    assert.equal(s.fase, 'acusacao');
    Juri.manifestar(s, 'acusacao', 'recusa');
    for (let i = 0; i < 2; i++) recusar(s, 'acusacao');
    Juri.sortear(s, primeiro);
    Juri.semImpedimento(s);
    assert.equal(s.conselho.length, 1);
    assert.equal(s.recusadosDefesa.length + s.recusadosAcusacao.length, 6);
});

test('o Conselho fecha com 7 e não aceita novo sorteio', () => {
    const s = criar(15);
    for (let i = 0; i < 7; i++) aceitarProximo(s);
    assert.equal(s.fase, 'formado');
    assert.equal(new Set(s.conselho).size, 7);
    assert.throws(() => Juri.sortear(s));
});

test('exclusões demais levam a número insuficiente, não a Conselho incompleto', () => {
    const s = criar(15);
    for (let i = 0; i < 9; i++) { Juri.sortear(s); Juri.excluir(s, 'Impedimento'); }
    assert.equal(s.fase, 'insuficiente');
    assert.throws(() => Juri.sortear(s));
});

test('desfazer volta a decisão, mantém o sorteado e fica no registro', () => {
    const s = criar(15);
    recusar(s, 'defesa');
    Juri.desfazer(s);
    assert.equal(s.sorteado, 'Jurado 1');
    assert.equal(s.fase, 'defesa');
    assert.equal(s.recusadosDefesa.length, 0);
    assert.ok(s.eventos.some(e => e.tipo.startsWith('Recusa')) && s.eventos.at(-1).tipo === 'Última decisão desfeita');
    Juri.desfazer(s);
    assert.throws(() => Juri.desfazer(s), /Não há decisão/);
});

test('novo sorteio torna definitivas as decisões anteriores', () => {
    const s = criar(15);
    aceitarProximo(s);
    Juri.sortear(s);
    assert.throws(() => Juri.desfazer(s));
});

test('o estado sobrevive a salvar e recarregar no meio do sorteio', () => {
    let s = criar(15);
    recusar(s, 'defesa');
    s = JSON.parse(JSON.stringify(s));
    Juri.desfazer(s);
    Juri.manifestar(s, 'defesa', 'aceita');
    Juri.manifestar(s, 'acusacao', 'aceita');
    assert.deepEqual(s.conselho, ['Jurado 1']);
});

test('o índice aleatório é equilibrado e fica no intervalo', () => {
    const c = Array(15).fill(0);
    for (let i = 0; i < 60000; i++) c[Juri.indiceAleatorio(15)]++;
    assert.equal(c.length, 15);
    c.forEach(n => assert.ok(n > 3600 && n < 4400, String(n)));
});

test('sem acusado informado, o sorteio não começa', () => {
    assert.throws(() => criar(15, []), /acusados/);
});

test('com dois réus, cada defesa tem 3 recusas próprias, antes do MP', () => {
    const s = criar(25, ['Réu A', 'Réu B']);
    for (let i = 0; i < 3; i++) recusar(s, 'defesa'); // Réu A esgota as suas
    for (let i = 0; i < 3; i++) {
        Juri.sortear(s, primeiro);
        Juri.semImpedimento(s);
        assert.equal(s.fase, 'defesa');
        assert.equal(s.vez, 1);
        Juri.manifestar(s, 'defesa', 'recusa');
    }
    Juri.sortear(s, primeiro);
    Juri.semImpedimento(s);
    assert.equal(s.fase, 'acusacao');
    assert.equal(Juri.recusasDoReu(s, 0), 3);
    assert.equal(Juri.recusasDoReu(s, 1), 3);
});

test('se a defesa do primeiro réu aceita, a do segundo ainda se manifesta', () => {
    const s = criar(15, ['Réu A', 'Réu B']);
    Juri.sortear(s);
    Juri.semImpedimento(s);
    Juri.manifestar(s, 'defesa', 'aceita');
    assert.equal(s.fase, 'defesa');
    assert.equal(s.vez, 1);
    Juri.manifestar(s, 'defesa', 'aceita');
    assert.equal(s.fase, 'acusacao');
});

test('o limite do MP só passa de 3 com vários réus', () => {
    assert.throws(() => criar(15, ['Réu A'], 6));
    assert.throws(() => criar(15, ['Réu A', 'Réu B'], 7));
    assert.throws(() => criar(15, ['Réu A'], NaN));
    assert.equal(criar(15, ['Réu A', 'Réu B'], 6).limiteMP, 6);
});

test('é preciso escolher a forma do sorteio', () => {
    assert.throws(() => criar(15, ['Réu A'], 3, ''), /forma do sorteio/);
});

test('urna física: só entra nome que está na urna, e uma vez', () => {
    const s = criar(15, ['Réu A'], 3, 'fisica');
    assert.throws(() => Juri.sortear(s), /urna física/);
    assert.throws(() => Juri.registrarRetirado(s, ''));
    assert.throws(() => Juri.registrarRetirado(s, 'Estranho'));
    Juri.registrarRetirado(s, 'Jurado 9');
    assert.equal(s.sorteado, 'Jurado 9');
    Juri.semImpedimento(s);
    Juri.manifestar(s, 'defesa', 'recusa');
    assert.throws(() => Juri.registrarRetirado(s, 'Jurado 9'));
});

test('urna física: nome errado pode ser corrigido e fica no registro', () => {
    const s = criar(15, ['Réu A'], 3, 'fisica');
    Juri.registrarRetirado(s, 'Jurado 9');
    Juri.desfazer(s);
    assert.equal(s.fase, 'sortear');
    assert.equal(s.urna.length, 15);
    assert.equal(s.eventos.at(-1).jurado, 'Jurado 9');
    assert.match(s.eventos.at(-1).tipo, /engano/);
    assert.throws(() => Juri.desfazer(s));
});

test('no sorteio eletrônico, ninguém escolhe o nome', () => {
    assert.throws(() => Juri.registrarRetirado(criar(15), 'Jurado 1'), /eletrônico/);
});
