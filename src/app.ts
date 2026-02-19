import path from "node:path";
import { EventEmitter } from "node:events";
import express, { Request, Response } from "express";
import { z } from "zod";
import { metrics, registry } from "./metrics";
import { QueryCache } from "./query-cache";
import { TransferFilters, TransferRepository } from "./repository";
import { TransferEventDto, toTransferEventDto } from "./types";

const addressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, "Address must be a 20-byte hex value.");
const txHashSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, "transactionHash must be a 32-byte hex value.");

const transfersQuerySchema = z.object({
  sender: addressSchema.optional(),
  receiver: addressSchema.optional(),
  token: addressSchema.optional(),
  value: z.string().regex(/^\d+$/).optional(),
  minBlock: z.coerce.number().int().nonnegative().optional(),
  maxBlock: z.coerce.number().int().nonnegative().optional(),
  blockNumber: z.coerce.number().int().nonnegative().optional(),
  txHash: txHashSchema.optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(100),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(["asc", "desc"]).default("desc")
});

type AppDependencies = {
  repository: TransferRepository;
  cache: QueryCache<TransferEventDto[]>;
  stream: EventEmitter;
};

const toFilters = (
  parsed: z.infer<typeof transfersQuerySchema>
): TransferFilters => ({
  sender: parsed.sender,
  receiver: parsed.receiver,
  token: parsed.token,
  value: parsed.value,
  minBlock: parsed.minBlock,
  maxBlock: parsed.maxBlock,
  blockNumber: parsed.blockNumber,
  txHash: parsed.txHash?.toLowerCase(),
  limit: parsed.limit,
  offset: parsed.offset,
  sort: parsed.sort
});

const writeSse = (res: Response, payload: unknown): void => {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
};

export const createApp = ({ repository, cache, stream }: AppDependencies) => {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.resolve("public")));

  app.get("/health", (_req, res) => {
    metrics.apiRequestsTotal.inc({ route: "/health", method: "GET" });
    res.json({
      ok: true,
      lastProcessedBlock: repository.getLastProcessedBlock()
    });
  });

  app.get("/api/transfers", (req, res) => {
    metrics.apiRequestsTotal.inc({ route: "/api/transfers", method: "GET" });
    const parsed = transfersQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid query parameters",
        issues: parsed.error.issues
      });
      return;
    }

    const filters = toFilters(parsed.data);
    const cacheKey = JSON.stringify(filters);
    const cached = cache.get(cacheKey);
    if (cached) {
      res.json({ cached: true, count: cached.length, data: cached });
      return;
    }

    const events = repository.queryTransfers(filters).map(toTransferEventDto);
    cache.set(cacheKey, events);
    res.json({ cached: false, count: events.length, data: events });
  });

  app.get("/api/stream", (_req: Request, res: Response) => {
    metrics.apiRequestsTotal.inc({ route: "/api/stream", method: "GET" });
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    writeSse(res, {
      type: "connected",
      lastProcessedBlock: repository.getLastProcessedBlock()
    });

    const onTransfer = (event: TransferEventDto) => {
      writeSse(res, { type: "transfer", event });
    };

    stream.on("transfer", onTransfer);
    const keepAliveId = setInterval(() => {
      res.write(": keepalive\n\n");
    }, 15_000);

    res.on("close", () => {
      clearInterval(keepAliveId);
      stream.off("transfer", onTransfer);
    });
  });

  app.get("/metrics", async (_req, res) => {
    metrics.apiRequestsTotal.inc({ route: "/metrics", method: "GET" });
    res.setHeader("Content-Type", registry.contentType);
    res.end(await registry.metrics());
  });

  app.get("/", (_req, res) => {
    res.sendFile(path.resolve("public/index.html"));
  });

  return app;
};
