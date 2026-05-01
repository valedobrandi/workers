export type Operation = "read" | "write";

export interface BaseContract {
  operation: Operation;
  target_files: string[];
  constraints?: string[];
}

export interface WriteContract extends BaseContract {
  operation: "write";
  instructions: string;
}

export interface ReadContract extends BaseContract {
  operation: "read";
}

export type Contract = WriteContract | ReadContract;