import { afterEach, describe, expect, it } from "vitest";
import { initDatabase } from "../src/db";
import { TransferRepository } from "../src/repository";
import { TransferEvent } from "../src/types";

const addrA = "0x1111111111111111111111111111111111111111";
const addrB = "0x2222222222222222222222222222222222222222";
const addrC = "0x3333333333333333333333333333333333333333";
const tokenX = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const buildEvent = (overrides: Partial<TransferEvent>): TransferEvent => ({
  transactionHash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  blockNumber: 10,
  blockTimestamp: 1700000000,
  logIndex: 0,
  tokenAddress: tokenX,
  from: addrA,
  to: addrB,
  value: 123n,
  ...overrides
});

describe("TransferRepository", () => {
  const db = initDatabase(":memory:");
  const repository = new TransferRepository(db);

  afterEach(() => {
    db.exec("DELETE FROM transfers");
    db.exec("DELETE FROM indexer_state");
  });

  it("upserts and queries transfers by sender/receiver/token", () => {
    repository.upsertTransfers([
      buildEvent({
        transactionHash:
          "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        logIndex: 0,
        blockNumber: 11
      }),
      buildEvent({
        transactionHash:
          "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        logIndex: 1,
        blockNumber: 12,
        from: addrC
      }),
      buildEvent({
        transactionHash:
          "0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        logIndex: 2,
        blockNumber: 13,
        to: addrC
      })
    ]);

    expect(repository.queryTransfers({ sender: addrA }).length).toBe(2);
    expect(repository.queryTransfers({ receiver: addrC }).length).toBe(1);
    expect(repository.queryTransfers({ token: tokenX }).length).toBe(3);
  });

  it("supports tx hash and block filters", () => {
    repository.upsertTransfers([
      buildEvent({
        transactionHash:
          "0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
        blockNumber: 100,
        logIndex: 0
      }),
      buildEvent({
        transactionHash:
          "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
        blockNumber: 200,
        logIndex: 1
      })
    ]);

    const byTx = repository.queryTransfers({
      txHash:
        "0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
    });
    expect(byTx).toHaveLength(1);
    expect(byTx[0].blockNumber).toBe(100);

    const byRange = repository.queryTransfers({ minBlock: 150, maxBlock: 220 });
    expect(byRange).toHaveLength(1);
    expect(byRange[0].blockNumber).toBe(200);
  });

  it("stores and retrieves checkpoint cursor", () => {
    expect(repository.getNextBlock()).toBeNull();
    repository.setNextBlock(7000001);
    expect(repository.getNextBlock()).toBe(7000001);
    expect(repository.getLastProcessedBlock()).toBe(7000000);
  });
});
