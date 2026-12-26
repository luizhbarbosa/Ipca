# IPCA API

API REST em Node.js + Express para consulta do histórico mensal do IPCA e cálculo de reajuste monetário acumulado.

## Fonte de dados

Por padrão, a API busca o histórico atualizado diretamente na **API pública SGS do Banco Central (série 433 — IPCA mensal, a partir de 2015-01)**, com:

- **Cache em memória** (TTL padrão de 24 horas);
- **Timeout** na requisição externa (padrão de 5 segundos);
- **Deduplicação** de requisições simultâneas enquanto o cache está sendo atualizado;
- **Fallback automático** para o último cache válido do BCB ou para o arquivo local `dados/dados.js` (`2015-01` a `2023-05`, 101 registros).

Todas as respostas dos endpoints `/historicoIPCA*` incluem o header `X-IPCA-Source` com o valor `bcb` ou `local`.

### Variáveis de ambiente opcionais

- `PORT`: porta do servidor (padrão: `8080`)
- `IPCA_USE_BCB`: defina `false` para usar apenas os dados locais (padrão: `true`)
- `IPCA_CACHE_TTL_MS`: tempo de cache em milissegundos (padrão: `86400000`, 24h)
- `IPCA_FETCH_TIMEOUT_MS`: timeout da chamada ao BCB em milissegundos (padrão: `5000`)
- `IPCA_BCB_URL`: sobrescreve a URL da série do Banco Central

## Como executar

```bash
npm install
npm start
```

Depois abra `http://localhost:8080` no navegador para usar o front-end de demonstração (calculadora de reajuste, gráfico mensal, tabela de histórico e indicador da fonte de dados ativa).

Para desenvolvimento com recarregamento automático:

```bash
npm run dev
```

## Testes

```bash
npm test
```

## Endpoints

### `GET /historicoIPCA`
Retorna todo o histórico disponível.

### `GET /historicoIPCA?ano=YYYY`
Filtra o histórico pelo ano informado.

- `200`: lista de registros do ano
- `400`: ano inválido
- `404`: nenhum registro encontrado para o ano

### `GET /historicoIPCA/:id`
Busca um registro pelo ID numérico inteiro positivo.

- `200`: objeto `{ id, ano, mes, ipca }`
- `400`: ID inválido
- `404`: histórico não encontrado

### `GET /historicoIPCA/calculo`
Calcula o reajuste acumulado de um valor entre dois meses (**inclusivo** no mês inicial e no mês final).

Parâmetros de query (obrigatórios):
- `valor`: número maior que zero (aceita ponto ou vírgula como separador decimal)
- `mesInicial`: inteiro de `1` a `12`
- `anoInicial`: inteiro dentro do período disponível
- `mesFinal`: inteiro de `1` a `12`
- `anoFinal`: inteiro dentro do período disponível (maior ou igual à data inicial)

Exemplo:

```text
GET /historicoIPCA/calculo?valor=1000&mesInicial=1&anoInicial=2022&mesFinal=3&anoFinal=2022
```

Resposta `200`:

```json
{
  "resultado": 1032.01,
  "inflacaoAcumulada": 3.2,
  "mesesConsiderados": 3,
  "periodo": {
    "inicio": "2022-01",
    "fim": "2022-03"
  },
  "fonte": "bcb"
}
```
