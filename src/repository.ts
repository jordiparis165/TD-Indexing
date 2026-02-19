import Database from "better-sqlite3";
import { metrics } from "./metrics";
import { TransferEvent } from "./types";
import { normalizeAddress } from "./utils";

type TransferRow = {
  transaction_hash: string;
  block_number: number;
  block_timestamp: number;
  log_index: number;
  token_address: string;
  sender: string;
  receiver: string;
  value: string;
};

export interface TransferFilters {
  sender?: string;
  receiver?: string;
  token?: string;
  value?: string;
  minBlock?: number;
  maxBlock?: number;
  blockNumber?: number;
  txHash?: string;
  limit?: number;
  offset?: number;
  sort?: "asc" | "desc";
}

export class TransferRepository {
  private readonly insertStmt: Database.Statement;
  private readonly setStateStmt: Database.Statement;
  private readonly getStateStmt: Database.Statement;

  constructor(
    private readonly db: Database.Database,
    private readonly onTransferInserted?: (event: TransferEvent) => void
  ) {
    this.insertStmt = this.db.prepare(`
      INSERT OR IGNORE INTO transfers (
        transaction_hash,
        block_number,
        block_timestamp,
        log_index,
        token_address,
        sender,
        receiver,
        value
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.setStateStmt = this.db.prepare(`
      INSERT INTO indexer_state(key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    this.getStateStmt = this.db.prepare(`
      SELECT value FROM indexer_state WHERE key = ?
    `);
  }

  upsertTransfers(events: TransferEvent[]): number {
    if (events.length === 0) {
      return 0;
    }

    const writeBatch = this.db.transaction((batch: TransferEvent[]) => {
      let inserted = 0;
      for (const event of batch) {
        const result = this.insertStmt.run(
          event.transactionHash,
          event.blockNumber,
          event.blockTimestamp,
          event.logIndex,
          event.tokenAddress,
          event.from,
          event.to,
          event.value.toString()
        );
        if (result.changes > 0) {
          inserted += 1;
          this.onTransferInserted?.(event);
        }
      }
      return inserted;
    });

    const start = performance.now();
    const insertedCount = writeBatch(events);
    metrics.dbWriteDurationMs.observe(performance.now() - start);
    return insertedCount;
  }

  queryTransfers(filters: TransferFilters): TransferEvent[] {
    const whereClauses: string[] = [];
    const params: Array<string | number> = [];

    if (filters.sender) {
      whereClauses.push("sender = ?");
      params.push(normalizeAddress(filters.sender));
    }
    if (filters.receiver) {
      whereClauses.push("receiver = ?");
      params.push(normalizeAddress(filters.receiver));
    }
    if (filters.token) {
      whereClauses.push("token_address = ?");
      params.push(normalizeAddress(filters.token));
    }
    if (filters.value) {
      whereClauses.push("value = ?");
      params.push(filters.value);
    }
    if (typeof filters.blockNumber === "number") {
      whereClauses.push("block_number = ?");
      params.push(filters.blockNumber);
    }
    if (typeof filters.minBlock === "number") {
      whereClauses.push("block_number >= ?");
      params.push(filters.minBlock);
    }
    if (typeof filters.maxBlock === "number") {
      whereClauses.push("block_number <= ?");
      params.push(filters.maxBlock);
    }
    if (filters.txHash) {
      whereClauses.push("transaction_hash = ?");
      params.push(filters.txHash.toLowerCase());
    }

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";
    const orderSql = filters.sort === "asc" ? "ASC" : "DESC";
    const limit = filters.limit ?? 100;
    const offset = filters.offset ?? 0;

    const query = `
      SELECT
        transaction_hash,
        block_number,
        block_timestamp,
        log_index,
        token_address,
        sender,
        receiver,
        value
      FROM transfers
      ${whereSql}
      ORDER BY block_number ${orderSql}, log_index ${orderSql}
      LIMIT ?
      OFFSET ?
    `;
    const stmt = this.db.prepare(query);
    const rows = stmt.all(...params, limit, offset) as TransferRow[];
    return rows.map((row) => ({
      transactionHash: row.transaction_hash,
      blockNumber: row.block_number,
      blockTimestamp: row.block_timestamp,
      logIndex: row.log_index,
      tokenAddress: row.token_address,
      from: row.sender,
      to: row.receiver,
      value: BigInt(row.value)
    }));
  }

  setNextBlock(nextBlock: number): void {
    this.setStateStmt.run("next_block", String(nextBlock));
  }

  getNextBlock(): number | null {
    const row = this.getStateStmt.get("next_block") as
      | { value: string }
      | undefined;
    if (!row) {
      return null;
    }
    return Number(row.value);
  }

  getLastProcessedBlock(): number | null {
    const nextBlock = this.getNextBlock();
    if (nextBlock === null || nextBlock === 0) {
      return null;
    }
    return nextBlock - 1;
  }
}
