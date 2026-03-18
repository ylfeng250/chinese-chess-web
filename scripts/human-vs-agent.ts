/**
 * 人机对战 - 人类玩家与 LLM AI 对弈
 *
 * 本脚本允许人类玩家通过浏览器与大语言模型 AI 进行中国象棋对弈。
 * Agent 会自动加入房间并进行对弈，支持流式输出思考过程。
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
 *   3. 运行脚本（创建新房间）: npx tsx scripts/human-vs-agent.ts
 *   4. 或者加入指定房间: npx tsx scripts/human-vs-agent.ts <房间ID>
 *   5. 在浏览器中打开: http://localhost:3000/game/<房间ID>
 *
 * 对局保存：
 *   对局结束后会自动保存到 games/ 目录，文件名格式: YYYY-MM-DD_HH-mm-ss_vs_<对手>.json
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
 * 保存对局记录到文件
 */
function saveGameRecord(record: GameRecord): string {
  // 确保 games 目录存在
  const gamesDir = path.join(process.cwd(), "games");
  if (!fs.existsSync(gamesDir)) {
    fs.mkdirSync(gamesDir, { recursive: true });
  }

  // 生成文件名：时间_vs_对手
  const startTime = new Date(record.startTime);
  const timeStr = startTime.toISOString()
    .replace(/:/g, "-")
    .replace(/\.\d{3}Z$/, "")
    .replace("T", "_");

  // 确定对手名称（清理文件名中的特殊字符）
  const opponent = (record.redPlayer === "AI-Agent" ? record.blackPlayer : record.redPlayer)
    .replace(/[<>:"/\\|?*]/g, "_");

  const resultStr = record.result === "draw" ? "和棋" :
    (record.result === "red" ? "红胜" : "黑胜");

  const filename = `${timeStr}_vs_${opponent}_${resultStr}.json`;
  const filepath = path.join(gamesDir, filename);

  // 保存为 JSON 文件
  fs.writeFileSync(filepath, JSON.stringify(record, null, 2), "utf-8");

  return filepath;
}

/**
 * 生成人类可读的棋谱
 */
function generateReadableRecord(record: GameRecord): string {
  const lines: string[] = [];

  lines.push("=".repeat(50));
  lines.push("中国象棋对局记录");
  lines.push("=".repeat(50));
  lines.push("");
  lines.push(`开始时间: ${new Date(record.startTime).toLocaleString("zh-CN")}`);
  if (record.endTime) {
    lines.push(`结束时间: ${new Date(record.endTime).toLocaleString("zh-CN")}`);
  }
  lines.push("");
  lines.push(`红方: ${record.redPlayer}`);
  lines.push(`黑方: ${record.blackPlayer}`);
  lines.push("");

  if (record.result) {
    const resultText = record.result === "draw" ? "和棋" :
      (record.result === "red" ? "红方胜" : "黑方胜");
    lines.push(`结果: ${resultText}`);
    if (record.reason) {
      lines.push(`原因: ${record.reason}`);
    }
  }
  lines.push("");
  lines.push("-".repeat(50));
  lines.push("走法记录:");
  lines.push("-".repeat(50));

  record.moves.forEach((move) => {
    const sideText = move.side === "red" ? "红" : "黑";
    let moveLine = `${move.moveNumber}. [${sideText}方] ${move.ucciMove}`;
    if (move.thinking) {
      moveLine += ` - ${move.thinking}`;
    }
    lines.push(moveLine);
  });

  lines.push("");
  lines.push("-".repeat(50));
  lines.push("FEN 记录:");
  lines.push("-".repeat(50));
  lines.push(`初始: ${record.initialFen}`);
  if (record.finalFen) {
    lines.push(`终局: ${record.finalFen}`);
  }
  lines.push("");
  lines.push("=".repeat(50));

  return lines.join("\n");
}

async function main() {
  const roomIdFromArgs = process.argv[2];

  console.log("=".repeat(50));
  console.log("人机对战：人类 vs LLM Agent");
  console.log("=".repeat(50));
  console.log();
  console.log(`服务器地址: ${SERVER_URL}`);
  console.log(`API 端点: ${OPENAI_BASE_URL}`);
  console.log(`使用模型: ${OPENAI_MODEL}`);
  console.log();

  if (!OPENAI_API_KEY) {
    console.error("警告: OPENAI_API_KEY 未设置，Agent 将使用随机走法作为后备");
    console.error();
  }

  // 创建 AI Agent（启用详细思考和流式输出）
  const agent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "AI-Agent",
    apiKey: OPENAI_API_KEY || "dummy-key",
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
    autoReconnect: false,
    enableThinking: false,  // 启用详细思考
    streamOutput: true,    // 启用流式输出
  });

  // 设置流式输出回调
  agent.setStreamCallback((_chunk: string) => {
    // 流式输出已在 decideMove 中直接输出到控制台
    // 可以在这里添加额外的处理逻辑
  });

  // 连接服务器
  try {
    await agent.connect();
    console.log("✅ Agent 已成功连接！\n");
  } catch (error) {
    console.error("❌ 连接失败:", error);
    console.error("\n请确保服务器正在运行: npm run dev");
    process.exit(1);
  }

  if (roomIdFromArgs) {
    // 加入已有房间
    console.log(`正在加入房间: ${roomIdFromArgs}`);
    agent.joinRoom(roomIdFromArgs);
    console.log("\n请在浏览器中打开以下地址开始对弈:");
    console.log(`  ${SERVER_URL}/game/${roomIdFromArgs}\n`);
  } else {
    // 创建新房间 - Agent 执黑方，人类执红方
    console.log("正在创建新房间...");
    console.log("对弈设定: 人类（红方） vs AI（黑方）");
    agent.createRoom(1); // 1 = 黑方，人类将执红方

    await new Promise((resolve) => setTimeout(resolve, 500));

    const state = agent.getState();
    if (!state.roomId) {
      console.error("创建房间失败");
      process.exit(1);
    }

    console.log("\n" + "=".repeat(50));
    console.log(`房间 ID: ${state.roomId}`);
    console.log("=".repeat(50));
    console.log("\n请在浏览器中打开以下地址开始对弈:");
    console.log(`  ${SERVER_URL}/game/${state.roomId}\n`);
    console.log("等待人类玩家加入...\n");
  }

  // 等待游戏结束
  let gameEnded = false;

  const checkInterval = setInterval(() => {
    const state = agent.getState();

    // 检查游戏是否结束
    if (!state.isGameActive && state.currentFen && !gameEnded) {
      gameEnded = true;
      console.log("\n" + "=".repeat(50));
      console.log("对局结束，正在保存记录...");
      console.log("=".repeat(50));

      // 获取并保存对局记录
      const record = agent.getGameRecord();
      if (record) {
        try {
          // 保存 JSON 格式
          const jsonPath = saveGameRecord(record);
          console.log(`\n✅ 对局记录已保存: ${jsonPath}`);

          // 保存人类可读格式
          const readablePath = jsonPath.replace(".json", ".txt");
          fs.writeFileSync(readablePath, generateReadableRecord(record), "utf-8");
          console.log(`✅ 可读棋谱已保存: ${readablePath}`);
        } catch (error) {
          console.error("❌ 保存对局记录失败:", error);
        }
      }

      clearInterval(checkInterval);

      // 延迟断开连接，让用户看到保存信息
      setTimeout(() => {
        agent.disconnect();
        console.log("\n👋 感谢对弈！");
        process.exit(0);
      }, 1000);
    }

    // 检查连接状态
    if (!state.isConnected && !gameEnded) {
      console.log("\nAgent 已断开连接。");
      clearInterval(checkInterval);
      process.exit(0);
    }
  }, 1000);

  // 优雅退出处理
  const gracefulShutdown = () => {
    console.log("\n\n正在关闭 Agent...");

    // 如果游戏正在进行，尝试保存当前状态
    const state = agent.getState();
    const record = agent.getGameRecord();
    if (state.isGameActive && record && record.moves.length > 0) {
      console.log("对局未完成，正在保存当前进度...");
      record.endTime = new Date().toISOString();
      record.result = "draw";
      record.reason = "游戏中断";

      try {
        const jsonPath = saveGameRecord(record);
        console.log(`✅ 已保存当前进度: ${jsonPath}`);
      } catch (error) {
        console.error("保存进度失败:", error);
      }
    }

    clearInterval(checkInterval);
    agent.disconnect();
    process.exit(0);
  };

  process.on("SIGINT", gracefulShutdown);
  process.on("SIGTERM", gracefulShutdown);
}

main().catch((error) => {
  console.error("致命错误:", error);
  process.exit(1);
});