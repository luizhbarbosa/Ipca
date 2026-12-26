import historicoLocal from '../dados/dados.js';
import ipcaDataProvider from './ipcaDataProvider.js';

function formatarCompetencia(ano, mes) {
  return `${ano}-${String(mes).padStart(2, '0')}`;
}

function obterLimitesDeLista(dados) {
  const primeiro = dados[0];
  const ultimo = dados[dados.length - 1];
  return { primeiro, ultimo };
}

function filtrarPeriodo(dados, dataInicialMes, dataInicialAno, dataFinalMes, dataFinalAno) {
  const inicio = dataInicialAno * 100 + dataInicialMes;
  const fim = dataFinalAno * 100 + dataFinalMes;

  return dados.filter((historico) => {
    const competencia = historico.ano * 100 + historico.mes;
    return competencia >= inicio && competencia <= fim;
  });
}

const ipcaService = {
  obterDados: async () => {
    return ipcaDataProvider.obterHistorico();
  },

  buscarHistorico: async () => {
    const { dados } = await ipcaDataProvider.obterHistorico();
    return dados;
  },

  buscarHistoricoPorId: async (id) => {
    const idHistorico = Number(id);
    if (!Number.isInteger(idHistorico)) {
      return undefined;
    }
    const { dados } = await ipcaDataProvider.obterHistorico();
    return dados.find((historico) => historico.id === idHistorico);
  },

  buscarHistoricoPorAno: async (ano) => {
    const anoHistorico = Number(ano);
    if (!Number.isInteger(anoHistorico)) {
      return [];
    }
    const { dados } = await ipcaDataProvider.obterHistorico();
    return dados.filter((historico) => historico.ano === anoHistorico);
  },

  obterLimites: async () => {
    const { dados } = await ipcaDataProvider.obterHistorico();
    return obterLimitesDeLista(dados);
  },

  calcularReajusteDetalhado: async (
    valor,
    dataInicialMes,
    dataInicialAno,
    dataFinalMes,
    dataFinalAno,
    dadosPrecarregados
  ) => {
    const dados = dadosPrecarregados ?? (await ipcaDataProvider.obterHistorico()).dados;
    const historicoFiltrado = filtrarPeriodo(
      dados,
      dataInicialMes,
      dataInicialAno,
      dataFinalMes,
      dataFinalAno
    );

    let fatorAcumulado = 1;
    for (const elemento of historicoFiltrado) {
      fatorAcumulado *= elemento.ipca / 100 + 1;
    }

    const resultado = Number((valor * fatorAcumulado).toFixed(2));
    const inflacaoAcumulada = Number(((fatorAcumulado - 1) * 100).toFixed(2));

    return {
      resultado,
      inflacaoAcumulada,
      mesesConsiderados: historicoFiltrado.length,
      periodo: {
        inicio: formatarCompetencia(dataInicialAno, dataInicialMes),
        fim: formatarCompetencia(dataFinalAno, dataFinalMes),
      },
    };
  },

  calcularReajuste: async (valor, dataInicialMes, dataInicialAno, dataFinalMes, dataFinalAno) => {
    const detalhado = await ipcaService.calcularReajusteDetalhado(
      valor,
      dataInicialMes,
      dataInicialAno,
      dataFinalMes,
      dataFinalAno
    );
    return detalhado.resultado;
  },

  validarParametrosCalculo: (
    valor,
    dataInicialMes,
    dataInicialAno,
    dataFinalMes,
    dataFinalAno,
    limites = obterLimitesDeLista(historicoLocal)
  ) => {
    const { primeiro, ultimo } = limites;

    if (
      !Number.isFinite(valor) ||
      !Number.isInteger(dataInicialMes) ||
      !Number.isInteger(dataInicialAno) ||
      !Number.isInteger(dataFinalMes) ||
      !Number.isInteger(dataFinalAno)
    ) {
      return 'Parâmetros inválidos';
    }

    if (valor <= 0) {
      return 'O valor deve ser maior que zero';
    }

    if (dataInicialMes < 1 || dataInicialMes > 12 || dataFinalMes < 1 || dataFinalMes > 12) {
      return 'Os meses devem estar entre 1 e 12';
    }

    if (dataFinalAno < dataInicialAno || (dataFinalAno === dataInicialAno && dataFinalMes < dataInicialMes)) {
      return 'Intervalo de datas inválido';
    }

    const inicio = dataInicialAno * 100 + dataInicialMes;
    const fim = dataFinalAno * 100 + dataFinalMes;
    const limiteInicio = primeiro.ano * 100 + primeiro.mes;
    const limiteFim = ultimo.ano * 100 + ultimo.mes;

    if (inicio < limiteInicio || fim > limiteFim) {
      return `Período fora do intervalo disponível (${formatarCompetencia(primeiro.ano, primeiro.mes)} a ${formatarCompetencia(ultimo.ano, ultimo.mes)})`;
    }

    return null;
  },

  validacaoErro: (valor, dataInicialMes, dataInicialAno, dataFinalMes, dataFinalAno, limites) => {
    return (
      ipcaService.validarParametrosCalculo(
        valor,
        dataInicialMes,
        dataInicialAno,
        dataFinalMes,
        dataFinalAno,
        limites
      ) !== null
    );
  },

  obterLimitesDeLista,
};

export default ipcaService;
