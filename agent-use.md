# Agent 对弈方案

## 概述

本文档描述如何为当前中国象棋项目开发 Agent WebSocket Client，实现两个 AI Agent 之间的自动对弈。

## 架构设计

```
┌─────────────────────────────────────────────────────────────┐
│                      Game Server                             │
│                   (server.ts + RoomManager)                  │
│                     WebSocket: /api/socket                   │
└─────────────────────┬───────────────────┬───────────────────┘
                      │                   │
          ┌───────────▼────────┐ ┌────────▼──────────┐
          │   Agent Client A   │ │   Agent Client B  │
          │   (执红/黑棋)       │ │   (执黑/红棋)      │
          │                    │ │                    │
          │  ┌──────────────┐  │ │  ┌──────────────┐  │
          │  │ WebSocket    │  │ │  │ WebSocket    │  │
          │  │ Connection   │  │ │  │ Connection   │  │
          │  └──────┬───────┘  │ │  └──────┬───────┘  │
          │         │          │ │         │          │
          │  ┌──────▼───────┐  │ │  ┌──────▼───────┐  │
          │  │ Game State   │  │ │  │ Game State   │  │
          │  │ Manager      │  │ │  │ Manager      │  │
          │  └──────┬───────┘  │ │  └──────┬───────┘  │
          │         │          │ │         │          │
          │  ┌──────▼───────┐  │ │  ┌──────▼───────┐  │
          │  │ Chess Engine │  │ │  │ Chess Engine │  │
          │  │ (AI Decision)│  │ │  │ (AI Decision)│  │
          │  └──────────────┘  │ │  └──────────────┘  │
          └────────────────────┘ └────────────────────┘
```

## WebSocket 协议

### 连接配置

```typescript
const socket = io("http://localhost:3000", {
  path: "/api/socket",
  transports: ["websocket"],
});
```

### 事件定义

#### Client → Server

| 事件 | 数据 | 说明 |
|------|------|------|
| `create-room` | `{ playerName: string, side: Side }` | 创建房间，side: 0=红, 1=黑 |
| `join-room` | `{ roomId: string, playerName: string }` | 加入房间 |
| `move` | `{ roomId: string, ucciMove: string }` | 发送走法 (如 "h2e2") |
| `resign` | `{ roomId: string }` | 认输 |
| `offer-draw` | `{ roomId: string }` | 提议和棋 |
| `accept-draw` | `{ roomId: string }` | 接受和棋 |
| `reject-draw` | `{ roomId: string }` | 拒绝和棋 |

#### Server → Client

| 事件 | 数据 | 说明 |
|------|------|------|
| `room-created` | `{ roomId: string, side: Side }` | 房间创建成功 |
| `room-joined` | `{ roomId: string, side: Side, roomInfo: RoomInfo }` | 加入房间成功 |
| `game-start` | `RoomInfo` | 游戏开始 |
| `move-made` | `MoveResult` | 走法已执行 |
| `game-over` | `GameOverData` | 游戏结束 |
| `error` | `{ message: string }` | 错误消息 |
| `opponent-disconnected` | - | 对手断线 |

### 核心类型

```typescript
type Side = 0 | 1;  // 0=红方, 1=黑方

interface RoomInfo {
  roomId: string;
  redPlayer: string | null;
  blackPlayer: string | null;
  status: "waiting" | "playing" | "finished";
  currentTurn: Side;
  fen: string;
}

interface MoveResult {
  ucciMove: string;      // UCCI 格式走法，如 "h2e2"
  fen: string;           // 走法后的 FEN
  currentTurn: Side;     // 下一步轮到谁
  inCheck: boolean;      // 是否被将军
  isMate: boolean;       // 是否将死
  isDraw: boolean;       // 是否和棋
  captured: boolean;     // 是否吃子
}

interface GameOverData {
  winner: "red" | "black" | "draw";
  reason: string;
}
```

## UCCI 走法规则

### 坐标系统

UCCI (Universal Chinese Chess Interface) 使用字母+数字表示棋盘坐标：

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

- **列 (File)**: a-i 对应 1-9 列（红方视角从左到右）
- **行 (Rank)**: 0-9 对应 1-10 行（红方视角从下到上）
- **红方在下方 (rank 0-4)，黑方在上方 (rank 5-9)**

### 走法格式

走法由 4 个字符组成：`<源列><源行><目标列><目标行>`

#### 示例解析

| 走法 | 含义 |
|------|------|
| `h2e2` | 红车从 h2 走到 e2（车从右边平到中间） |
| `h0e2` | 红车从 h0 走到 e2（车从右下角走到中间） |
| `b0c2` | 红马从 b0 走到 c2（马从左下角跳到前方） |
| `a0a1` | 红车从 a0 走到 a1（车向前走一步） |
| `e1e0` | 红帅从 e1 走到 e0（帅向前走一步） |
| `g6g5` | 黑卒从 g6 走到 g5（卒向前走一步） |

#### 初始位置坐标对照

**红方（下方，rank 0-2）**：
```
车(a0) 马(b0) 相(c0) 帅(d0) 帅(e0) 帅(f0) 相(g0) 马(h0) 车(i0)
炮(b2)                                炮(h2)
兵(a3)     兵(c3)     兵(e3)     兵(g3)     兵(i3)
```

**黑方（上方，rank 7-9）**：
```
车(a9) 马(b9) 象(c9) 将(d9) 将(e9) 将(f9) 象(g9) 马(h9) 车(i9)
炮(b7)                                炮(h7)
卒(a6)     卒(c6)     卒(e6)     卒(g6)     卒(i6)
```

### 各棋子走法规则

| 棋子 | 走法规则 | UCCI 示例 |
|------|----------|-----------|
| **帅/将** | 每次走一步，只能在九宫内移动，可横走或竖走 | `e1e0`（帅前进一步） |
| **仕/士** | 每次走一步，只能在九宫内斜走 | `d0e1`（仕斜进一步） |
| **相/象** | 走"田"字，不能过河，且田心不能有棋子 | `c0e2`（相飞到中间） |
| **马** | 走"日"字，先直走一格再斜走一格，蹩马腿 | `b0c2`（马跳到前方） |
| **车** | 横走或竖走任意格数，不能越子 | `a0a9`（车直走到底） |
| **炮** | 移动同车，但吃子必须隔一个棋子（炮架） | `b2e2`（炮平到中间） |
| **兵/卒** | 未过河只能向前走一步；过河后可前进或横走 | `a3a4`（兵前进一步） |

### 特殊走法

- **将帅对脸**: 双方将帅在同一列且中间无子时，可直接吃对方将帅
- **蹩马腿**: 马的走法方向有棋子阻挡时不能走
- **塞象眼**: 象的田心有棋子时不能飞

## 获取完整棋盘状态

### 当前支持的获取方式

WebSocket 通过以下事件返回棋盘状态（FEN 格式）：

| 事件 | 何时触发 | 包含的状态 |
|------|----------|------------|
| `game-start` | 双方都加入房间后 | 完整 FEN、当前回合、房间信息 |
| `move-made` | 每次走棋后 | 新的 FEN、走法、游戏状态 |
| `room-joined` | 加入房间时 | 当前房间信息（如游戏中则含 FEN） |

### FEN 格式解析

FEN 字符串包含完整的棋盘状态：

```
rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1
│           │ │ │        │ │        │ ││││││ │ │
│           │ │ │        │ │        │ ││││││ │ └── 回合数
│           │ │ │        │ │        │ ││││││ └── 走法数（用于检测和棋）
│           │ │ │        │ │        │ │││││└── 目标格（无）
│           │ │ │        │ │        │ ││││└── 源格（无）
│           │ │ │        │ │        │ │││└── 吃过路兵标记（象棋无用）
│           │ │ │        │ │        │ ││└── 王车易位标记（象棋无用）
│           │ │ │        │ │        │ │└── 当前走棋方: w=红, b=黑
│           │ │ │        │ │        │ └── 第5行（红方第5行）
│           │ │ │        │ │        └── 第6行
│           │ │ │        │ └── 第7行（红方第3行）
│           │ │ │        └── 第8行
│           │ │ └── 第9行（红方第1行）
│           │ └── 第8行
│           └── 第7行（红方第2行）
└── 第10行（黑方底线）
```

**棋子编码**：
- 小写字母 = 黑方：`r`=车, `n`=马, `b`=象, `a`=士, `k`=将, `c`=炮, `p`=卒
- 大写字母 = 红方：`R`=车, `N`=马, `B`=相, `A`=仕, `K`=帅, `C`=炮, `P`=兵
- 数字 = 连续空格数（如 `9` 表示连续 9 个空格）

### 本地解析示例

```typescript
import { XiangQiEngine } from "@/engine/index";

const engine = new XiangQiEngine();
const fen = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";

// 加载 FEN，同步棋盘状态
engine.loadFen(fen);

// 获取当前轮次
const currentTurn = engine.sdPlayer; // 0=红, 1=黑

// 获取某位置棋子
const piece = engine.getPiece(square); // 返回棋子类型

// 获取某棋子的所有合法走法
const moves = engine.getLegalMovesForPiece(square);
// 转换为 UCCI 格式
const ucciMoves = moves.map(mv => engine.moveToString(mv));

// 检查游戏状态
const isCheck = engine.inCheck();  // 是否被将军
const isMate = engine.isMate();    // 是否被将死
```

### 建议扩展：主动查询接口

如需主动查询当前棋盘状态，可扩展 WebSocket 协议：

```typescript
// Client → Server
socket.emit("get-state", { roomId: string });

// Server → Client
socket.on("state-response", (data: {
  fen: string;
  currentTurn: Side;
  roomInfo: RoomInfo;
}) => {
  // 处理状态
});
```

服务端实现（`server.ts`）：
```typescript
socket.on("get-state", ({ roomId }) => {
  const room = roomManager.getRoom(roomId);
  if (room) {
    socket.emit("state-response", {
      fen: room.getFen(),
      currentTurn: room.currentTurn,
      roomInfo: room.getRoomInfo(),
    });
  }
});
```

## Agent Client 实现

### 文件结构

```
src/agent/
├── AgentClient.ts        # Agent WebSocket 客户端
├── GameStateManager.ts   # 游戏状态管理
├── AIPlayer.ts           # AI 决策接口
└── index.ts              # 导出
```

### AgentClient.ts

```typescript
import { io, Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  RoomInfo,
  MoveResult,
  GameOverData,
  Side,
} from "@/types";
import { XiangQiEngine } from "@/engine/index";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface AgentConfig {
  name: string;
  serverUrl: string;
  preferredSide?: Side;
}

export interface MoveDecision {
  ucciMove: string;
  thinking?: string;
}

export abstract class AgentClient {
  protected socket: AppSocket | null = null;
  protected engine: XiangQiEngine;
  protected roomId: string = "";
  protected mySide: Side = 0;
  protected roomInfo: RoomInfo | null = null;
  protected gameOver: GameOverData | null = null;
  protected config: AgentConfig;

  constructor(config: AgentConfig) {
    this.config = config;
    this.engine = new XiangQiEngine();
  }

  // 子类实现 AI 决策逻辑
  abstract decideMove(): Promise<MoveDecision>;

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = io(this.config.serverUrl, {
        path: "/api/socket",
        transports: ["websocket"],
      });

      this.socket.on("connect", () => {
        console.log(`[${this.config.name}] 已连接`);
        resolve();
      });

      this.socket.on("connect_error", (err) => {
        reject(err);
      });

      this.setupEventHandlers();
    });
  }

  private setupEventHandlers(): void {
    if (!this.socket) return;

    this.socket.on("room-created", ({ roomId, side }) => {
      this.roomId = roomId;
      this.mySide = side;
      console.log(`[${this.config.name}] 创建房间: ${roomId}, 执${side === 0 ? "红" : "黑"}`);
    });

    this.socket.on("room-joined", ({ roomId, side, roomInfo }) => {
      this.roomId = roomId;
      this.mySide = side;
      this.roomInfo = roomInfo;
      this.engine.loadFen(roomInfo.fen);
      console.log(`[${this.config.name}] 加入房间: ${roomId}`);
    });

    this.socket.on("game-start", (roomInfo) => {
      this.roomInfo = roomInfo;
      this.engine.loadFen(roomInfo.fen);
      console.log(`[${this.config.name}] 游戏开始`);
      this.onGameStart();
    });

    this.socket.on("move-made", (result) => {
      this.engine.loadFen(result.fen);
      this.roomInfo = { ...this.roomInfo!, fen: result.fen, currentTurn: result.currentTurn };
      console.log(`[${this.config.name}] 走法: ${result.ucciMove}, FEN: ${result.fen}`);
      this.onMoveMade(result);
    });

    this.socket.on("game-over", (data) => {
      this.gameOver = data;
      console.log(`[${this.config.name}] 游戏结束: ${data.winner} - ${data.reason}`);
      this.onGameOver(data);
    });

    this.socket.on("error", ({ message }) => {
      console.error(`[${this.config.name}] 错误: ${message}`);
      this.onError(message);
    });

    this.socket.on("disconnect", () => {
      console.log(`[${this.config.name}] 断开连接`);
    });
  }

  // 创建房间
  async createRoom(): Promise<void> {
    if (!this.socket) throw new Error("未连接");
    return new Promise((resolve) => {
      this.socket!.emit("create-room", {
        playerName: this.config.name,
        side: this.config.preferredSide ?? 0,
      });
      // 等待 room-created 事件
      this.socket!.once("room-created", () => resolve());
    });
  }

  // 加入房间
  joinRoom(roomId: string): void {
    if (!this.socket) throw new Error("未连接");
    this.socket.emit("join-room", {
      roomId,
      playerName: this.config.name,
    });
  }

  // 发送走法
  sendMove(ucciMove: string): void {
    if (!this.socket || !this.roomId) return;
    this.socket.emit("move", {
      roomId: this.roomId,
      ucciMove,
    });
  }

  // 认输
  resign(): void {
    if (!this.socket || !this.roomId) return;
    this.socket.emit("resign", { roomId: this.roomId });
  }

  // 是否轮到我走
  get isMyTurn(): boolean {
    return this.roomInfo?.currentTurn === this.mySide && !this.gameOver;
  }

  // 可被子类重写的钩子
  protected onGameStart(): void {
    if (this.isMyTurn) {
      this.makeMove();
    }
  }

  protected onMoveMade(result: MoveResult): void {
    if (!result.isMate && !result.isDraw && this.isMyTurn) {
      this.makeMove();
    }
  }

  protected onGameOver(data: GameOverData): void {
    // 子类可重写
  }

  protected onError(message: string): void {
    // 子类可重写
  }

  // 执行走法
  protected async makeMove(): Promise<void> {
    const decision = await this.decideMove();
    this.sendMove(decision.ucciMove);
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
  }
}
```

### AIPlayer.ts (示例实现)

```typescript
import { AgentClient, AgentConfig, MoveDecision } from "./AgentClient";

// 随机走子 Agent (示例)
export class RandomAgent extends AgentClient {
  constructor(config: AgentConfig) {
    super(config);
  }

  async decideMove(): Promise<MoveDecision> {
    const allMoves = this.getAllLegalMoves();
    if (allMoves.length === 0) {
      throw new Error("无合法走法");
    }
    const randomMove = allMoves[Math.floor(Math.random() * allMoves.length)];
    return { ucciMove: randomMove };
  }

  private getAllLegalMoves(): string[] {
    const moves: string[] = [];
    // 遍历棋盘获取所有合法走法
    // 这里需要扩展 XiangQiEngine 来获取所有走法
    // 简化示例：
    for (let sq = 0; sq < 256; sq++) {
      const pieceMoves = this.engine.getLegalMovesForPiece(sq as any);
      for (const mv of pieceMoves) {
        moves.push(this.engine.moveToString(mv));
      }
    }
    return moves;
  }
}
```

## 使用示例

### 双 Agent 对弈脚本

```typescript
// scripts/agent-game.ts
import { RandomAgent } from "@/agent/AIPlayer";

async function runAgentGame() {
  const redAgent = new RandomAgent({
    name: "RedBot",
    serverUrl: "http://localhost:3000",
    preferredSide: 0, // 红方
  });

  const blackAgent = new RandomAgent({
    name: "BlackBot",
    serverUrl: "http://localhost:3000",
    preferredSide: 1, // 黑方
  });

  await redAgent.connect();
  await blackAgent.connect();

  // 红方创建房间
  await redAgent.createRoom();
  console.log(`房间已创建: ${redAgent.roomId}`);

  // 黑方加入
  blackAgent.joinRoom(redAgent.roomId);

  // 等待游戏结束
  await new Promise<void>((resolve) => {
    const checkEnd = () => {
      if (redAgent.gameOver && blackAgent.gameOver) {
        resolve();
      } else {
        setTimeout(checkEnd, 100);
      }
    };
    checkEnd();
  });

  console.log("对弈结束");

  redAgent.disconnect();
  blackAgent.disconnect();
}

runAgentGame().catch(console.error);
```

### 运行命令

```bash
# 添加到 package.json scripts
{
  "scripts": {
    "agent:game": "tsx scripts/agent-game.ts"
  }
}

# 运行
npm run agent:game
```

## 状态同步机制

### 本地状态

每个 Agent Client 维护：
- `engine: XiangQiEngine` - 本地棋局状态
- `roomInfo` - 房间信息
- `mySide` - 我方阵营

### 同步流程

```
1. 收到 game-start / move-made 事件
          ↓
2. engine.loadFen(fen) 同步棋局
          ↓
3. 检查 isMyTurn
          ↓
4. 是 → 调用 decideMove() → sendMove()
   否 → 等待
```

### 状态一致性保证

- 服务端是唯一真实状态来源
- Agent 收到 `move-made` 后必须用返回的 FEN 更新本地引擎
- 遇到 `error` 事件时，需要重新同步状态

## 扩展建议

### 1. 引入真正的象棋 AI

```typescript
import { AgentClient, MoveDecision } from "./AgentClient";

export class UciEngineAgent extends AgentClient {
  private uciProcess: any; // 象棋引擎进程

  async decideMove(): Promise<MoveDecision> {
    // 与 UCI 引擎通信 (如 ElephantEye, Pikafish)
    const fen = this.engine.getFen();
    const bestMove = await this.uciEngineGo(fen);
    return { ucciMove: bestMove };
  }

  private async uciEngineGo(fen: string): Promise<string> {
    // 发送 position fen <fen>
    // 发送 go depth 10
    // 解析 bestmove ...
  }
}
```

### 2. 添加走子延迟

```typescript
protected async makeMove(): Promise<void> {
  // 模拟思考时间
  await new Promise(r => setTimeout(r, 500 + Math.random() * 1000));
  const decision = await this.decideMove();
  this.sendMove(decision.ucciMove);
}
```

### 3. 添加日志记录

```typescript
// 记录完整对局
class GameLogger {
  moves: { ucci: string, fen: string, time: number }[] = [];
  
  logMove(result: MoveResult) {
    this.moves.push({
      ucci: result.ucciMove,
      fen: result.fen,
      time: Date.now()
    });
  }
  
  exportPgn() {
    // 导出棋谱
  }
}
```

## 实现步骤

1. **创建 Agent 基础架构**
   - 新建 `src/agent/` 目录
   - 实现 `AgentClient.ts`

2. **扩展引擎功能**
   - 在 `XiangQiEngine` 添加 `getAllLegalMoves()` 方法

3. **实现示例 Agent**
   - 实现 `RandomAgent` 作为演示

4. **创建运行脚本**
   - `scripts/agent-game.ts` 双 Agent 对弈

5. **集成真实 AI (可选)**
   - 对接 Pikafish 或其他 UCI 引擎
