// Função serverless da Vercel: guarda no Redis (Upstash / Vercel Marketplace)
//   - a data do último "reset"
//   - o recorde (maior sequência de dias sem base corrompida)
//   - a sequência anterior (quantos dias durou a última sequência encerrada)
// Variáveis de ambiente aceitas (a Vercel cria automaticamente ao conectar o Upstash Redis ao projeto):
//   KV_REST_API_URL + KV_REST_API_TOKEN   ou   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN

const KEY_LAST = "ultimo_reset_base_corrompida";
const KEY_RECORD = "recorde_dias_base_corrompida";
const KEY_RECORD_DATE = "recorde_data_base_corrompida";
const KEY_PREV = "sequencia_anterior_base_corrompida";

// Data de partida do contador (a última base corrompida). Aplicada UMA vez no banco:
// 18/12/2026 => em 21/12/2026 a página mostra 3 dias.
// Para reajustar no futuro, mude esta data (ou defina INICIO_CONTADOR na Vercel) e faça um novo deploy.
const KEY_SEED = "inicio_aplicado_base_corrompida";
const INICIO = process.env.INICIO_CONTADOR || "2026-12-18";

// Ao conectar o Redis, a Vercel pode criar as variáveis com um prefixo escolhido na hora
// (ex.: KV_REST_API_URL, STORAGE_REST_API_URL, MEUPREFIXO_KV_REST_API_URL...).
// Por isso procuramos pelo final do nome, qualquer que seja o prefixo.
function findEnv(patterns) {
  for (const re of patterns) {
    const name = Object.keys(process.env).find((n) => re.test(n) && process.env[n]);
    if (name) return process.env[name];
  }
  return undefined;
}

const URL_ = findEnv([/^KV_REST_API_URL$/, /^UPSTASH_REDIS_REST_URL$/, /REST_API_URL$/, /REDIS_REST_URL$/]);
const TOKEN = findEnv([
  /^KV_REST_API_TOKEN$/, /^UPSTASH_REDIS_REST_TOKEN$/,
  /^(?!.*READ_ONLY).*REST_API_TOKEN$/, /^(?!.*READ_ONLY).*REDIS_REST_TOKEN$/,
]);

// Dias contados no horário de Brasília (UTC-3), igual à página.
const TZ_OFFSET_MS = 3 * 3600 * 1000;
const dayNumber = (ms) => Math.floor((ms - TZ_OFFSET_MS) / 86400000);
const daysBetween = (iso, nowMs) => Math.max(0, dayNumber(nowMs) - dayNumber(Date.parse(iso)));

async function redis(command) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  if (!r.ok) throw new Error(`Redis HTTP ${r.status}`);
  return (await r.json()).result;
}

// Aplica a data de partida uma única vez: só quando o valor de INICIO ainda não foi gravado no banco.
// Depois disso, os cliques no botão seguem normalmente e não são sobrescritos.
async function ensureSeed() {
  const applied = await redis(["GET", KEY_SEED]);
  if (applied === INICIO) return;
  const start = new Date(`${INICIO}T12:00:00-03:00`);
  if (isNaN(start)) return;
  await redis(["SET", KEY_LAST, start.toISOString()]);
  await redis(["SET", KEY_SEED, INICIO]);
}

async function readState() {
  const [last, record, recordDate, prev] = await redis([
    "MGET", KEY_LAST, KEY_RECORD, KEY_RECORD_DATE, KEY_PREV,
  ]);
  return {
    lastReset: last,
    record: record == null ? 0 : Number(record),
    recordDate: recordDate || null,
    previous: prev == null ? null : Number(prev),
  };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!URL_ || !TOKEN) {
    // só os NOMES (nunca os valores) das variáveis parecidas, para aparecer em Logs na Vercel
    console.error("Redis não encontrado. Variáveis parecidas:",
      Object.keys(process.env).filter((n) => /KV|REDIS|UPSTASH|STORAGE/i.test(n)).join(", ") || "(nenhuma)");
    return res.status(503).json({ error: "Banco de dados não configurado" });
  }

  try {
    await ensureSeed();

    if (req.method === "POST") {
      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      const state = await readState();

      if (state.lastReset) {
        const days = daysBetween(state.lastReset, nowMs);
        // Só registra se a sequência teve pelo menos 1 dia (evita sobrescrever com 0 num duplo clique).
        if (days > 0) {
          await redis(["SET", KEY_PREV, String(days)]);
          state.previous = days;
          if (days > state.record) {
            await redis(["SET", KEY_RECORD, String(days)]);
            await redis(["SET", KEY_RECORD_DATE, now]);
            state.record = days;
            state.recordDate = now;
          }
        }
      }

      await redis(["SET", KEY_LAST, now]);
      state.lastReset = now;
      return res.status(200).json(state);
    }

    if (req.method === "GET") {
      let state = await readState();
      if (!state.lastReset) {
        // primeira vez: começa a contar a partir de agora
        await redis(["SETNX", KEY_LAST, new Date().toISOString()]);
        state = await readState();
      }
      return res.status(200).json(state);
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido" });
  } catch (e) {
    console.error("Erro no banco:", e && e.message);
    return res.status(500).json({ error: "Falha ao acessar o banco de dados" });
  }
};
