import { EventEmitter } from "node:events";
import { JsonRpcProvider } from "ethers";
import { createApp } from "./app";
import { appConfig } from "./config";
import { initDatabase } from "./db";
import { TransferIndexer } from "./indexer";
import { QueryCache } from "./query-cache";
import { TransferRepository } from "./repository";
import { TransferEventDto, toTransferEventDto } from "./types";

const bootstrap = async (): Promise<void> => {
  const db = initDatabase(appConfig.dbPath);
  const stream = new EventEmitter();
  const cache = new QueryCache<TransferEventDto[]>();

  const repository = new TransferRepository(db, (event) => {
    cache.clear();
    stream.emit("transfer", toTransferEventDto(event));
  });

  const providerFactory = () => new JsonRpcProvider(appConfig.rpcUrl);
  const indexer = new TransferIndexer(providerFactory, repository, {
    startBlock: appConfig.startBlock,
    pollIntervalMs: appConfig.pollIntervalMs,
    blockBatchSize: appConfig.blockBatchSize
  });

  const app = createApp({ repository, cache, stream });
  const server = app.listen(appConfig.port, () => {
    console.info(`[api] Listening on http://localhost:${appConfig.port}`);
  });

  const shutdown = (): void => {
    console.info("[system] Shutting down...");
    indexer.stop();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await indexer.start();
};

bootstrap().catch((error) => {
  const message =
    error instanceof Error ? `${error.message}\n${error.stack ?? ""}` : String(error);
  console.error(`[fatal] ${message}`);
  process.exit(1);
});
