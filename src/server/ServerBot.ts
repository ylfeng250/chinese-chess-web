/**
 * 服务器内置 Agent
 *
 * 在服务器启动时自动创建，作为常驻 Agent 等待对战请求。
 * 如果没有配置 API Key，将使用随机走法作为后备。
 */

import { io, Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  GameOverData,
  MoveResult,
  ServerToClientEvents,
  Side,
} from "../types";
import type OpenAI from "openai";

export interface ServerBotConfig {
  serverUrl: string;
  playerName: string;
  apiKey?: string;
  baseURL?: string;
  model?: string;
  temperature?: number;
  enableThinking?: boolean; // 是否启用详细思考过程
  maxTokens?: number; // LLM 最大 token 数，默认 30
  maxHistoryMoves?: number; // 最大保留历史走法数，默认 6（最近 3 个回合）
}

/**
 * 思考输出回调
 */
export type ThinkingCallback = (thinking: string, isComplete: boolean) => void;

/**
 * LLM 对话记录回调
 */
export type LLMConversationCallback = (data: {
  moveNumber: number;
  role: "user" | "assistant";
  content: string;
}) => void;

/**
 * 走法历史记录
 */
interface MoveHistoryEntry {
  ucciMove: string;
  fen: string;
  side: "red" | "black";
  moveNumber: number;
}

/**
 * 系统提示词 - 快速决策版
 */
const SYSTEM_PROMPT_QUICK = `You are a Chinese Chess AI. Reply with ONLY a UCCI move.

Rules: Red=uppercase, Black=lowercase. Goal: checkmate.
UCCI: src_file+src_rank+dst_file+dst_rank (e.g., h2e2)
Files: a-i, Ranks: 0-9.

Output format: Just 4 chars like "h2e2". No explanation.`;

/**
 * 系统提示词 - 简洁思考版
 */
const SYSTEM_PROMPT_THINKING = `You are a Chinese Chess AI. Reply in 1 short sentence + UCCI move.

FORMAT: [分析]1 short sentence[/分析] [走法]move[/走法]

Example:
[分析]Red cannon threatens center, need to defend.[/分析] [走法]h2e2[/走法]

Rules:
- UCCI: 4 chars like "h2e2" (src_file+src_rank+dst_file+dst_rank)
- Files: a-i, Ranks: 0-9
- Output ONLY the format above, nothing else
- Keep analysis under 15 words
- MAX 50 tokens total`;

export class ServerBot {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private config: ServerBotConfig;
  private openai: import("openai").default | null = null;
  private model: string;
  private temperature: number;
  private useLLM: boolean;
  private enableThinking: boolean;
  private state = {
    roomId: null as string | null,
    side: null as Side | null,
    isConnected: false,
    isGameActive: false,
    currentFen: null as string | null,
    currentTurn: null as Side | null,
  };
  private moveHistory: MoveHistoryEntry[] = [];
  private conversationHistory: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
  private legalMovesCache: string[] = [];
  private pendingMove = false;
  private thinkingCallback: ThinkingCallback | null = null;
  private llmConversationCallback: LLMConversationCallback | null = null;
  private maxTokens: number;
  private maxHistoryMoves: number;

  constructor(config: ServerBotConfig) {
    this.config = config;
    this.useLLM = !!config.apiKey;
    this.enableThinking = config.enableThinking ?? true;

    console.log(`[ServerBot] 构造函数：apiKey=${config.apiKey ? '已设置(' + config.apiKey.substring(0, 10) + '...)' : '未设置'}, useLLM=${this.useLLM}`);

    if (config.apiKey) {
      // 动态导入 OpenAI
      const OpenAI = require("openai").default;
      this.openai = new OpenAI({
        apiKey: config.apiKey,
        baseURL: config.baseURL || "https://api.openai.com/v1",
      });
      console.log(`[ServerBot] OpenAI 客户端已创建，baseURL=${config.baseURL}, model=${config.model}`);
    }

    this.model = config.model || "gpt-4o";
    this.temperature = config.temperature ?? 0.7;
    this.maxTokens = config.maxTokens ?? 30;
    this.maxHistoryMoves = config.maxHistoryMoves ?? 6;
  }

  /**
   * 设置思考输出回调
   */
  setThinkingCallback(callback: ThinkingCallback | null): void {
    this.thinkingCallback = callback;
    console.log(`[ServerBot] 思考回调已设置，enableThinking=${this.enableThinking}`);
  }

  /**
   * 设置 LLM 对话记录回调
   */
  setLLMConversationCallback(callback: LLMConversationCallback | null): void {
    this.llmConversationCallback = callback;
    console.log(`[ServerBot] LLM 对话记录回调已设置`);
  }

  /**
   * 限制对话历史长度，只保留最近 N 手棋
   */
  private trimConversationHistory(): void {
    if (this.conversationHistory.length <= 1) {
      return; // 只有 system prompt
    }

    // 保留 system prompt + 最近 N 轮对话（user + assistant 为一轮）
    const maxRounds = Math.ceil(this.maxHistoryMoves / 2);
    const maxMessages = 1 + maxRounds * 2; // system + (user + assistant) * rounds

    if (this.conversationHistory.length > maxMessages) {
      // 始终保留 system prompt
      const messagesToKeep = [this.conversationHistory[0]];
      messagesToKeep.push(...this.conversationHistory.slice(-maxRounds * 2));
      this.conversationHistory = messagesToKeep;
      console.log(`[ServerBot] 对话历史已裁剪，保留 ${this.conversationHistory.length} 条消息`);
    }
  }

  /**
   * 连接到服务器
   */
  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = io(this.config.serverUrl, {
        path: "/api/socket",
        autoConnect: true,
        transports: ["websocket"],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 3000,
      });

      this.socket.on("connect", () => {
        console.log(`[ServerBot] 已连接到服务器：${this.socket?.id}`);
        this.state.isConnected = true;
        this.setupEventHandlers();
        resolve();
      });

      this.socket.on("connect_error", (error) => {
        console.error(`[ServerBot] 连接错误:`, error.message);
        reject(error);
      });

      this.socket.on("disconnect", () => {
        console.log(`[ServerBot] 断开连接，尝试重连...`);
        this.state.isConnected = false;
        this.state.isGameActive = false;
      });
    });
  }

  /**
   * 接受对战请求（作为挑战方被挑战）
   */
  acceptChallenge(challengerRoomId: string): void {
    if (!this.socket?.connected) {
      console.error(`[ServerBot] 未连接，无法接受挑战`);
      return;
    }
    console.log(`[ServerBot] 接受挑战，加入房间：${challengerRoomId}`);
    this.socket.emit("join-room", {
      roomId: challengerRoomId,
      playerName: this.config.playerName,
    });
  }

  /**
   * 创建房间等待挑战
   */
  createRoomAndWait(side: Side): void {
    if (!this.socket?.connected) {
      console.error(`[ServerBot] 未连接，无法创建房间`);
      return;
    }
    console.log(`[ServerBot] 创建房间，执${side === 0 ? "红" : "黑"}方`);
    this.socket.emit("create-room", {
      playerName: this.config.playerName,
      side,
    });
  }

  /**
   * 获取当前房间 ID（如果正在等待）
   */
  getRoomId(): string | null {
    return this.state.roomId;
  }

  /**
   * 是否已连接
   */
  isConnected(): boolean {
    return this.state.isConnected;
  }

  /**
   * 设置事件处理器
   */
  private setupEventHandlers(): void {
    if (!this.socket) return;

    this.socket.on("room-created", (data) => {
      this.state.roomId = data.roomId;
      this.state.side = data.side;
      console.log(`[ServerBot] 房间已创建：${data.roomId}, 执${data.side === 0 ? "红" : "黑"}方`);
    });

    this.socket.on("room-joined", (data) => {
      this.state.roomId = data.roomId;
      this.state.side = data.side;
      console.log(`[ServerBot] 已加入房间：${data.roomId}`);
    });

    this.socket.on("game-start", (roomInfo) => {
      console.log(`[ServerBot] 对局开始，对手：${roomInfo.redPlayer === this.config.playerName ? roomInfo.blackPlayer : roomInfo.redPlayer}`);
      this.state.isGameActive = true;
      this.state.currentFen = roomInfo.fen;
      this.state.currentTurn = roomInfo.currentTurn;
      this.moveHistory = [];
      this.legalMovesCache = [];
      this.pendingMove = false;

      // 只有使用 LLM 时才初始化对话历史
      if (this.useLLM) {
        const systemPrompt = this.enableThinking ? SYSTEM_PROMPT_THINKING : SYSTEM_PROMPT_QUICK;
        this.conversationHistory = [{ role: "system", content: systemPrompt }];
      }

      if (this.isMyTurn()) {
        this.requestAndMakeMove();
      }
    });

    this.socket.on("move-made", (result) => {
      console.log(`[ServerBot] [${Date.now()}] 收到 move-made: ${result.ucciMove}, 当前回合：${result.currentTurn === 0 ? "红方" : "黑方"}, 我执：${this.state.side === 0 ? "红方" : "黑方"}`);
      this.state.currentFen = result.fen;
      this.state.currentTurn = result.currentTurn;

      if (result.inCheck && this.isMyTurn()) {
        console.log(`[ServerBot] [${Date.now()}] 被将军!`);
      }

      if (this.isMyTurn()) {
        console.log(`[ServerBot] [${Date.now()}] 轮到我走棋，调用 onMyTurn...`);
        this.onMyTurn(result);
      }
    });

    this.socket.on("game-over", (data) => {
      this.state.isGameActive = false;
      this.printGameResult(data);
    });

    this.socket.on("legal-moves", (data) => {
      console.log(`[ServerBot] [${Date.now()}] 收到合法走法：${data.moves.length} 个`);
      this.legalMovesCache = data.moves;
      if (this.pendingMove) {
        this.pendingMove = false;
        console.log(`[ServerBot] [${Date.now()}] 开始 makeDecisionAndMove...`);
        this.makeDecisionAndMove();
      }
    });

    this.socket.on("draw-offer", () => {
      console.log(`[ServerBot] 收到和棋提议，接受`);
      this.acceptDraw();
    });

    this.socket.on("opponent-disconnected", () => {
      console.log(`[ServerBot] 对手断线`);
      this.state.isGameActive = false;
    });

    this.socket.on("error", (data) => {
      console.error(`[ServerBot] 错误：${data.message}`);
      // 如果是走法无效错误，重新请求合法走法
      if (data.message.includes("走法无效") && this.state.isGameActive && this.isMyTurn()) {
        console.log(`[ServerBot] 走法被拒绝，重新获取合法走法...`);
        this.legalMovesCache = []; // 清除缓存
        setTimeout(() => {
          this.requestAndMakeMove();
        }, 500);
      }
    });
  }

  private isMyTurn(): boolean {
    return this.state.isGameActive && this.state.currentTurn === this.state.side;
  }

  private onMyTurn(_result: MoveResult): void {
    console.log(`[ServerBot] 轮到我走棋...`);
    this.requestAndMakeMove();
  }

  private requestAndMakeMove(): void {
    console.log(`[ServerBot] [${Date.now()}] requestAndMakeMove: 请求合法走法...`);
    this.pendingMove = true;
    this.socket?.emit("get-legal-moves", { roomId: this.state.roomId! });
  }

  private async makeDecisionAndMove(): Promise<void> {
    const startTime = Date.now();
    console.log(`[ServerBot] [${startTime}] makeDecisionAndMove 开始`);
    if (this.legalMovesCache.length === 0) {
      console.error(`[ServerBot] 没有合法走法`);
      return;
    }

    const decision = await this.decideMove(this.legalMovesCache);
    console.log(`[ServerBot] [${Date.now()}] decideMove 完成，耗时 ${Date.now() - startTime}ms，选择走法：${decision.ucciMove}`);
    console.log(`[ServerBot] [${Date.now()}] 发送 move 事件...`);
    this.socket?.emit("move", {
      roomId: this.state.roomId!,
      ucciMove: decision.ucciMove,
    });
    console.log(`[ServerBot] [${Date.now()}] move 事件已发送，总耗时 ${Date.now() - startTime}ms`);
  }

  private async decideMove(legalMoves: string[]): Promise<{ ucciMove: string; reason?: string }> {
    const decideStartTime = Date.now();
    console.log(`[ServerBot] [${decideStartTime}] decideMove 开始，legalMoves 数量：${legalMoves.length}`);

    if (legalMoves.length === 0) {
      throw new Error("没有合法走法");
    }

    const moveNumber = this.moveHistory.length + 1;

    // 如果没有配置 API Key，使用随机走法
    console.log(`[ServerBot] [${Date.now()}] decideMove: useLLM=${this.useLLM}, hasOpenai=${!!this.openai}, enableThinking=${this.enableThinking}`);
    if (!this.useLLM || !this.openai) {
      console.log(`[ServerBot] [${Date.now()}] 使用随机走法 (useLLM=${this.useLLM})`);
      const randomIndex = Math.floor(Math.random() * legalMoves.length);
      const ucciMove = legalMoves[randomIndex];
      this.moveHistory.push({
        ucciMove,
        fen: this.state.currentFen || "",
        side: this.state.side === 0 ? "red" : "black",
        moveNumber,
      });
      console.log(`[ServerBot] [${Date.now()}] decideMove 完成 (随机)，耗时 ${Date.now() - decideStartTime}ms`);
      return { ucciMove, reason: "随机走法" };
    }

    const mySide = this.state.side === 0 ? "Red" : "Black";

    // 构建用户提示 - 简洁格式
    const userPrompt = `FEN:${this.state.currentFen} Side:${mySide}`;

    this.conversationHistory.push({ role: "user", content: userPrompt });

    // 保存用户提示到对话记录
    if (this.llmConversationCallback) {
      this.llmConversationCallback({
        moveNumber,
        role: "user",
        content: userPrompt,
      });
    }

    try {
      let response = "";
      let thinking = "";

      // 裁剪对话历史，防止累积过多
      this.trimConversationHistory();

      console.log(`[ServerBot] === 裁剪后对话历史 ===`);
      console.log(`[ServerBot] 消息数量：${this.conversationHistory.length}`);
      this.conversationHistory.forEach((msg, idx) => {
        const content = typeof msg.content === 'string' ? msg.content : '[non-string]';
        console.log(`[ServerBot] [${idx}] ${msg.role}: "${content.substring(0, 80)}..."`);
      });

      const startTime = Date.now();

      if (this.enableThinking && this.thinkingCallback) {
        console.log(`[ServerBot] === LLM 请求开始 ===`);
        console.log(`[ServerBot] Model: ${this.model}, max_tokens: ${this.maxTokens}, temperature: ${this.temperature}`);
        console.log(`[ServerBot] ConversationHistory 长度：${this.conversationHistory.length}`);
        if (this.conversationHistory.length > 0) {
          const lastMsg = this.conversationHistory[this.conversationHistory.length - 1];
          console.log(`[ServerBot] 最后一条消息：role=${lastMsg.role}, content="${typeof lastMsg.content === 'string' ? lastMsg.content.substring(0, 100) : 'non-string'}..."`);
        }

        const stream = await this.openai.chat.completions.create({
          model: this.model,
          temperature: this.temperature,
          max_tokens: this.maxTokens,
          messages: this.conversationHistory,
          stream: true,
        });

        // 通知开始思考
        this.thinkingCallback("", false);

        const streamStartTime = Date.now();
        let firstChunkTime = 0;
        let chunkCount = 0;
        let lastChunkTime = streamStartTime;

        for await (const chunk of stream) {
          chunkCount++;
          const now = Date.now();
          if (firstChunkTime === 0) {
            firstChunkTime = now;
            console.log(`[ServerBot] 首字耗时：${firstChunkTime - streamStartTime}ms`);
          }
          // 检测 chunk 间隔超时（超过 10 秒没有新 chunk）
          if (now - lastChunkTime > 10000) {
            console.log(`[ServerBot] ⚠️ Chunk 间隔过长 (${now - lastChunkTime}ms)，可能网络或 API 问题`);
          }
          // 检测过多 chunks（超过 50 个就警告，超过 100 个强制停止）
          if (chunkCount > 50 && chunkCount % 25 === 0) {
            console.log(`[ServerBot] ⚠️ 已接收 ${chunkCount} 个 chunks，response 长度：${response.length}`);
          }
          if (chunkCount > 100) {
            console.log(`[ServerBot] ⚠️ 超过 100 个 chunks，强制停止，当前 response: "${response.substring(0, 200)}..."`);
            break;
          }
          lastChunkTime = now;

          const content = chunk.choices[0]?.delta?.content || "";
          response += content;
          // 每 10 个 chunk 打印一次响应内容
          if (chunkCount % 10 === 0) {
            console.log(`[ServerBot] chunk #${chunkCount}, content="${content}", response="${response.substring(0, 150)}..."`);
          }
          // 同步广播每个 chunk，实时显示在界面上
          if (content && this.thinkingCallback) {
            this.thinkingCallback(content, false);
          }
        }

        // 通知思考完成
        console.log(`[ServerBot] 流式输出完成，共 ${chunkCount} 个 chunks，首字耗时 ${firstChunkTime - streamStartTime}ms，总耗时 ${Date.now() - streamStartTime}ms`);
        console.log(`[ServerBot] LLM 响应内容："${response.substring(0, 200)}..."`);
        this.thinkingCallback("", true);
      } else {
        // 非流式模式
        const completion = await this.openai.chat.completions.create({
          model: this.model,
          temperature: this.temperature,
          max_tokens: this.enableThinking ? this.maxTokens : 20,
          messages: this.conversationHistory,
        });
        console.log(`[ServerBot] [${Date.now()}] 非流式请求完成，耗时 ${Date.now() - startTime}ms`);

        response = completion.choices[0]?.message?.content?.trim() || "";
      }

      console.log(`[ServerBot] [${Date.now()}] LLM 总响应："${response}"`);

      this.conversationHistory.push({ role: "assistant", content: response });

      // 保存助手响应到对话记录
      if (this.llmConversationCallback) {
        this.llmConversationCallback({
          moveNumber,
          role: "assistant",
          content: response,
        });
      }

      // 提取思考过程
      if (this.enableThinking) {
        const thinkingMatch = response.match(/\[分析\]([\s\S]*?)\[\/分析\]/);
        if (thinkingMatch) {
          thinking = thinkingMatch[1].trim();
        }
      }

      // 提取走法
      let ucciMove = "";
      const moveMatch = response.match(/\[走法\]([a-i][0-9][a-i][0-9])\[\/走法\]/i);
      if (moveMatch) {
        ucciMove = moveMatch[1].toLowerCase();
      } else {
        // 尝试直接匹配 UCCI 走法
        const ucciMatch = response.match(/[a-i][0-9][a-i][0-9]/i);
        ucciMove = ucciMatch ? ucciMatch[0].toLowerCase() : "";
      }

      // 验证走法是否合法，不合法则重试一次
      if (!ucciMove || !legalMoves.includes(ucciMove)) {
        console.log(`[ServerBot] 走法 ${ucciMove} 不合法，请求重新回答...`);

        // 添加重试提示
        this.conversationHistory.push({
          role: "user",
          content: `Invalid move "${ucciMove}". Legal moves include: ${legalMoves.slice(0, 10).join(", ")}. Try again with a valid UCCI move.`
        });

        try {
          const retryCompletion = await this.openai.chat.completions.create({
            model: this.model,
            temperature: this.temperature,
            max_tokens: 20,
            messages: this.conversationHistory,
          });

          const retryResponse = retryCompletion.choices[0]?.message?.content?.trim() || "";
          this.conversationHistory.push({ role: "assistant", content: retryResponse });

          // 重新提取走法
          const retryMatch = retryResponse.match(/[a-i][0-9][a-i][0-9]/i);
          if (retryMatch) {
            ucciMove = retryMatch[0].toLowerCase();
          }

          if (!legalMoves.includes(ucciMove)) {
            console.log(`[ServerBot] 重试后走法仍不合法，使用第一个合法走法`);
            ucciMove = legalMoves[0];
          }
        } catch (retryError) {
          console.error(`[ServerBot] 重试失败:`, retryError);
          ucciMove = legalMoves[0];
        }
      }

      this.moveHistory.push({
        ucciMove,
        fen: this.state.currentFen || "",
        side: this.state.side === 0 ? "red" : "black",
        moveNumber,
      });

      console.log(`[ServerBot] [${Date.now()}] decideMove 完成，耗时 ${Date.now() - decideStartTime}ms，走法：${ucciMove}`);
      return { ucciMove, reason: thinking || `第${moveNumber}手` };
    } catch (error) {
      console.error(`[ServerBot] [${Date.now()}] API 错误:`, error);
      if (error instanceof Error) {
        console.error(`[ServerBot] 错误详情：${error.message}`);
      }
      console.log(`[ServerBot] [${Date.now()}] decideMove 失败，使用随机走法，耗时 ${Date.now() - decideStartTime}ms`);
      const randomIndex = Math.floor(Math.random() * legalMoves.length);
      return { ucciMove: legalMoves[randomIndex], reason: "随机走法" };
    }
  }

  private acceptDraw(): void {
    this.socket?.emit("accept-draw", { roomId: this.state.roomId! });
  }

  private printGameResult(data: GameOverData): void {
    const mySide = this.state.side === 0 ? "red" : "black";
    console.log(`\n[ServerBot] ${"=".repeat(40)}`);
    console.log(`[ServerBot] 对局结束`);

    this.moveHistory.forEach((entry) => {
      const sideName = entry.side === "red" ? "红" : "黑";
      console.log(`[ServerBot] ${entry.moveNumber}. ${sideName}方 ${entry.ucciMove}`);
    });

    if (data.winner === "draw") {
      console.log(`[ServerBot] 结果：和棋 - ${data.reason}`);
    } else if (data.winner === mySide) {
      console.log(`[ServerBot] 结果：获胜！${data.reason}`);
    } else {
      console.log(`[ServerBot] 结果：失利 - ${data.reason}`);
    }
    console.log(`[ServerBot] ${"=".repeat(40)}\n`);
  }

  /**
   * 断开连接
   */
  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
    this.state.isConnected = false;
  }
}
