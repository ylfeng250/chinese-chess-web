/**
 * Agent 对弈演示 - 两个 LLM Agent 自动对弈
 *
 * 本脚本演示两个大语言模型 AI Agent 自动进行中国象棋对弈。
 * 使用 OpenAI 兼容 API 进行走棋决策。
 *
 * 环境变量：
 *   - OPENAI_API_KEY: API 密钥
 *   - OPENAI_BASE_URL: 可选，自定义 API 端点（兼容服务）
 *   - OPENAI_MODEL: 可选，模型名称（默认: gpt-4o）
 *   - SERVER_URL: 游戏服务器地址（默认: http://localhost:3000）
 *
 * 使用方法：
 *   1. 启动服务器: npm run dev
 *   2. 设置 API 密钥: export OPENAI_API_KEY=your-key
 *   3. 运行脚本: npx tsx scripts/agent-demo.ts
 */

import { LLMAgent } from "../src/agent";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:3000";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "sk-sp-2a573538e2564f2ea4dd1ea4d21a5be4";
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || "https://coding.dashscope.aliyuncs.com/v1";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "qwen3.5-plus";

async function main() {
  console.log("=== 中国象棋 LLM Agent 对弈演示 ===\n");
  console.log(`服务器地址: ${SERVER_URL}`);
  console.log(`API 端点: ${OPENAI_BASE_URL}`);
  console.log(`使用模型: ${OPENAI_MODEL}`);
  console.log();

  if (!OPENAI_API_KEY) {
    console.error("警告: OPENAI_API_KEY 未设置，Agent 将使用随机走法作为后备");
    console.error();
  }

  // 创建红方 Agent
  const redAgent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "红方LLM",
    apiKey: OPENAI_API_KEY || "dummy-key",
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
    autoReconnect: false,
  });

  // 创建黑方 Agent
  const blackAgent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "黑方LLM",
    apiKey: OPENAI_API_KEY || "dummy-key",
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
    autoReconnect: false,
  });

  // 连接两个 Agent
  try {
    await Promise.all([redAgent.connect(), blackAgent.connect()]);
    console.log("两个 Agent 已成功连接！\n");
  } catch (error) {
    console.error("连接失败:", error);
    console.error("\n请确保服务器正在运行: npm run dev");
    process.exit(1);
  }

  // 红方创建房间
  console.log("红方LLM 正在创建房间...");
  redAgent.createRoom(0); // 0 = 红方

  // 等待房间创建完成
  await new Promise((resolve) => setTimeout(resolve, 500));

  const redState = redAgent.getState();
  if (!redState.roomId) {
    console.error("创建房间失败");
    process.exit(1);
  }

  const roomId = redState.roomId;
  console.log(`房间已创建: ${roomId}\n`);

  // 黑方加入房间
  console.log(`黑方LLM 正在加入房间 ${roomId}...`);
  blackAgent.joinRoom(roomId);

  // 等待游戏结束，最多 10 分钟
  const maxWaitTime = 10 * 60 * 1000; // 10 分钟
  const checkInterval = 1000; // 1 秒
  let elapsedTime = 0;

  const checkGameEnd = setInterval(() => {
    elapsedTime += checkInterval;

    const redState = redAgent.getState();
    const blackState = blackAgent.getState();

    // 检查游戏是否结束
    if (!redState.isGameActive && !blackState.isGameActive && elapsedTime > 2000) {
      console.log("\n=== 游戏结束 ===");
      clearInterval(checkGameEnd);

      // 断开两个 Agent 连接
      setTimeout(() => {
        redAgent.disconnect();
        blackAgent.disconnect();
        process.exit(0);
      }, 1000);
    }

    // 超时检查
    if (elapsedTime >= maxWaitTime) {
      console.log("\n=== 超时 - 游戏时间过长 ===");
      clearInterval(checkGameEnd);
      redAgent.disconnect();
      blackAgent.disconnect();
      process.exit(0);
    }
  }, checkInterval);

  // 优雅退出处理
  process.on("SIGINT", () => {
    console.log("\n正在退出...");
    clearInterval(checkGameEnd);
    redAgent.disconnect();
    blackAgent.disconnect();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    console.log("\n正在退出...");
    clearInterval(checkGameEnd);
    redAgent.disconnect();
    blackAgent.disconnect();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error("致命错误:", error);
  process.exit(1);
});