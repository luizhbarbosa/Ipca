import express from 'express';
import ipcaService from '../services/ipcaService.js';

const router = express.Router();

function parseInteiroEstrito(raw) {
  if (typeof raw !== 'string' || !/^-?\d+$/.test(raw.trim())) {
    return NaN;
  }
  const numero = Number(raw.trim());
  return Number.isSafeInteger(numero) ? numero : NaN;
}

function parseNumeroEstrito(raw) {
  if (typeof raw !== 'string') {
    return NaN;
  }
  const normalizado = raw.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalizado)) {
    return NaN;
  }
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : NaN;
}

router.get('/historicoIPCA/calculo', async (req, res, next) => {
  try {
    const { valor, mesInicial, anoInicial, mesFinal, anoFinal } = req.query;

    if (
      valor === undefined ||
      mesInicial === undefined ||
      anoInicial === undefined ||
      mesFinal === undefined ||
      anoFinal === undefined
    ) {
      return res.status(400).json({ erro: 'Parâmetros incompletos' });
    }

    const valorNumero = parseNumeroEstrito(valor);
    const mesInicialInt = parseInteiroEstrito(mesInicial);
    const anoInicialInt = parseInteiroEstrito(anoInicial);
    const mesFinalInt = parseInteiroEstrito(mesFinal);
    const anoFinalInt = parseInteiroEstrito(anoFinal);

    const { dados, fonte } = await ipcaService.obterDados();
    res.set('X-IPCA-Source', fonte);

    const limites = ipcaService.obterLimitesDeLista(dados);
    const erroValidacao = ipcaService.validarParametrosCalculo(
      valorNumero,
      mesInicialInt,
      anoInicialInt,
      mesFinalInt,
      anoFinalInt,
      limites
    );

    if (erroValidacao) {
      return res.status(400).json({ erro: erroValidacao });
    }

    const calculo = await ipcaService.calcularReajusteDetalhado(
      valorNumero,
      mesInicialInt,
      anoInicialInt,
      mesFinalInt,
      anoFinalInt,
      dados
    );

    return res.json({
      ...calculo,
      fonte,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/historicoIPCA/:id', async (req, res, next) => {
  try {
    const idInt = parseInteiroEstrito(req.params.id);

    if (!Number.isInteger(idInt) || idInt <= 0) {
      return res.status(400).json({ erro: 'ID inválido' });
    }

    const { dados, fonte } = await ipcaService.obterDados();
    res.set('X-IPCA-Source', fonte);

    const historico = dados.find((item) => item.id === idInt);

    if (!historico) {
      return res.status(404).json({ erro: 'Histórico não encontrado' });
    }

    return res.json(historico);
  } catch (err) {
    return next(err);
  }
});

router.get('/historicoIPCA', async (req, res, next) => {
  try {
    const { ano } = req.query;
    const { dados, fonte } = await ipcaService.obterDados();
    res.set('X-IPCA-Source', fonte);

    if (ano === undefined) {
      return res.json(dados);
    }

    const anoInt = parseInteiroEstrito(ano);

    if (!Number.isInteger(anoInt)) {
      return res.status(400).json({ erro: 'Ano inválido' });
    }

    const historicoPorAno = dados.filter((item) => item.ano === anoInt);

    if (historicoPorAno.length === 0) {
      return res.status(404).json({ erro: 'Nenhum histórico encontrado para o ano especificado' });
    }

    return res.json(historicoPorAno);
  } catch (err) {
    return next(err);
  }
});

export default router;
