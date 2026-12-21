# Contador: dias sem base corrompida

Página simples que mostra há quantos dias não aparece uma base corrompida no suporte de banco de dados.
O botão laranja zera o contador (salvo no banco de dados) (pede confirmação antes).

## Estrutura

- `index.html` – a página (título Questor, contador, botão e imagens)
- `images/` – imagens usadas na página (coelho.jpg e escritorio.jpg)
- `api/counter.js` – função serverless que guarda a data do último reset
- `package.json` – metadados do projeto

## Como publicar na Vercel

1. Suba esta pasta para um repositório no GitHub (ou rode `npx vercel` dentro da pasta).
2. Na Vercel: **Add New → Project** e importe o repositório. Não precisa configurar build.
3. **Para o contador ser compartilhado por todos** (e não ficar só no navegador de cada pessoa):
   - No projeto, vá em **Storage → Marketplace → Upstash Redis** e crie/conecte um banco (plano gratuito serve).
   - A Vercel adiciona sozinha as variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
   - Faça um novo deploy (**Deployments → Redeploy**).

## Banco de dados obrigatório

O contador, o recorde e a sequência anterior ficam **sempre no banco de dados** (Upstash Redis), nunca no navegador.
Se o banco não estiver conectado, a página mostra "–", o botão fica desabilitado e aparece um aviso pedindo para
conectar o Redis e fazer o Redeploy. Assim ninguém zera um contador que só existe no próprio computador.

## Como funciona

O sistema guarda a **data/hora do último reset**, e a página calcula quantos dias se passaram desde então.
Por isso o número vira sozinho à meia-noite, sem precisar de nenhuma tarefa agendada.

## Recorde

Além do contador, a página mostra:

- **Recorde**: a maior sequência de dias sem base corrompida já registrada. A sequência em andamento também entra
  na conta, e aparece o selo "em andamento!" quando ela está igualando ou batendo o recorde.
- **Sequência anterior**: quantos dias durou a última sequência encerrada.

Quando alguém clica no botão, a sequência que terminou é registrada (e vira recorde se for a maior). Se o botão for
clicado de novo no mesmo dia (0 dias), nada é sobrescrito. Os dias são contados no horário de Brasília.

## Data de partida

O contador começa em **18/12/2026** (hoje, 21/12/2026, mostra **3 dias**). Isso está em `api/counter.js`
(constante `INICIO`) e é aplicado **uma única vez** no banco. Depois disso, os cliques no botão seguem normalmente
e não são sobrescritos. Para reajustar a data de partida no futuro, troque o valor de `INICIO` (formato `AAAA-MM-DD`)
ou crie a variável `INICIO_CONTADOR` na Vercel, e faça um novo deploy.
