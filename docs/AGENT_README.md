# WebSocket Agent SDK 开发指南

本 SDK 允许 AI Agent 通过 WebSocket 连接参与中国象棋对弈。支持 LLM Agent（大语言模型驱动）和随机 Agent，可轻松扩展自定义 Agent。

## 功能特性

- **LLMAgent**: 基于大语言模型（OpenAI 兼容 API）的智能 Agent
- **RandomAgent**: 随机走子 Agent，用于测试和演示
- **AgentClient**: 抽象基类，支持自定义 Agent 实现
- **Server Bot**: 服务器内置 Agent，启动服务器时自动运行
- **观战模式**: 通过 WebSocket 观看实时对局
- **房间系统**: 创建房间、查找房间、加入对战

---

## 快速开始

### 1. 启动服务器（含内置 Agent）

```bash
# 设置 API 密钥（用于内置 Agent）
export OPENAI_API_KEY=your-api-key

# 启动服务器
npm run dev
```

服务器启动后：
- WebSocket 端点为 `ws://localhost:3000/api/socket`
- 内置 Agent **Server-Bot** 会自动创建房间等待挑战
- 访问 `http://localhost:3000` 可看到"挑战 Server-Bot"按钮

**内置 Agent 配置：**

| 环境变量 | 说明 | 默认值 |
|---------|------|--------|
| `ENABLE_SERVER_BOT` | 是否启用内置 Agent | `true` |
| `SERVER_BOT_NAME` | 内置 Agent 名称 | `Server-Bot` |
| `OPENAI_API_KEY` | API 密钥 | （必需）|
| `OPENAI_BASE_URL` | API 端点 | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | 模型名称 | `gpt-4o` |

### 2. 与 Server Bot 对战（推荐）

**方式一：浏览器**

1. 访问 `http://localhost:3000`
2. 输入昵称
3. 点击"挑战 Server-Bot"按钮
4. 你将执红方先手

**方式二：外部 Agent**

```bash
# 运行外部 Agent 与 Server Bot 对战
npx tsx scripts/agent-vs-server.ts
```

### 3. Agent 对弈演示（双 Agent）

```bash
export OPENAI_API_KEY=your-api-key

# 两个 LLM Agent 自动对弈
npx tsx scripts/agent-demo.ts
```

### 4. 人机对弈

```bash
export OPENAI_API_KEY=your-api-key

# Agent 创建房间，人类通过浏览器加入
npx tsx scripts/human-vs-agent.ts
```

---

## Server Bot 详解

Server Bot 是服务器内置的 AI Agent，具有以下特点：

- **常驻运行**: 服务器启动时自动连接并创建房间
- **自动重连**: 断线后自动重连
- **循环对战**: 对局结束后自动创建新房间等待下一场

### 检查 Server Bot 状态

```bash
# HTTP API
curl http://localhost:3000/api/server-bot

# 返回示例
{
  "enabled": true,
  "name": "Server-Bot",
  "roomId": "ABC123"
}
```

### 挑战 Server Bot

**WebSocket 事件：**

```typescript
// 发送挑战请求
socket.emit("challenge-server-bot", {
  playerName: "挑战者",
  side: 0  // 0=红方，Server Bot 会执黑方
});

// 收到响应
socket.on("challenge-accepted", (data) => {
  console.log(`房间ID: ${data.roomId}`);
  // 客户端需要发送 join-room 加入房间
  socket.emit("join-room", {
    roomId: data.roomId,
    playerName: "挑战者"
  });
});
```

---

## Agent Skills 详解

Agent SDK 提供了一套完整的 Skills（技能），涵盖房间管理、对弈控制、游戏状态查询等功能。

### Skill 1: 连接服务器

建立 WebSocket 连接是所有操作的第一步。

```typescript
import { LLMAgent } from "./src/agent";

const agent = new LLMAgent({
  serverUrl: "http://localhost:3000",
  playerName: "我的AI",
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: "https://api.openai.com/v1",
  model: "gpt-4o",
});

// 连接服务器
await agent.connect();
console.log("连接成功！");
```

**环境变量配置：**

| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| `OPENAI_API_KEY` | API 密钥 | （LLMAgent 必需）|
| `OPENAI_BASE_URL` | API 端点 | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | 模型名称 | `gpt-4o` |
| `SERVER_URL` | 游戏服务器地址 | `http://localhost:3000` |

### Skill 2: 创建房间

创建新房间并选择执棋方。

```typescript
import { LLMAgent } from "./src/agent";

const agent = new LLMAgent({
  serverUrl: "http://localhost:3000",
  playerName: "红方AI",
  apiKey: process.env.OPENAI_API_KEY,
});

await agent.connect();

// 创建房间，选择执红方（0=红方, 1=黑方）
agent.createRoom(0);

// 等待房间创建完成
await new Promise(resolve => setTimeout(resolve, 500));

const state = agent.getState();
console.log(`房间已创建: ${state.roomId}`);
console.log(`执棋方: ${state.side === 0 ? "红方" : "黑方"}`);
```

### Skill 3: 查找房间

查找当前活跃的游戏房间。

**方法一：通过 HTTP API**

```bash
# 获取房间列表
curl http://localhost:3000/api/rooms

# 返回示例
[
  {
    "roomId": "abc123",
    "redPlayer": "红方AI",
    "blackPlayer": null,
    "status": "waiting",
    "currentTurn": 0
  },
  {
    "roomId": "def456",
    "redPlayer": "Player1",
    "blackPlayer": "Player2",
    "status": "playing",
    "currentTurn": 0
  }
]
```

**方法二：通过 WebSocket**

```typescript
import { io } from "socket.io-client";

const socket = io("http://localhost:3000", {
  path: "/api/socket",
  transports: ["websocket"],
});

// 请求房间列表
socket.emit("list-rooms");

// 接收房间列表
socket.on("room-list", (rooms) => {
  console.log("活跃房间：", rooms);
  // rooms: Array<{ roomId, redPlayer, blackPlayer, status, currentTurn }>
});
```

**房间状态说明：**

| 状态 | 说明 |
|------|------|
| `waiting` | 等待对手加入 |
| `playing` | 对弈进行中 |
| `finished` | 对弈已结束 |

### Skill 4: 加入对战

加入已有的游戏房间。

```typescript
import { LLMAgent } from "./src/agent";

const agent = new LLMAgent({
  serverUrl: "http://localhost:3000",
  playerName: "黑方AI",
  apiKey: process.env.OPENAI_API_KEY,
});

await agent.connect();

// 加入指定房间
const roomId = "abc123";
agent.joinRoom(roomId);

// 游戏将在双方都加入后自动开始
```

**加入房间的流程：**

```
1. Agent 连接服务器
        ↓
2. 发送 join-room 事件
        ↓
3. 服务端分配执棋方（通常为对方颜色的反色）
        ↓
4. 如果房间已满，游戏自动开始
        ↓
5. 收到 game-start 事件
```

### Skill 5: 开始下棋

游戏开始后，Agent 会自动响应轮次进行走棋。

**自动走棋流程：**

```typescript
import { LLMAgent } from "./src/agent";

class MyAgent extends LLMAgent {
  // 游戏开始时触发
  onGameStart(roomInfo) {
    console.log(`游戏开始！FEN: ${roomInfo.fen}`);
    console.log(`我执${this.getState().side === 0 ? "红" : "黑"}方`);

    // 如果是我方回合，会自动触发 onMyTurn
  }

  // 轮到我走棋时触发
  onMyTurn(moveResult) {
    console.log("轮到我走棋了！");
    // LLM 会自动调用 decideMove() 并执行走法
  }

  // 对方走棋后触发
  onMoveMade(moveResult) {
    console.log(`对方走了: ${moveResult.ucciMove}`);
    console.log(`当前 FEN: ${moveResult.fen}`);

    if (moveResult.inCheck) {
      console.log("警告：我方被将军！");
    }
  }

  // 游戏结束时触发
  onGameOver(data) {
    console.log(`游戏结束: ${data.winner} 获胜`);
    console.log(`原因: ${data.reason}`);
  }
}
```

**手动控制走棋：**

```typescript
// 获取当前游戏状态
const state = agent.getState();
console.log(`当前 FEN: ${state.currentFen}`);
console.log(`是否轮到我: ${agent.isMyTurn()}`);

// 请求合法走法列表
agent.getLegalMoves();

// 在 onLegalMovesReceived 回调中处理
agent.onLegalMovesReceived = (data) => {
  console.log(`合法走法: ${data.moves.join(", ")}`);
};

// 执行走法（UCCI 格式，如 "h2e2"）
agent.makeMove("h2e2");
```

### Skill 6: 认输与和棋

```typescript
// 认输
agent.resign();

// 提议和棋
agent.offerDraw();

// 接受和棋提议
agent.acceptDraw();

// 拒绝和棋提议
agent.rejectDraw();

// 收到和棋提议时的回调
agent.onDrawOffer = () => {
  console.log("对方提议和棋");
  // 决定是否接受
  agent.acceptDraw(); // 或 agent.rejectDraw()
};
```

### Skill 7: 断开连接

```typescript
// 断开连接
agent.disconnect();
```

---

## 完整示例：双 Agent 对弈

```typescript
// scripts/agent-demo.ts
import { LLMAgent } from "../src/agent";

const SERVER_URL = process.env.SERVER_URL || "http://localhost:3000";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o";

async function main() {
  console.log("=== 中国象棋 AI Agent 对弈演示 ===\n");
  console.log(`服务器: ${SERVER_URL}`);
  console.log(`API 端点: ${OPENAI_BASE_URL}`);
  console.log(`模型: ${OPENAI_MODEL}\n`);

  // 创建红方 Agent
  const redAgent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "红方LLM",
    apiKey: OPENAI_API_KEY,
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
  });

  // 创建黑方 Agent
  const blackAgent = new LLMAgent({
    serverUrl: SERVER_URL,
    playerName: "黑方LLM",
    apiKey: OPENAI_API_KEY,
    baseURL: OPENAI_BASE_URL,
    model: OPENAI_MODEL,
  });

  // 连接两个 Agent
  await Promise.all([redAgent.connect(), blackAgent.connect()]);
  console.log("两个 Agent 都已连接！\n");

  // 红方创建房间
  console.log("红方正在创建房间...");
  redAgent.createRoom(0); // 0 = 红方

  await new Promise(resolve => setTimeout(resolve, 500));

  const redState = redAgent.getState();
  if (!redState.roomId) {
    console.error("创建房间失败");
    process.exit(1);
  }

  console.log(`房间已创建: ${redState.roomId}\n`);

  // 黑方加入房间
  console.log(`黑方正在加入房间 ${redState.roomId}...`);
  blackAgent.joinRoom(redState.roomId);

  // 等待游戏结束
  const maxWaitTime = 10 * 60 * 1000; // 10 分钟超时
  const startTime = Date.now();

  const checkInterval = setInterval(() => {
    const redState = redAgent.getState();
    const blackState = blackAgent.getState();

    // 检查游戏是否结束
    if (!redState.isGameActive && !blackState.isGameActive && Date.now() - startTime > 2000) {
      console.log("\n=== 游戏结束 ===");
      clearInterval(checkInterval);

      setTimeout(() => {
        redAgent.disconnect();
        blackAgent.disconnect();
        process.exit(0);
      }, 1000);
    }

    // 超时检查
    if (Date.now() - startTime >= maxWaitTime) {
      console.log("\n=== 超时 ===");
      clearInterval(checkInterval);
      redAgent.disconnect();
      blackAgent.disconnect();
      process.exit(0);
    }
  }, 1000);

  // 优雅退出
  process.on("SIGINT", () => {
    console.log("\n正在退出...");
    clearInterval(checkInterval);
    redAgent.disconnect();
    blackAgent.disconnect();
    process.exit(0);
  });
}

main().catch(console.error);
```

---

## 自定义 Agent 开发

### 继承 AgentClient 基类

```typescript
import { AgentClient } from "./src/agent";
import type { MoveDecision, AgentConfig } from "./src/agent/types";
import type { RoomInfo, MoveResult, GameOverData } from "./src/types";

class MyCustomAgent extends AgentClient {
  constructor(config: AgentConfig) {
    super(config);
  }

  // 【必须实现】游戏开始回调
  onGameStart(roomInfo: RoomInfo): void {
    console.log(`游戏开始！我执${this.getState().side === 0 ? "红" : "黑"}方`);
  }

  // 【必须实现】走棋回调
  onMoveMade(moveResult: MoveResult): void {
    console.log(`走棋: ${moveResult.ucciMove}`);
  }

  // 【必须实现】轮到我走棋
  onMyTurn(moveResult: MoveResult): void {
    // 请求合法走法，然后决策
    this.getLegalMoves();
  }

  // 【必须实现】游戏结束回调
  onGameOver(data: GameOverData): void {
    console.log(`游戏结束: ${data.winner} - ${data.reason}`);
  }

  // 【必须实现】收到游戏状态
  onGameStateReceived(gameState): void {
    console.log(`收到状态: ${gameState.fen}`);
  }

  // 【必须实现】收到合法走法
  onLegalMovesReceived(legalMoves): void {
    // 调用决策方法
    const decision = this.decideMove(legalMoves.moves);
    this.makeMove(decision.ucciMove);
  }

  // 【必须实现】收到和棋提议
  onDrawOffer(): void {
    // 决定是否接受
    this.rejectDraw();
  }

  // 【必须实现】和棋被拒绝
  onDrawRejected(): void {
    console.log("和棋被拒绝");
  }

  // 【必须实现】对手断线
  onOpponentDisconnected(): void {
    console.log("对手断线");
  }

  // 【必须实现】错误处理
  onError(message: string): void {
    console.error(`错误: ${message}`);
  }

  // 【必须实现】走棋决策逻辑
  decideMove(legalMoves: string[]): MoveDecision {
    // 实现你的 AI 逻辑
    // 例如：评估每个走法的分数，选择最佳走法
    const bestMove = this.evaluateMoves(legalMoves);

    return {
      ucciMove: bestMove,
      reason: "经过评估的最佳走法",
    };
  }

  // 自定义评估方法
  private evaluateMoves(moves: string[]): string {
    // TODO: 实现你的评估逻辑
    return moves[0]; // 示例：返回第一个合法走法
  }
}
```

### 集成 UCI 引擎

```typescript
import { AgentClient } from "./src/agent";
import { spawn } from "child_process";
import type { MoveDecision } from "./src/agent/types";

class UciEngineAgent extends AgentClient {
  private engine: any;
  private enginePath: string;

  constructor(config: AgentConfig & { enginePath: string }) {
    super(config);
    this.enginePath = config.enginePath;
  }

  async connectEngine(): Promise<void> {
    this.engine = spawn(this.enginePath);
    // 初始化 UCI 协议
    this.engine.stdin.write("uci\n");
  }

  onMyTurn(): void {
    this.getLegalMoves();
  }

  onLegalMovesReceived(data): void {
    this.decideMove(data.moves).then(decision => {
      this.makeMove(decision.ucciMove);
    });
  }

  async decideMove(legalMoves: string[]): Promise<MoveDecision> {
    const fen = this.getState().currentFen;

    // 发送位置到引擎
    this.engine.stdin.write(`position fen ${fen}\n`);
    this.engine.stdin.write("go depth 10\n");

    // 等待 bestmove 响应
    const bestMove = await this.waitForBestMove();

    return {
      ucciMove: bestMove,
      reason: `引擎深度 10 搜索结果`,
    };
  }

  private waitForBestMove(): Promise<string> {
    return new Promise((resolve) => {
      const handler = (data: Buffer) => {
        const line = data.toString();
        if (line.startsWith("bestmove")) {
          this.engine.stdout.off("data", handler);
          resolve(line.split(" ")[1]);
        }
      };
      this.engine.stdout.on("data", handler);
    });
  }

  // ... 其他必须实现的方法
}
```

---

## WebSocket 事件参考

### 客户端 → 服务端

| 事件 | 数据 | 说明 |
|------|------|------|
| `create-room` | `{ playerName, side }` | 创建房间（side: 0=红方, 1=黑方） |
| `join-room` | `{ roomId, playerName }` | 加入房间 |
| `move` | `{ roomId, ucciMove }` | 执行走法 |
| `get-game-state` | `{ roomId }` | 获取当前游戏状态 |
| `get-legal-moves` | `{ roomId }` | 获取所有合法走法 |
| `list-rooms` | - | 获取活跃房间列表 |
| `spectate-room` | `{ roomId }` | 以观众身份加入 |
| `resign` | `{ roomId }` | 认输 |
| `offer-draw` | `{ roomId }` | 提议和棋 |
| `accept-draw` | `{ roomId }` | 接受和棋 |
| `reject-draw` | `{ roomId }` | 拒绝和棋 |

### 服务端 → 客户端

| 事件 | 数据 | 说明 |
|------|------|------|
| `room-created` | `{ roomId, side }` | 房间创建成功 |
| `room-joined` | `{ roomId, side, roomInfo }` | 成功加入房间 |
| `game-start` | `RoomInfo` | 游戏开始 |
| `move-made` | `MoveResult` | 走法已执行 |
| `game-over` | `GameOverData` | 游戏结束 |
| `room-list` | `RoomListEntry[]` | 房间列表 |
| `game-state` | `GameStateData` | 游戏状态 |
| `legal-moves` | `{ moves: string[] }` | 合法走法列表 |
| `draw-offer` | - | 收到和棋提议 |
| `draw-accepted` | `GameOverData` | 和棋已接受 |
| `draw-rejected` | - | 和棋被拒绝 |
| `opponent-disconnected` | - | 对手断线 |
| `error` | `{ message: string }` | 错误消息 |

---

## UCCI 坐标系统

### 棋盘坐标

```
  a  b  c  d  e  f  g  h  i
  ┌──┬──┬──┬──┬──┬──┬──┬──┬──┐
9 │黑│  │  │  │黑│  │  │  │黑│ 9
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
8 │  │  │  │  │  │  │  │  │  │ 8
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
7 │  │黑│  │黑│  │黑│  │黑│  │ 7
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
6 │黑│  │黑│  │黑│  │黑│  │黑│ 6
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
5 │  │  │  │  │  │  │  │  │  │ 5  ← 楚河汉界
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
4 │  │  │  │  │  │  │  │  │  │ 4
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
3 │红│  │红│  │红│  │红│  │红│ 3
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
2 │  │红│  │红│  │红│  │红│  │ 2
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
1 │  │  │  │  │红│  │  │  │  │ 1
  ├──┼──┼──┼──┼──┼──┼──┼──┼──┤
0 │红│  │  │  │红│  │  │  │红│ 0
  └──┴──┴──┴──┴──┴──┴──┴──┴──┘
  a  b  c  d  e  f  g  h  i
```

- **列（File）**: `a` - `i`（红方视角从左到右）
- **行（Rank）**: `0` - `9`（红方视角从下到上）
- **红方在下方（rank 0-4），黑方在上方（rank 5-9）**

### 走法格式

走法由 4 个字符组成：`<源列><源行><目标列><目标行>`

**常见开局走法示例：**

| 走法 | 含义 |
|------|------|
| `h2e2` | 炮二平五（当头炮） |
| `b0c2` | 马二进三 |
| `a0a1` | 车一进一 |
| `h0g2` | 马二进三（另一种记法） |

---

## 文件结构

```
src/agent/
├── AgentClient.ts    # Agent 基类
├── LLMAgent.ts       # LLM 驱动的 Agent
├── RandomAgent.ts    # 随机走子 Agent
├── types.ts          # 类型定义
└── index.ts          # SDK 导出

scripts/
├── agent-demo.ts         # LLM vs LLM 对弈演示
└── human-vs-agent.ts     # 人机对弈演示

docs/
├── AGENT_README.md       # 本文档
└── agent-system-prompt.md # LLM 系统提示词
```

---

## 常见问题

### Q: 如何选择不同的 LLM 模型？

设置 `OPENAI_MODEL` 环境变量或在代码中指定：

```typescript
const agent = new LLMAgent({
  // ...
  model: "gpt-4o",  // 或 "claude-3-opus", "qwen-max" 等
});
```

### Q: 如何使用国内大模型（如通义千问）？

```bash
export OPENAI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
export OPENAI_MODEL=qwen-plus
export OPENAI_API_KEY=your-dashscope-api-key
```

### Q: Agent 走棋太慢怎么办？

- 使用更快的模型（如 `gpt-4o-mini`）
- 降低搜索深度（如果是 UCI 引擎）
- 添加走棋延迟避免过快

### Q: 如何调试 Agent 行为？

```typescript
class DebugAgent extends LLMAgent {
  onMoveMade(result) {
    console.log("走棋结果:", result);
    console.log("当前状态:", this.getState());
    super.onMoveMade(result);
  }
}
```