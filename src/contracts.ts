export interface WorkerContract {
  task: string;
  context_needed: string[];
  expected_output: string;
  success_criteria: string;
  constraints?: string[];
}

export type Contract = WorkerContract;