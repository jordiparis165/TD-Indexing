import { Interface, JsonRpcProvider, Log } from "ethers";
import { metrics } from "./metrics";
import { TransferRepository } from "./repository";
import { TransferEvent } from "./types";
import { normalizeAddress, sleep } from "./utils";

const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const transferInterface = new Interface([
  "event Transfer(address indexed from, address indexed to, uint256 value)"
]);

export interface IndexerOptions {
  startBlock?: number;
  pollIntervalMs: number;
  blockBatchSize: number;
}

export class TransferIndexer {
  private provider: JsonRpcProvider;
  private isRunning = false;
  private reconnectDelayMs = 1_000;

  constructor(
    providerFactory: () => JsonRpcProvider,
    private readonly repository: TransferRepository,
    private readonly options: IndexerOptions
  ) {
    this.providerFactory = providerFactory;
    this.provider = this.providerFactory();
  }

  private readonly providerFactory: () => JsonRpcProvider;

  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;
    while (this.isRunning) {
      try {
        await this.syncOnce();
        this.reconnectDelayMs = 1_000;
        await sleep(this.options.pollIntervalMs);
      } catch (error) {
        metrics.indexerErrorsTotal.inc();
        const message =
          error instanceof Error ? error.message : "Unknown indexer error";
        console.error(`[indexer] ${message}`);
        await this.reconnectProvider();
        await sleep(this.reconnectDelayMs);
        this.reconnectDelayMs = Math.min(this.reconnectDelayMs * 2, 30_000);
      }
    }
  }

  stop(): void {
    this.isRunning = false;
    this.provider.destroy();
  }

  private async reconnectProvider(): Promise<void> {
    try {
      this.provider.destroy();
    } catch {
      // Ignore destroy errors while reconnecting.
    }
    this.provider = this.providerFactory();
  }

  private async syncOnce(): Promise<void> {
    const latestBlock = await this.provider.getBlockNumber();
    let nextBlock = this.repository.getNextBlock();

    if (nextBlock === null) {
      nextBlock = this.options.startBlock ?? latestBlock;
      this.repository.setNextBlock(nextBlock);
      console.info(`[indexer] Initial block cursor set to ${nextBlock}`);
    }

    if (nextBlock > latestBlock) {
      return;
    }

    const toBlock = Math.min(
      nextBlock + this.options.blockBatchSize - 1,
      latestBlock
    );
    const transferEvents = await this.fetchTransferEvents(nextBlock, toBlock);
    const inserted = this.repository.upsertTransfers(transferEvents);
    this.repository.setNextBlock(toBlock + 1);
    metrics.lastProcessedBlock.set(toBlock);
    metrics.indexerBatchesTotal.inc();
    metrics.indexedEventsTotal.inc(inserted);

    console.info(
      `[indexer] Blocks ${nextBlock}-${toBlock} | logs=${transferEvents.length} inserted=${inserted}`
    );
  }

  private async fetchTransferEvents(
    fromBlock: number,
    toBlock: number
  ): Promise<TransferEvent[]> {
    const logs = await this.provider.getLogs({
      fromBlock,
      toBlock,
      topics: [ERC20_TRANSFER_TOPIC]
    });

    if (logs.length === 0) {
      return [];
    }

    const timestamps = await this.getBlockTimestamps(logs);
    const events: TransferEvent[] = [];

    for (const log of logs) {
      if (!log.transactionHash) {
        continue;
      }
      // ERC721 also emits a Transfer topic with a different layout.
      if (log.topics.length !== 3 || log.data.length !== 66) {
        continue;
      }

      let parsed: ReturnType<typeof transferInterface.parseLog> | null = null;
      try {
        parsed = transferInterface.parseLog(log);
      } catch {
        continue;
      }
      if (!parsed) {
        continue;
      }

      const timestamp = timestamps.get(log.blockNumber);
      if (timestamp === undefined) {
        continue;
      }

      events.push({
        transactionHash: log.transactionHash.toLowerCase(),
        blockNumber: log.blockNumber,
        blockTimestamp: timestamp,
        logIndex: log.index,
        tokenAddress: normalizeAddress(log.address),
        from: normalizeAddress(String(parsed.args.from)),
        to: normalizeAddress(String(parsed.args.to)),
        value: BigInt(parsed.args.value.toString())
      });
    }

    return events;
  }

  private async getBlockTimestamps(logs: Log[]): Promise<Map<number, number>> {
    const uniqueBlocks = [...new Set(logs.map((log) => log.blockNumber))];
    const blockResults = await Promise.all(
      uniqueBlocks.map(async (blockNumber) => {
        const block = await this.provider.getBlock(blockNumber);
        if (!block) {
          throw new Error(`Block ${blockNumber} not found while indexing logs.`);
        }
        return [blockNumber, Number(block.timestamp)] as const;
      })
    );
    return new Map<number, number>(blockResults);
  }
}
