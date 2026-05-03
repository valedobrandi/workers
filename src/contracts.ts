export interface WorkerContract {
  task: string;
  context_needed: string[];
  expected_output: string;
  success_criteria: string;
  constraints?: string[];
}

export type Contract = WorkerContract;

export interface DeliveryReport {
  success: boolean;
  summary: string;
  findings?: string[];
  artifacts?: string[];  // file paths created/modified
  error?: string;        // if success=false
}