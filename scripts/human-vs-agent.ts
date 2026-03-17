/**
 * Human vs Agent - Play against the LLM AI
 *
 * This script allows a human to play against the LLM-based AI.
 * The agent will automatically join the room and play.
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
 *   3. Run this script: npx tsx scripts/human-vs-agent.ts <room-id>
 *   4. Open the game in browser: http://localhost:3000/game/<room-id>
 *
 * If room-id is not provided, the agent will create a new room.
 */

import { LLMAgent } from "../src/agent";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:3000";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o";

async function main() {
  const roomIdFromArgs = process.argv[2];

  console.log("=== Human vs LLM Agent ===\n");
  console.log(`Server: ${SERVER_URL}`);
  console.log(`API Base: ${OPENAI_BASE_URL}`);
  console.log(`Model: ${OPENAI_MODEL}`);
  console.log();

  if (!OPENAI_API_KEY) {
    console.error("Warning: OPENAI_API_KEY not set, agent will use random fallback");
    console.error();
  }

  // Create the agent
  const agent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "AI-Bot",
    apiKey: OPENAI_API_KEY || "dummy-key",
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
    autoReconnect: false,
  });

  // Connect to server
  try {
    await agent.connect();
    console.log("Agent connected successfully!\n");
  } catch (error) {
    console.error("Failed to connect:", error);
    console.error("\nMake sure the server is running with: npm run dev");
    process.exit(1);
  }

  if (roomIdFromArgs) {
    // Join existing room
    console.log(`Joining room: ${roomIdFromArgs}`);
    agent.joinRoom(roomIdFromArgs);
    console.log("\nOpen your browser to play:");
    console.log(`  http://${SERVER_URL.replace("http://", "")}/game/${roomIdFromArgs}\n`);
  } else {
    // Create new room - agent plays Black, human will be Red
    console.log("Creating new room for human (Red) vs AI (Black)...");
    agent.createRoom(1); // 1 = black side, human will be red

    await new Promise((resolve) => setTimeout(resolve, 500));

    const state = agent.getState();
    if (!state.roomId) {
      console.error("Failed to create room");
      process.exit(1);
    }

    console.log("\n=== Room Created ===");
    console.log(`Room ID: ${state.roomId}`);
    console.log("\nOpen your browser to play:");
    console.log(`  http://${SERVER_URL.replace("http://", "")}/game/${state.roomId}\n`);
    console.log("Waiting for human opponent to join...\n");
  }

  // Wait for game to complete
  const checkInterval = setInterval(() => {
    const state = agent.getState();

    if (!state.isGameActive && state.currentFen) {
      // Game has ended
      console.log("\nGame has ended. Disconnecting agent...");
      clearInterval(checkInterval);
      agent.disconnect();
      process.exit(0);
    }

    if (!state.isConnected) {
      console.log("\nAgent disconnected.");
      clearInterval(checkInterval);
      process.exit(0);
    }
  }, 2000);

  // Handle graceful shutdown
  process.on("SIGINT", () => {
    console.log("\nShutting down agent...");
    clearInterval(checkInterval);
    agent.disconnect();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("\nShutting down agent...");
    clearInterval(checkInterval);
    agent.disconnect();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
