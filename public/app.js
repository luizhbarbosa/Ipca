const MESES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

const state = {
  historico: [],
  fonte: null,
  anos: [],
};

const els = {
  sourceBadge: document.getElementById('sourceBadge'),
  periodMeta: document.getElementById('periodMeta'),
  calcForm: document.getElementById('calcForm'),
  calcBtn: document.getElementById('calcBtn'),
  calcError: document.getElementById('calcError'),
  calcResult: document.getElementById('calcResult'),
  valor: document.getElementById('valor'),
  mesInicial: document.getElementById('mesInicial'),
  anoInicial: document.getElementById('anoInicial'),
  mesFinal: document.getElementById('mesFinal'),
  anoFinal: document.getElementById('anoFinal'),
  resValor: document.getElementById('resValor'),
  resInflacao: document.getElementById('resInflacao'),
  resMeses: document.getElementById('resMeses'),
  resPeriodo: document.getElementById('resPeriodo'),
  resFonte: document.getElementById('resFonte'),
  anoFiltro: document.getElementById('anoFiltro'),
  chartContainer: document.getElementById('chartContainer'),
  chartTooltip: document.getElementById('chartTooltip'),
  yearAccum: document.getElementById('yearAccum'),
  yearMax: document.getElementById('yearMax'),
  yearMin: document.getElementById('yearMin'),
  tableCount: document.getElementById('tableCount'),
  historyBody: document.getElementById('historyBody'),
  refreshBtn: document.getElementById('refreshBtn'),
};

function formatCurrency(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

function formatPercent(value, signed = false) {
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return `${signed && value > 0 ? '+' : ''}${formatted}%`;
}

function formatCompetencia(ano, mes) {
  return `${MESES[mes - 1]}/${ano}`;
}

function popularMeses(selectEl) {
  selectEl.innerHTML = MESES.map(
    (nome, idx) => `<option value="${idx + 1}">${String(idx + 1).padStart(2, '0')} - ${nome}</option>`
  ).join('');
}

function atualizarFonte(fonte) {
  state.fonte = fonte;
  els.sourceBadge.className = 'badge';

  if (fonte === 'bcb') {
    els.sourceBadge.classList.add('badge--bcb');
    els.sourceBadge.textContent = 'Fonte: Banco Central (SGS 433)';
  } else if (fonte === 'local') {
    els.sourceBadge.classList.add('badge--local');
    els.sourceBadge.textContent = 'Fonte: Dados locais (fallback)';
  } else {
    els.sourceBadge.classList.add('badge--loading');
    els.sourceBadge.textContent = 'Fonte indisponível';
  }
}

function preencherSeletores() {
  const anos = [...new Set(state.historico.map((item) => item.ano))].sort((a, b) => a - b);
  state.anos = anos;

  popularMeses(els.mesInicial);
  popularMeses(els.mesFinal);

  const optionsAnos = anos.map((ano) => `<option value="${ano}">${ano}</option>`).join('');
  els.anoInicial.innerHTML = optionsAnos;
  els.anoFinal.innerHTML = optionsAnos;
  els.anoFiltro.innerHTML = [...anos]
    .reverse()
    .map((ano) => `<option value="${ano}">${ano}</option>`)
    .join('');

  if (state.historico.length > 0) {
    const primeiro = state.historico[0];
    const ultimo = state.historico[state.historico.length - 1];
    const inicioPadrao = state.historico[Math.max(0, state.historico.length - 12)];

    els.periodMeta.textContent = `Período: ${formatCompetencia(primeiro.ano, primeiro.mes)} a ${formatCompetencia(ultimo.ano, ultimo.mes)} (${state.historico.length} meses)`;

    els.anoInicial.value = String(inicioPadrao.ano);
    els.mesInicial.value = String(inicioPadrao.mes);
    els.anoFinal.value = String(ultimo.ano);
    els.mesFinal.value = String(ultimo.mes);
    els.anoFiltro.value = String(ultimo.ano);
  }
}

function renderizarGrafico(registros) {
  if (registros.length === 0) {
    els.chartContainer.innerHTML = '<p class="empty">Sem registros para este ano.</p>';
    return;
  }

  const maxPos = Math.max(0, ...registros.map((r) => r.ipca));
  const maxNeg = Math.max(0, ...registros.map((r) => -r.ipca));
  const amplitude = maxPos + maxNeg || 1;
  const zeroTopPct = (maxPos / amplitude) * 100;

  els.chartContainer.innerHTML = '';

  registros.forEach((item) => {
    const col = document.createElement('div');
    col.className = 'bar-col';

    const track = document.createElement('div');
    track.className = 'bar-track';

    const zeroLine = document.createElement('div');
    zeroLine.className = 'bar-zero';
    zeroLine.style.top = `${zeroTopPct}%`;
    track.appendChild(zeroLine);

    const bar = document.createElement('div');
    const alturaPct = Math.max((Math.abs(item.ipca) / amplitude) * 100, 1.5);
    bar.className = `bar ${item.ipca >= 0 ? 'bar--pos' : 'bar--neg'}`;
    bar.style.height = `${alturaPct}%`;

    if (item.ipca >= 0) {
      bar.style.top = `${Math.max(0, zeroTopPct - alturaPct)}%`;
    } else {
      bar.style.top = `${zeroTopPct}%`;
    }

    track.appendChild(bar);

    const label = document.createElement('span');
    label.className = 'bar-label';
    label.textContent = MESES[item.mes - 1];

    col.appendChild(track);
    col.appendChild(label);

    const mostrarTooltip = () => {
      els.chartTooltip.textContent = `${formatCompetencia(item.ano, item.mes)}: ${formatPercent(item.ipca, true)}`;
      els.chartTooltip.hidden = false;
    };

    col.addEventListener('mouseenter', mostrarTooltip);
    col.addEventListener('click', mostrarTooltip);
    col.addEventListener('mouseleave', () => {
      els.chartTooltip.hidden = true;
    });

    els.chartContainer.appendChild(col);
  });

  const fatorAno = registros.reduce((acc, item) => acc * (1 + item.ipca / 100), 1);
  const acumulado = (fatorAno - 1) * 100;
  const maior = registros.reduce((a, b) => (b.ipca > a.ipca ? b : a));
  const menor = registros.reduce((a, b) => (b.ipca < a.ipca ? b : a));

  els.yearAccum.textContent = formatPercent(acumulado, true);
  els.yearMax.textContent = `${formatPercent(maior.ipca, true)} (${MESES[maior.mes - 1]})`;
  els.yearMin.textContent = `${formatPercent(menor.ipca, true)} (${MESES[menor.mes - 1]})`;
}

function renderizarTabela(registros) {
  els.tableCount.textContent = `${registros.length} ${registros.length === 1 ? 'registro' : 'registros'} em ${els.anoFiltro.value}`;

  els.historyBody.innerHTML = registros
    .map((item) => {
      const classe = item.ipca >= 0 ? 'pill--pos' : 'pill--neg';
      return `
        <tr>
          <td>#${item.id}</td>
          <td>${formatCompetencia(item.ano, item.mes)}</td>
          <td class="align-right"><span class="pill ${classe}">${formatPercent(item.ipca, true)}</span></td>
        </tr>
      `;
    })
    .join('');
}

function atualizarVisualizacaoAno() {
  const ano = Number(els.anoFiltro.value);
  const registros = state.historico.filter((item) => item.ano === ano);
  renderizarGrafico(registros);
  renderizarTabela(registros);
}

async function carregarHistorico() {
  els.refreshBtn.disabled = true;
  els.sourceBadge.className = 'badge badge--loading';
  els.sourceBadge.textContent = 'Carregando fonte...';

  try {
    const res = await fetch('/historicoIPCA');
    if (!res.ok) {
      throw new Error('Não foi possível carregar o histórico.');
    }

    const fonte = res.headers.get('X-IPCA-Source');
    const dados = await res.json();

    state.historico = dados;
    atualizarFonte(fonte);
    preencherSeletores();
    atualizarVisualizacaoAno();
    await executarCalculo();
  } catch (err) {
    atualizarFonte(null);
    els.periodMeta.textContent = err.message;
    els.historyBody.innerHTML = `<tr><td colspan="3" class="empty">${err.message}</td></tr>`;
  } finally {
    els.refreshBtn.disabled = false;
  }
}

async function executarCalculo() {
  els.calcError.hidden = true;
  els.calcBtn.disabled = true;

  const params = new URLSearchParams({
    valor: els.valor.value.trim(),
    mesInicial: els.mesInicial.value,
    anoInicial: els.anoInicial.value,
    mesFinal: els.mesFinal.value,
    anoFinal: els.anoFinal.value,
  });

  try {
    const res = await fetch(`/historicoIPCA/calculo?${params.toString()}`);
    const data = await res.json();

    if (!res.ok) {
      els.calcResult.hidden = true;
      els.calcError.textContent = data.erro || 'Erro ao calcular reajuste.';
      els.calcError.hidden = false;
      return;
    }

    atualizarFonte(data.fonte || res.headers.get('X-IPCA-Source'));
    els.resValor.textContent = formatCurrency(data.resultado);
    els.resInflacao.textContent = formatPercent(data.inflacaoAcumulada, true);
    els.resMeses.textContent = String(data.mesesConsiderados);
    els.resPeriodo.textContent = `${data.periodo.inicio} a ${data.periodo.fim}`;
    els.resFonte.textContent = data.fonte === 'bcb' ? 'BCB (SGS 433)' : 'Local (fallback)';
    els.calcResult.hidden = false;
  } catch {
    els.calcResult.hidden = true;
    els.calcError.textContent = 'Falha de comunicação com a API.';
    els.calcError.hidden = false;
  } finally {
    els.calcBtn.disabled = false;
  }
}

els.calcForm.addEventListener('submit', (event) => {
  event.preventDefault();
  executarCalculo();
});

els.anoFiltro.addEventListener('change', atualizarVisualizacaoAno);
els.refreshBtn.addEventListener('click', carregarHistorico);

carregarHistorico();
