import client from "prom-client";

export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

export const metrics = {
  indexedEventsTotal: new client.Counter({
    name: "erc20_indexed_events_total",
    help: "Total ERC20 Transfer events indexed",
    registers: [registry]
  }),
  indexerErrorsTotal: new client.Counter({
    name: "erc20_indexer_errors_total",
    help: "Total indexer errors",
    registers: [registry]
  }),
  indexerBatchesTotal: new client.Counter({
    name: "erc20_indexer_batches_total",
    help: "Total indexer batches processed",
    registers: [registry]
  }),
  lastProcessedBlock: new client.Gauge({
    name: "erc20_last_processed_block",
    help: "Last Ethereum block successfully processed",
    registers: [registry]
  }),
  apiRequestsTotal: new client.Counter({
    name: "erc20_api_requests_total",
    help: "Total API requests",
    labelNames: ["route", "method"] as const,
    registers: [registry]
  }),
  dbWriteDurationMs: new client.Histogram({
    name: "erc20_db_write_duration_ms",
    help: "Duration for writing indexed events to database",
    buckets: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000],
    registers: [registry]
  })
};
