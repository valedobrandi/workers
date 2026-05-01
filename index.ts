import { isReadContract, isWriteContract } from "./contracts";

const MCP_TOOL = process.env.MCP_TOOL || process.argv[2];

async function main() {
  const input = JSON.parse(process.argv[3] || "{}");

  if (MCP_TOOL === "read_files") {
    if (isReadContract(input)) {
      await handleRead(input.target_files);
    } else {
      throw new Error("Invalid read_files contract");
    }
  } else if (MCP_TOOL === "write_files") {
    if (isWriteContract(input)) {
      await handleWrite(
        input.target_files,
        input.instructions,
        input.constraints
      );
    } else {
      throw new Error("Invalid write_files contract");
    }
  } else {
    throw new Error(`Unknown tool: ${MCP_TOOL}`);
  }
}

async function handleRead(target_files: string[]) {
  // read impl here
  console.log("READ:", target_files);
}

async function handleWrite(
  target_files: string[],
  instructions: string,
  constraints?: string[]
) {
  // write impl here
  console.log("WRITE:", target_files, instructions, constraints);
}

main().catch(console.error);
