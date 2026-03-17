/**
 * Agent Demo - Two LLM Agents Playing Against Each Other
 *
 * This script demonstrates two LLM AI agents playing Chinese Chess automatically.
 * Uses OpenAI compatible API for move decisions.
 *
 * Environment variables:
 *   - OPENAI_API_KEY: Your API key
 *   - OPENAI_BASE_URL: Optional custom API endpoint (for compatible services)
 *   - OPENAI_MODEL: Optional model name (default: gpt-4o)
 *   - SERVER_URL: Game server URL (default: http://localhost:3000)
 *
 * Usage:
 *   1. Start the server: npm run dev
 *   2. Set your API key: export OPENAI_API_KEY=your-key
 *   3. Run this script: npx tsx scripts/agent-demo.ts
 */

import { LLMAgent } from "../src/agent";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:3000";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "sk-sp-2a573538e2564f2ea4dd1ea4d21a5be4";
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || "https://coding.dashscope.aliyuncs.com/v1";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "qwen3.5-plus";

async function main() {
  console.log("=== Chinese Chess LLM Agent Demo ===\n");
  console.log(`Server: ${SERVER_URL}`);
  console.log(`API Base: ${OPENAI_BASE_URL}`);
  console.log(`Model: ${OPENAI_MODEL}`);
  console.log();

  if (!OPENAI_API_KEY) {
    console.error("Warning: OPENAI_API_KEY not set, agents will use random fallback");
    console.error();
  }

  // Create two LLM agents
  const redAgent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "Red-LLM",
    apiKey: OPENAI_API_KEY || "dummy-key",
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
    autoReconnect: false,
  });

  const blackAgent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "Black-LLM",
    apiKey: OPENAI_API_KEY || "dummy-key",
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
    autoReconnect: false,
  });

  // Connect both agents
  try {
    await Promise.all([redAgent.connect(), blackAgent.connect()]);
    console.log("Both agents connected successfully!\n");
  } catch (error) {
    console.error("Failed to connect:", error);
    console.error("\nMake sure the server is running with: npm run dev");
    process.exit(1);
  }

  // Create a room with Red agent
  console.log("Red-LLM creating room...");
  redAgent.createRoom(0); // 0 = red side

  // Wait for room creation
  await new Promise((resolve) => setTimeout(resolve, 500));

  const redState = redAgent.getState();
  if (!redState.roomId) {
    console.error("Failed to create room");
    process.exit(1);
  }

  const roomId = redState.roomId;
  console.log(`Room created: ${roomId}\n`);

  // Join the room with Black agent
  console.log(`Black-LLM joining room ${roomId}...`);
  blackAgent.joinRoom(roomId);

  // Wait for game to complete or timeout after 10 minutes
  const maxWaitTime = 10 * 60 * 1000; // 10 minutes
  const checkInterval = 1000; // 1 second
  let elapsedTime = 0;

  const checkGameEnd = setInterval(() => {
    elapsedTime += checkInterval;

    const redState = redAgent.getState();
    const blackState = blackAgent.getState();

    // Check if game is over
    if (!redState.isGameActive && !blackState.isGameActive && elapsedTime > 2000) {
      console.log("\n=== Game Finished ===");
      clearInterval(checkGameEnd);

      // Disconnect both agents
      setTimeout(() => {
        redAgent.disconnect();
        blackAgent.disconnect();
        process.exit(0);
      }, 1000);
    }

    // Timeout check
    if (elapsedTime >= maxWaitTime) {
      console.log("\n=== Timeout - Game took too long ===");
      clearInterval(checkGameEnd);
      redAgent.disconnect();
      blackAgent.disconnect();
      process.exit(0);
    }
  }, checkInterval);

  // Handle graceful shutdown
  process.on("SIGINT", () => {
    console.log("\nShutting down...");
    clearInterval(checkGameEnd);
    redAgent.disconnect();
    blackAgent.disconnect();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("\nShutting down...");
    clearInterval(checkGameEnd);
    redAgent.disconnect();
    blackAgent.disconnect();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
