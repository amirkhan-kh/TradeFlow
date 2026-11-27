
function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing env: ${name}`);
  return value;
}

const DEV_SECRET = "dev-only-secret-change-me";

type LlmProvider = "gemini" | "ollama" | "openrouter";

function resolveProvider(): LlmProvider {
  const raw = (process.env.LLM_PROVIDER ?? "gemini").toLowerCase();
  if (raw === "ollama" || raw === "openrouter" || raw === "gemini") return raw;
  return "gemini";
}

const llmProvider = resolveProvider();

const defaultBase: Record<LlmProvider, string> = {
  /** Free cloud — no local RAM. Key: https://aistudio.google.com/apikey */
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  ollama: "http://host.docker.internal:11434/v1",
  openrouter: "https://openrouter.ai/api/v1",
};

const defaultModel: Record<LlmProvider, string> = {
  /** Alias tracks current free Flash-Lite; 3.8 often 503 under load. */
  gemini: "gemini-flash-lite-latest",
  ollama: "qwen2.5",
  openrouter: "anthropic/claude-sonnet-4",
};

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required("DATABASE_URL", "postgres://tradeflow:tradeflow@localhost:5432/tradeflow"),
  jwtSecret: required("JWT_SECRET", DEV_SECRET),
  /** Encrypts integration credentials at rest. Changing it invalidates saved secrets. */
  secretKey: process.env.SECRET_KEY ?? process.env.JWT_SECRET ?? DEV_SECRET,
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  seedDemo: process.env.SEED_DEMO !== "false",
  adminUsername: process.env.ADMIN_USERNAME ?? "admin",
  adminPassword: process.env.ADMIN_PASSWORD ?? "admin123",
  cookieSecure: process.env.COOKIE_SECURE === "true",
  /** Mobile app versions for `GET /public/app-version`: below `min` the app blocks, below `latest` it suggests an update. */
  mobile: {
    android: { min: process.env.MOBILE_ANDROID_MIN ?? "1.0.0", latest: process.env.MOBILE_ANDROID_LATEST ?? "1.0.0" },
    ios: { min: process.env.MOBILE_IOS_MIN ?? "1.0.0", latest: process.env.MOBILE_IOS_LATEST ?? "1.0.0" },
  },
  /** Default: free Gemini Flash (cloud). Ollama only if laptop has RAM. */
  llmProvider,
  llmBaseUrl: process.env.LLM_BASE_URL || defaultBase[llmProvider],
  llmModel: process.env.LLM_MODEL || defaultModel[llmProvider],
  /** Google AI Studio free key — required when llmProvider=gemini. */
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  openRouterApiKey: process.env.OPENROUTER_API_KEY ?? "",
  /** Deterministic tool loop without calling any LLM (tests). */
  llmMock: process.env.LLM_MOCK === "true" || process.env.LLM_MOCK === "1",
};

if (config.cookieSecure && (config.jwtSecret === DEV_SECRET || config.jwtSecret.length < 32)) {
  throw new Error("JWT_SECRET must be a random value of at least 32 characters when COOKIE_SECURE=true");
}
