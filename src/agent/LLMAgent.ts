import OpenAI from "openai";
import type {
  GameOverData,
  GameStateData,
  LegalMovesData,
  MoveResult,
  RoomInfo,
} from "../types";
import { AgentClient } from "./AgentClient";
import type { MoveDecision } from "./types";

export interface LLMAgentConfig {
  serverUrl: string;
  playerName: string;
  autoReconnect?: boolean;
  reconnectDelay?: number;
  // OpenAI API 配置
  apiKey: string;
  baseURL?: string; // OpenAI 兼容 API 地址，默认 "https://api.openai.com/v1"
  model?: string; // 模型名称，默认 "gpt-4o"
  temperature?: number; // 温度，默认 0.7
  // 流式输出和详细思考配置
  enableThinking?: boolean; // 是否启用详细思考过程，默认 true
  streamOutput?: boolean; // 是否流式输出，默认 true
}

/**
 * 系统提示词 - 快速决策版
 */
const SYSTEM_PROMPT_QUICK = `You are a Chinese Chess AI. Select the best move quickly.

## Rules
- Red: uppercase (RNBACPK), Black: lowercase (rnbacpk)
- Goal: checkmate enemy King
- Kings stay in 3x3 palace

## UCCI Format
- Move: src_file + src_rank + dst_file + dst_rank
- Files: a-i (left to right from Red view)
- Ranks: 0-9 (bottom to top from Red view)
- Example: h2e2 (Cannon to center)

## CRITICAL: Response Rules
1. Reply with ONLY the UCCI move (4 chars like "h2e2")
2. NO thinking, NO analysis, NO explanation
3. Choose immediately from legal moves
4. Prefer: captures > checks > center control

Just output ONE move, nothing else.`;

/**
 * 系统提示词 - 详细思考版
 */
const SYSTEM_PROMPT_THINKING = `You are a Chinese Chess (Xiangqi) expert AI. Analyze the position and select the best move.

## Game Rules
- Red (uppercase RNBACPK) moves first, Black (lowercase rnbacpk) second
- Goal: checkmate enemy King
- Kings must stay within 3x3 palace (files d-f, ranks 0-2 for Red, 7-9 for Black)

## UCCI Coordinate System
- Files: a-i (left to right from Red's perspective)
- Ranks: 0-9 (bottom to top from Red's perspective)
- Move format: src_file + src_rank + dst_file + dst_rank (e.g., "h2e2")

## FEN Notation
Uppercase = Red pieces: R=车, N=马, B=相, A=仕, K=帅, C=炮, P=兵
Lowercase = Black pieces: r=车, n=马, b=象, a=士, k=将, c=炮, p=卒

## Response Format
First analyze the position in 2-3 sentences, then output the move.
Format: [分析] ... [/分析] [走法]move[/走法]

Example:
[分析] 对方当头炮威胁中路，我方应跳马防守并反击。[/分析] [走法]b0c2[/走法]

Consider:
1. Material balance and piece activity
2. King safety and palace defense
3. Tactical opportunities (captures, checks, threats)
4. Strategic plans (development, control)`;

/**
 * 走法历史记录
 */
export interface MoveHistoryEntry {
  ucciMove: string;
  fen: string;
  side: "red" | "black";
  thinking?: string; // AI 的思考过程
  moveNumber: number; // 第几手
}

/**
 * 对局记录
 */
export interface GameRecord {
  startTime: string;
  endTime?: string;
  initialFen: string;
  finalFen?: string;
  redPlayer: string;
  blackPlayer: string;
  result?: "red" | "black" | "draw";
  reason?: string;
  moves: MoveHistoryEntry[];
}

/**
 * 流式输出回调
 */
export type StreamCallback = (chunk: string) => void;

export class LLMAgent extends AgentClient {
  private openai: OpenAI;
  private model: string;
  private temperature: number;
  private enableThinking: boolean;
  private streamOutput: boolean;
  private legalMovesCache: string[] = [];
  private pendingMove: boolean = false;
  /** 对局历史记录 */
  private moveHistory: MoveHistoryEntry[] = [];
  /** 对局开始时的初始 FEN */
  private initialFen: string = "";
  /** 对话消息历史（用于保持上下文） */
  private conversationHistory: OpenAI.ChatCompletionMessageParam[] = [];
  /** 对局开始时间 */
  private gameStartTime: string = "";
  /** 流式输出回调 */
  private streamCallback: StreamCallback | null = null;
  /** 对局记录 */
  private gameRecord: GameRecord | null = null;

  constructor(config: LLMAgentConfig) {
    super({
      serverUrl: config.serverUrl,
      playerName: config.playerName,
      autoReconnect: config.autoReconnect,
      reconnectDelay: config.reconnectDelay,
    });

    this.openai = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL || "https://api.openai.com/v1",
    });
    this.model = config.model || "gpt-4o";
    this.temperature = config.temperature ?? 0.7;
    this.enableThinking = config.enableThinking ?? true;
    this.streamOutput = config.streamOutput ?? true;
  }

  /**
   * 设置流式输出回调
   */
  setStreamCallback(callback: StreamCallback | null): void {
    this.streamCallback = callback;
  }

  /**
   * 获取对局记录
   */
  getGameRecord(): GameRecord | null {
    return this.gameRecord;
  }

  onGameStart(roomInfo: RoomInfo): void {
    console.log(`\n[LLMAgent] === 对局开始 ===`);
    console.log(`[LLMAgent] 初始 FEN: ${roomInfo.fen}`);
    console.log(`[LLMAgent] 我执: ${this.getState().side === 0 ? "红方" : "黑方"}`);

    // 重置对局状态
    this.initialFen = roomInfo.fen;
    this.moveHistory = [];
    this.gameStartTime = new Date().toISOString();

    // 初始化对局记录
    this.gameRecord = {
      startTime: this.gameStartTime,
      initialFen: roomInfo.fen,
      redPlayer: roomInfo.redPlayer || "红方",
      blackPlayer: roomInfo.blackPlayer || "黑方",
      moves: [],
    };

    // 初始化对话历史
    const systemPrompt = this.enableThinking ? SYSTEM_PROMPT_THINKING : SYSTEM_PROMPT_QUICK;
    this.conversationHistory = [
      { role: "system", content: systemPrompt },
    ];

    if (this.isMyTurn()) {
      this.requestAndMakeMove();
    }
  }

  onMoveMade(moveResult: MoveResult): void {
    // 更新最后一手棋的 FEN（如果是对方走的）
    if (this.moveHistory.length > 0) {
      const lastMove = this.moveHistory[this.moveHistory.length - 1];
      if (!lastMove.fen) {
        lastMove.fen = moveResult.fen;
      }
    }

    console.log(`[LLMAgent] 第 ${this.moveHistory.length} 手: ${moveResult.ucciMove}`);
    console.log(`[LLMAgent] 当前 FEN: ${moveResult.fen}`);

    if (moveResult.inCheck) {
      console.log(`[LLMAgent] ⚠️ 将军!`);
    }
  }

  onMyTurn(_moveResult: MoveResult): void {
    console.log(`\n[LLMAgent] 🤔 轮到我走棋，正在思考...`);
    this.requestAndMakeMove();
  }

  onGameOver(gameOverData: GameOverData): void {
    const state = this.getState();
    const mySide = state.side === 0 ? "red" : "black";

    // 更新对局记录
    if (this.gameRecord) {
      this.gameRecord.endTime = new Date().toISOString();
      this.gameRecord.finalFen = state.currentFen || undefined;
      this.gameRecord.result = gameOverData.winner === "draw" ? "draw" : gameOverData.winner;
      this.gameRecord.reason = gameOverData.reason;
    }

    // 打印完整对局记录
    console.log(`\n[LLMAgent] ${"=".repeat(40)}`);
    console.log(`[LLMAgent] 对局结束`);
    console.log(`[LLMAgent] ${"=".repeat(40)}`);
    console.log(`[LLMAgent] 初始 FEN: ${this.initialFen}`);

    this.moveHistory.forEach((entry) => {
      const sideName = entry.side === "red" ? "红" : "黑";
      console.log(`[LLMAgent] ${entry.moveNumber}. ${sideName}方 ${entry.ucciMove}`);
    });

    console.log(`[LLMAgent] ${"=".repeat(40)}`);

    if (gameOverData.winner === "draw") {
      console.log(`[LLMAgent] 结果: 和棋 - ${gameOverData.reason}`);
    } else if (gameOverData.winner === mySide) {
      console.log(`[LLMAgent] 结果: 我方获胜! ${gameOverData.reason}`);
    } else {
      console.log(`[LLMAgent] 结果: 我方失利 - ${gameOverData.reason}`);
    }
  }

  onGameStateReceived(gameState: GameStateData): void {
    console.log(`[LLMAgent] 收到游戏状态: ${gameState.fen}`);
  }

  onLegalMovesReceived(legalMoves: LegalMovesData): void {
    this.legalMovesCache = legalMoves.moves;

    if (this.pendingMove) {
      this.pendingMove = false;
      this.makeDecisionAndMove();
    }
  }

  onDrawOffer(): void {
    console.log(`[LLMAgent] 收到和棋提议`);
    this.acceptDraw();
  }

  onDrawRejected(): void {
    console.log(`[LLMAgent] 和棋提议被拒绝`);
  }

  onOpponentDisconnected(): void {
    console.log(`[LLMAgent] 对手断线，等待中...`);
  }

  onError(message: string): void {
    console.error(`[LLMAgent] 错误: ${message}`);
  }

  /**
   * 获取对局历史记录
   */
  getMoveHistory(): MoveHistoryEntry[] {
    return [...this.moveHistory];
  }

  /**
   * 获取对话历史（用于调试）
   */
  getConversationHistory(): OpenAI.ChatCompletionMessageParam[] {
    return [...this.conversationHistory];
  }

  /**
   * 使用 LLM 决策最佳走法（支持流式输出）
   */
  async decideMove(legalMoves: string[]): Promise<MoveDecision> {
    if (legalMoves.length === 0) {
      throw new Error("没有合法走法");
    }

    const state = this.getState();
    const mySide = state.side === 0 ? "Red" : "Black";
    const moveNumber = this.moveHistory.length + 1;

    // 构建当前局面的用户提示
    let userPrompt: string;
    if (this.enableThinking) {
      userPrompt = `当前局面 (第${moveNumber}手):
FEN: ${state.currentFen}
我执: ${mySide === "Red" ? "红方" : "黑方"}
合法走法: ${legalMoves.join(", ")}

请分析局面并选择最佳走法。`;
    } else {
      userPrompt = `FEN: ${state.currentFen}
Side: ${mySide}
Moves: ${legalMoves.join(", ")}
Move:`;
    }

    // 添加到对话历史
    this.conversationHistory.push({
      role: "user",
      content: userPrompt,
    });

    try {
      let response = "";
      let thinking = "";

      if (this.streamOutput && this.streamCallback) {
        // 流式输出模式
        const stream = await this.openai.chat.completions.create({
          model: this.model,
          temperature: this.temperature,
          max_tokens: this.enableThinking ? 500 : 20,
          messages: this.conversationHistory,
          stream: true,
        });

        process.stdout.write(`[LLMAgent] 思考过程: `);
        for await (const chunk of stream) {
          const content = chunk.choices[0]?.delta?.content || "";
          response += content;
          if (content) {
            process.stdout.write(content);
            if (this.streamCallback) {
              this.streamCallback(content);
            }
          }
        }
        console.log(); // 换行
      } else {
        // 非流式模式
        const completion = await this.openai.chat.completions.create({
          model: this.model,
          temperature: this.temperature,
          max_tokens: 1024,
          messages: this.conversationHistory,
        });
        response = completion.choices[0]?.message?.content?.trim() || "";
      }

      // 将助手回复添加到历史
      this.conversationHistory.push({
        role: "assistant",
        content: response,
      });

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
        ucciMove = ucciMatch ? ucciMatch[0].toLowerCase() : legalMoves[0];
      }

      // 验证走法是否合法
      if (!legalMoves.includes(ucciMove)) {
        console.log(`[LLMAgent] 走法 ${ucciMove} 不合法，选择第一个合法走法`);
        ucciMove = legalMoves[0];
      }

      // 记录这一手
      const mySideEnum = state.side === 0 ? "red" : "black";
      this.moveHistory.push({
        ucciMove,
        fen: "", // 将在 onMoveMade 中更新
        side: mySideEnum,
        thinking,
        moveNumber,
      });

      return {
        ucciMove,
        reason: thinking || `从 ${legalMoves.length} 个合法走法中选择`,
      };
    } catch (error) {
      console.error(`[LLMAgent] LLM API 错误:`, error);

      // 回退到随机走法
      const randomIndex = Math.floor(Math.random() * legalMoves.length);
      const ucciMove = legalMoves[randomIndex];

      const mySideEnum = state.side === 0 ? "red" : "black";
      this.moveHistory.push({
        ucciMove,
        fen: "",
        side: mySideEnum,
        thinking: "API 错误，随机选择",
        moveNumber,
      });

      return {
        ucciMove,
        reason: `随机走法 (API 错误)`,
      };
    }
  }

  /**
   * 请求合法走法并决策
   */
  private requestAndMakeMove(): void {
    this.pendingMove = true;
    this.getLegalMoves();
  }

  /**
   * 基于缓存的合法走法进行决策
   */
  private async makeDecisionAndMove(): Promise<void> {
    if (this.legalMovesCache.length === 0) {
      console.error(`[LLMAgent] 没有合法走法`);
      return;
    }

    const decision = await this.decideMove(this.legalMovesCache);
    console.log(`[LLMAgent] 执行走法: ${decision.ucciMove}`);
    if (decision.reason) {
      console.log(`[LLMAgent] 理由: ${decision.reason}`);
    }
    this.makeMove(decision.ucciMove);
  }
}