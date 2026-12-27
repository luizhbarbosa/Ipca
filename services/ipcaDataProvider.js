import historicoLocal from '../dados/dados.js';

const BCB_SGS_433_URL =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/01/2015';

const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const DEFAULT_TIMEOUT_MS = 5000; // 5 segundos

export function normalizarDadosBcb(payload) {
  if (!Array.isArray(payload)) {
    throw new Error('Resposta inválida da API do BCB: formato não é uma lista');
  }

  const registros = [];

  for (const item of payload) {
    if (!item || typeof item.data !== 'string' || item.valor === undefined) {
      continue;
    }

    const match = item.data.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) {
      continue;
    }

    const mes = Number(match[2]);
    const ano = Number(match[3]);
    const valorNormalizado = String(item.valor).trim().replace(',', '.');
    const ipca = Number(valorNormalizado);

    if (
      !Number.isInteger(ano) ||
      !Number.isInteger(mes) ||
      mes < 1 ||
      mes > 12 ||
      !Number.isFinite(ipca)
    ) {
      continue;
    }

    registros.push({ ano, mes, ipca });
  }

  if (registros.length === 0) {
    throw new Error('Resposta da API do BCB não contém registros válidos');
  }

  registros.sort((a, b) => a.ano * 100 + a.mes - (b.ano * 100 + b.mes));

  return registros.map((item, index) => ({
    id: index + 1,
    ano: item.ano,
    mes: item.mes,
    ipca: item.ipca,
  }));
}

export function criarDataProvider(options = {}) {
  const url = options.url ?? process.env.IPCA_BCB_URL ?? BCB_SGS_433_URL;
  const ttlMs =
    options.ttlMs ??
    (Number(process.env.IPCA_CACHE_TTL_MS) > 0
      ? Number(process.env.IPCA_CACHE_TTL_MS)
      : DEFAULT_CACHE_TTL_MS);
  const timeoutMs =
    options.timeoutMs ??
    (Number(process.env.IPCA_FETCH_TIMEOUT_MS) > 0
      ? Number(process.env.IPCA_FETCH_TIMEOUT_MS)
      : DEFAULT_TIMEOUT_MS);
  const useBcb = () => options.useBcb ?? process.env.IPCA_USE_BCB !== 'false';
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const localData = options.localData ?? historicoLocal;

  let cache = null;
  let inflightPromise = null;

  async function buscarDaApiBcb() {
    if (typeof fetchImpl !== 'function') {
      throw new Error('fetch não está disponível neste ambiente');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`API do BCB respondeu com HTTP ${response.status}`);
      }

      const json = await response.json();
      const dados = normalizarDadosBcb(json);

      return {
        dados,
        fonte: 'bcb',
        atualizadoEm: now(),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function obterHistorico() {
    if (!useBcb()) {
      return {
        dados: localData,
        fonte: 'local',
        atualizadoEm: null,
      };
    }

    const agora = now();
    if (cache && agora - cache.atualizadoEm < ttlMs) {
      return cache;
    }

    if (inflightPromise) {
      return inflightPromise;
    }

    inflightPromise = (async () => {
      try {
        const novoCache = await buscarDaApiBcb();
        cache = novoCache;
        return cache;
      } catch (err) {
        console.warn(`[IPCA] Falha ao consultar API do BCB (${err.message}).`);
        if (cache && cache.fonte === 'bcb') {
          return cache;
        }
        return {
          dados: localData,
          fonte: 'local',
          atualizadoEm: null,
        };
      } finally {
        inflightPromise = null;
      }
    })();

    return inflightPromise;
  }

  function limparCache() {
    cache = null;
  }

  return {
    obterHistorico,
    limparCache,
  };
}

const ipcaDataProvider = criarDataProvider();

export default ipcaDataProvider;
