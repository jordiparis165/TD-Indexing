export interface TransferEvent {
  transactionHash: string;
  blockNumber: number;
  blockTimestamp: number;
  logIndex: number;
  tokenAddress: string;
  from: string;
  to: string;
  value: bigint;
}

export interface TransferEventDto {
  transactionHash: string;
  blockNumber: number;
  blockTimestamp: number;
  logIndex: number;
  tokenAddress: string;
  from: string;
  to: string;
  value: string;
}

export const toTransferEventDto = (event: TransferEvent): TransferEventDto => ({
  ...event,
  value: event.value.toString()
});
