export type Operation = "read" | "write";

export type Skill =
  | "Debugging"
  | "TDD"
  | "Refactoring"
  | "Documentation"
  | "Migration"
  | "Analysis";

export interface BaseContract {
  task_id: string;
  operation: Operation;
  goal: string;
  target_files: string[];
  skill?: Skill;
  constraints?: string[];
}

export interface WriteContract extends BaseContract {
  operation: "write";
  instructions: string;
  expected_output: string;
}

export interface ReadContract extends BaseContract {
  operation: "read";
  expected_output: string;
}

export type Contract = WriteContract | ReadContract;