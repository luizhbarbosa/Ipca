import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import historicoInflacao from '../dados/dados.js';
import { normalizarDadosBcb, criarDataProvider } from '../services/ipcaDataProvider.js';
import ipcaService from '../services/ipcaService.js';

describe('Integridade de dados/dados.js', () => {
  it('possui IDs únicos e sequenciais de 1 até o total de registros', () => {
    const ids = historicoInflacao.map((item) => item.id);
    assert.equal(new Set(ids).size, historicoInflacao.length);
    ids.forEach((id, index) => {
      assert.equal(id, index + 1);
    });
  });

  it('possui competências mensais contínuas e meses válidos (1-12)', () => {
    for (let i = 0; i < historicoInflacao.length; i++) {
      const atual = historicoInflacao[i];
      assert.ok(atual.mes >= 1 && atual.mes <= 12, `Mês inválido no ID ${atual.id}`);
      assert.equal(typeof atual.ipca, 'number');

      if (i > 0) {
        const anterior = historicoInflacao[i - 1];
        const anoEsperado = anterior.mes === 12 ? anterior.ano + 1 : anterior.ano;
        const mesEsperado = anterior.mes === 12 ? 1 : anterior.mes + 1;
        assert.equal(atual.ano, anoEsperado, `Salto de ano no ID ${atual.id}`);
        assert.equal(atual.mes, mesEsperado, `Salto de mês no ID ${atual.id}`);
      }
    }
  });
});

describe('ipcaDataProvider (BCB SGS 433)', () => {
  it('normaliza e ordena registros do BCB corretamente', () => {
    const normalizados = normalizarDadosBcb([
      { data: '01/02/2024', valor: '0.83' },
      { data: '01/01/2024', valor: '0.42' },
      { data: 'invalida', valor: '1.00' },
      { data: '01/03/2024', valor: '0,16' },
    ]);

    assert.deepEqual(normalizados, [
      { id: 1, ano: 2024, mes: 1, ipca: 0.42 },
      { id: 2, ano: 2024, mes: 2, ipca: 0.83 },
      { id: 3, ano: 2024, mes: 3, ipca: 0.16 },
    ]);
  });

  it('usa cache enquanto dentro do TTL', async () => {
    let chamadas = 0;
    let tempo = 1000;

    const provider = criarDataProvider({
      ttlMs: 10000,
      now: () => tempo,
      fetchImpl: async () => {
        chamadas++;
        return {
          ok: true,
          json: async () => [{ data: '01/01/2024', valor: '0.42' }],
        };
      },
    });

    const primeiro = await provider.obterHistorico();
    assert.equal(primeiro.fonte, 'bcb');
    assert.equal(chamadas, 1);

    tempo = 5000;
    const segundo = await provider.obterHistorico();
    assert.equal(segundo.fonte, 'bcb');
    assert.equal(chamadas, 1);

    tempo = 12000;
    await provider.obterHistorico();
    assert.equal(chamadas, 2);
  });

  it('faz fallback para dados locais quando a API do BCB falha sem cache prévio', async () => {
    const provider = criarDataProvider({
      fetchImpl: async () => {
        throw new Error('Sem conexão');
      },
    });

    const resultado = await provider.obterHistorico();
    assert.equal(resultado.fonte, 'local');
    assert.equal(resultado.dados.length, historicoInflacao.length);
  });

  it('mantém o último cache válido do BCB se uma atualização posterior falhar', async () => {
    let tempo = 0;
    let falhar = false;

    const provider = criarDataProvider({
      ttlMs: 1000,
      now: () => tempo,
      fetchImpl: async () => {
        if (falhar) {
          throw new Error('Timeout');
        }
        return {
          ok: true,
          json: async () => [{ data: '01/01/2024', valor: '0.42' }],
        };
      },
    });

    const inicial = await provider.obterHistorico();
    assert.equal(inicial.fonte, 'bcb');

    falhar = true;
    tempo = 5000;
    const aposFalha = await provider.obterHistorico();
    assert.equal(aposFalha.fonte, 'bcb');
    assert.equal(aposFalha.dados[0].ano, 2024);
  });

  it('respeita useBcb: false e retorna fonte local sem chamar fetch', async () => {
    let chamouFetch = false;
    const provider = criarDataProvider({
      useBcb: false,
      fetchImpl: async () => {
        chamouFetch = true;
        throw new Error('Não deveria ser chamado');
      },
    });

    const resultado = await provider.obterHistorico();
    assert.equal(resultado.fonte, 'local');
    assert.equal(chamouFetch, false);
  });
});

describe('ipcaService', () => {
  it('busca registros por ID corrigidos no dataset local (54, 55 e 62)', () => {
    assert.deepEqual(
      historicoInflacao.find((item) => item.id === 54),
      { id: 54, ano: 2019, mes: 6, ipca: 0.01 }
    );
    assert.deepEqual(
      historicoInflacao.find((item) => item.id === 55),
      { id: 55, ano: 2019, mes: 7, ipca: 0.19 }
    );
    assert.deepEqual(
      historicoInflacao.find((item) => item.id === 62),
      { id: 62, ano: 2020, mes: 2, ipca: 0.25 }
    );
  });

  it('calcula reajuste de um único mês com inflação positiva', async () => {
    const detalhado = await ipcaService.calcularReajusteDetalhado(
      1000,
      1,
      2022,
      1,
      2022,
      historicoInflacao
    );
    assert.deepEqual(detalhado, {
      resultado: 1005.4,
      inflacaoAcumulada: 0.54,
      mesesConsiderados: 1,
      periodo: { inicio: '2022-01', fim: '2022-01' },
    });
  });

  it('calcula reajuste corretamente em período com deflação', async () => {
    const detalhado = await ipcaService.calcularReajusteDetalhado(
      1000,
      7,
      2022,
      9,
      2022,
      historicoInflacao
    );
    const esperadoFator = (1 - 0.0068) * (1 - 0.0036) * (1 - 0.0029);
    assert.equal(detalhado.resultado, Number((1000 * esperadoFator).toFixed(2)));
    assert.equal(detalhado.inflacaoAcumulada, Number(((esperadoFator - 1) * 100).toFixed(2)));
    assert.equal(detalhado.mesesConsiderados, 3);
  });

  it('valida limites de data e valor corretamente', () => {
    assert.equal(ipcaService.validacaoErro(1000, 1, 2015, 5, 2023), false);
    assert.equal(ipcaService.validacaoErro(0, 1, 2022, 2, 2022), true);
    assert.equal(ipcaService.validacaoErro(-100, 1, 2022, 2, 2022), true);
    assert.equal(ipcaService.validacaoErro(1000, 13, 2022, 12, 2022), true);
    assert.equal(ipcaService.validacaoErro(1000, 12, 2014, 1, 2015), true);
    assert.equal(ipcaService.validacaoErro(1000, 1, 2023, 6, 2023), true);
    assert.equal(ipcaService.validacaoErro(1000, 5, 2022, 4, 2022), true);
  });
});

describe('Rotas HTTP', () => {
  let server;
  let baseUrl;
  const originalUseBcb = process.env.IPCA_USE_BCB;

  before(async () => {
    process.env.IPCA_USE_BCB = 'false';
    const { default: app } = await import('../app.js');
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(() => {
    if (originalUseBcb === undefined) {
      delete process.env.IPCA_USE_BCB;
    } else {
      process.env.IPCA_USE_BCB = originalUseBcb;
    }
    return new Promise((resolve) => server.close(resolve));
  });

  it('GET /historicoIPCA sem ano retorna todo o histórico e header X-IPCA-Source', async () => {
    const res = await fetch(`${baseUrl}/historicoIPCA`);
    assert.equal(res.status, 200);
    assert.ok(['bcb', 'local'].includes(res.headers.get('x-ipca-source')));
    const data = await res.json();
    assert.equal(data.length, historicoInflacao.length);
  });

  it('GET /historicoIPCA?ano=2022 retorna 12 meses', async () => {
    const res = await fetch(`${baseUrl}/historicoIPCA?ano=2022`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.length, 12);
    assert.ok(data.every((item) => item.ano === 2022));
  });

  it('GET /historicoIPCA?ano=2022abc retorna 400 (parsing estrito)', async () => {
    const res = await fetch(`${baseUrl}/historicoIPCA?ano=2022abc`);
    assert.equal(res.status, 400);
  });

  it('GET /historicoIPCA?ano=1999 retorna 404', async () => {
    const res = await fetch(`${baseUrl}/historicoIPCA?ano=1999`);
    assert.equal(res.status, 404);
  });

  it('GET /historicoIPCA/:id valida ID estrito e retorna registro existente', async () => {
    const ok = await fetch(`${baseUrl}/historicoIPCA/62`);
    assert.equal(ok.status, 200);
    const item = await ok.json();
    assert.equal(item.id, 62);
    assert.equal(item.ano, 2020);
    assert.equal(item.mes, 2);

    const invalido = await fetch(`${baseUrl}/historicoIPCA/12abc`);
    assert.equal(invalido.status, 400);

    const naoEncontrado = await fetch(`${baseUrl}/historicoIPCA/999`);
    assert.equal(naoEncontrado.status, 404);
  });

  it('GET /historicoIPCA/calculo aceita vírgula decimal e retorna dados detalhados com fonte', async () => {
    const res = await fetch(
      `${baseUrl}/historicoIPCA/calculo?valor=1000,00&mesInicial=1&anoInicial=2022&mesFinal=3&anoFinal=2022`
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    const fator = 1.0054 * 1.0101 * 1.0162;
    assert.equal(data.resultado, Number((1000 * fator).toFixed(2)));
    assert.equal(data.inflacaoAcumulada, Number(((fator - 1) * 100).toFixed(2)));
    assert.equal(data.mesesConsiderados, 3);
    assert.deepEqual(data.periodo, { inicio: '2022-01', fim: '2022-03' });
    assert.ok(['bcb', 'local'].includes(data.fonte));
  });

  it('GET /historicoIPCA/calculo rejeita datas fora do intervalo e entradas malformadas', async () => {
    const foraDoIntervalo = await fetch(
      `${baseUrl}/historicoIPCA/calculo?valor=1000&mesInicial=1&anoInicial=2000&mesFinal=12&anoFinal=2030`
    );
    assert.equal(foraDoIntervalo.status, 400);

    const mesInvalido = await fetch(
      `${baseUrl}/historicoIPCA/calculo?valor=1000&mesInicial=13&anoInicial=2022&mesFinal=12&anoFinal=2022`
    );
    assert.equal(mesInvalido.status, 400);

    const valorMalformado = await fetch(
      `${baseUrl}/historicoIPCA/calculo?valor=100xyz&mesInicial=1&anoInicial=2022&mesFinal=3&anoFinal=2022`
    );
    assert.equal(valorMalformado.status, 400);
  });

  it('GET / serve o front-end HTML', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/i);
    const html = await res.text();
    assert.match(html, /IPCA/);
  });

  it('retorna 404 JSON para rota inexistente', async () => {
    const res = await fetch(`${baseUrl}/rota-que-nao-existe`);
    assert.equal(res.status, 404);
    const data = await res.json();
    assert.equal(data.erro, 'Rota não encontrada');
  });
});
