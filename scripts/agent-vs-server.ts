/**
 * Agent vs Server Bot - 外部 Agent 与服务器内置 Agent 对战
 *
 * 本脚本演示外部 Agent 如何连接服务器并与内置的 Server Bot 进行对弈。
 *
 * 环境变量：
 *   - OPENAI_API_KEY: API 密钥
 *   - OPENAI_BASE_URL: 可选，自定义 API 端点
 *   - OPENAI_MODEL: 可选，模型名称
 *   - SERVER_URL: 游戏服务器地址（默认: http://localhost:3000）
 *
 * 使用方法：
 *   1. 启动服务器（会自动启动内置 Agent）: npm run dev
 *   2. 运行脚本: npx tsx scripts/agent-vs-server.ts
 */

import * as fs from "fs";
import * as path from "path";
import { LLMAgent } from "../src/agent";
import type { GameRecord } from "../src/agent/LLMAgent";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:3000";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "sk-sp-2a573538e2564f2ea4dd1ea4d21a5be4";
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || "https://coding.dashscope.aliyuncs.com/v1";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "qwen3.5-plus";

/**
 * 保存对局记录
 */
function saveGameRecord(record: GameRecord): string {
  const gamesDir = path.join(process.cwd(), "games");
  if (!fs.existsSync(gamesDir)) {
    fs.mkdirSync(gamesDir, { recursive: true });
  }

  const startTime = new Date(record.startTime);
  const timeStr = startTime.toISOString()
    .replace(/:/g, "-")
    .replace(/\.\d{3}Z$/, "")
    .replace("T", "_");

  const opponent = record.redPlayer === "External-Agent" ? record.blackPlayer : record.redPlayer;
  const resultStr = record.result === "draw" ? "和棋" :
    (record.result === "red" ? "红胜" : "黑胜");

  const filename = `${timeStr}_vs_${opponent}_${resultStr}.json`;
  const filepath = path.join(gamesDir, filename);

  fs.writeFileSync(filepath, JSON.stringify(record, null, 2), "utf-8");

  return filepath;
}

/**
 * 获取 Server Bot 状态
 */
async function getServerBotStatus(): Promise<{ enabled: boolean; name: string; roomId: string | null } | null> {
  try {
    const res = await fetch(`${SERVER_URL}/api/server-bot`);
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.error("获取 Server Bot 状态失败:", err);
  }
  return null;
}

async function main() {
  console.log("=".repeat(50));
  console.log("Agent vs Server Bot 对战演示");
  console.log("=".repeat(50));
  console.log();
  console.log(`服务器地址: ${SERVER_URL}`);
  console.log(`API 端点: ${OPENAI_BASE_URL}`);
  console.log(`使用模型: ${OPENAI_MODEL}`);
  console.log();

  // 检查 Server Bot 状态
  console.log("检查 Server Bot 状态...");
  const serverBotStatus = await getServerBotStatus();

  if (!serverBotStatus?.enabled) {
    console.error("❌ Server Bot 未启用或不可用");
    console.error("请确保:");
    console.error("  1. 服务器正在运行: npm run dev");
    console.error("  2. 已配置 OPENAI_API_KEY 环境变量");
    process.exit(1);
  }

  console.log(`✅ Server Bot "${serverBotStatus.name}" 已启用`);

  if (!serverBotStatus.roomId) {
    console.log("⚠️ Server Bot 正在准备房间，请稍候...");
    // 等待房间创建
    let retries = 0;
    while (!serverBotStatus.roomId && retries < 10) {
      await new Promise(r => setTimeout(r, 1000));
      const status = await getServerBotStatus();
      if (status?.roomId) {
        serverBotStatus.roomId = status.roomId;
        break;
      }
      retries++;
    }
  }

  if (!serverBotStatus.roomId) {
    console.error("❌ Server Bot 房间创建超时");
    process.exit(1);
  }

  console.log(`✅ Server Bot 房间: ${serverBotStatus.roomId}`);
  console.log();

  // 创建外部 Agent
  const agent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "External-Agent",
    apiKey: OPENAI_API_KEY || "dummy-key",
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
    autoReconnect: false,
    enableThinking: true,
    streamOutput: true,
  });

  // 连接服务器
  try {
    await agent.connect();
    console.log("✅ External Agent 已连接\n");
  } catch (error) {
    console.error("❌ 连接失败:", error);
    process.exit(1);
  }

  // 加入 Server Bot 的房间
  console.log(`正在加入房间 ${serverBotStatus.roomId}...`);
  agent.joinRoom(serverBotStatus.roomId);

  // 等待游戏结束
  let gameEnded = false;

  const checkInterval = setInterval(() => {
    const state = agent.getState();

    if (!state.isGameActive && state.currentFen && !gameEnded) {
      gameEnded = true;
      console.log("\n" + "=".repeat(50));
      console.log("对局结束");
      console.log("=".repeat(50));

      const record = agent.getGameRecord();
      if (record) {
        try {
          const jsonPath = saveGameRecord(record);
          console.log(`\n✅ 对局记录已保存: ${jsonPath}`);
        } catch (error) {
          console.error("保存对局记录失败:", error);
        }
      }

      clearInterval(checkInterval);

      setTimeout(() => {
        agent.disconnect();
        console.log("\n👋 对战结束！");
        process.exit(0);
      }, 1000);
    }

    if (!state.isConnected && !gameEnded) {
      console.log("\n连接已断开");
      clearInterval(checkInterval);
      process.exit(0);
    }
  }, 1000);

  // 优雅退出
  process.on("SIGINT", () => {
    console.log("\n正在退出...");
    clearInterval(checkInterval);
    agent.disconnect();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("\n正在退出...");
    clearInterval(checkInterval);
    agent.disconnect();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error("致命错误:", error);
  process.exit(1);
});