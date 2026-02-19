import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const envSchema = z.object({
  RPC_URL: z.string().url().optional(),
  SEPOLIA_RPC_URL: z.string().url().optional(),
  DB_PATH: z.string().default("./data/indexer.db"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  START_BLOCK: z.coerce.number().int().nonnegative().optional(),
  POLL_INTERVAL_MS: z.coerce.number().int().positive().default(4000),
  BLOCK_BATCH_SIZE: z.coerce.number().int().positive().default(1000)
});

const env = envSchema.parse(process.env);
const rpcUrl = env.RPC_URL ?? env.SEPOLIA_RPC_URL;

if (!rpcUrl) {
  throw new Error("Missing RPC_URL (or SEPOLIA_RPC_URL) in environment.");
}

export const appConfig = {
  rpcUrl,
  dbPath: env.DB_PATH,
  port: env.PORT,
  startBlock: env.START_BLOCK,
  pollIntervalMs: env.POLL_INTERVAL_MS,
  blockBatchSize: env.BLOCK_BATCH_SIZE
};

export type AppConfig = typeof appConfig;
