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
}

const SYSTEM_PROMPT = `You are a Chinese Chess (Xiangqi) AI assistant. Your task is to analyze the board position and select the best move from the available legal moves.

## Game Rules
- Red moves first (uppercase pieces), Black moves second (lowercase pieces)
- The goal is to checkmate the enemy King
- Kings must stay within their 3x3 palace

## UCCI Coordinate System
- Files: a-i (left to right from Red's perspective)
- Ranks: 0-9 (bottom to top from Red's perspective)
- Move format: src_file + src_rank + dst_file + dst_rank (e.g., "h2e2")

## FEN Notation
FEN describes the board state. Example starting position:
rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1

## Response Format
You MUST respond with ONLY the UCCI move string, nothing else.
For example: h2e2

Analyze the position carefully and choose the best move considering:
1. Material balance
2. Piece activity and positioning
3. King safety
4. Tactical opportunities (captures, checks, threats)
5. Strategic plans`;

export class LLMAgent extends AgentClient {
  private openai: OpenAI;
  private model: string;
  private temperature: number;
  private legalMovesCache: string[] = [];
  private waitingForLegalMoves: boolean = false;
  private pendingMove: boolean = false;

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
  }

  onGameStart(roomInfo: RoomInfo): void {
    console.log(`[LLMAgent] Game started. FEN: ${roomInfo.fen}`);
    console.log(`[LLMAgent] Playing as: ${this.getState().side === 0 ? "red" : "black"}`);

    if (this.isMyTurn()) {
      this.requestAndMakeMove();
    }
  }

  onMoveMade(moveResult: MoveResult): void {
    console.log(`[LLMAgent] Move made: ${moveResult.ucciMove}`);
    console.log(`[LLMAgent] Current FEN: ${moveResult.fen}`);

    if (moveResult.inCheck) {
      console.log(`[LLMAgent] Warning: King is in check!`);
    }
  }

  onMyTurn(moveResult: MoveResult): void {
    console.log(`[LLMAgent] It's my turn! Thinking...`);
    this.requestAndMakeMove();
  }

  onGameOver(gameOverData: GameOverData): void {
    const state = this.getState();
    const mySide = state.side === 0 ? "red" : "black";

    if (gameOverData.winner === "draw") {
      console.log(`[LLMAgent] Game drawn: ${gameOverData.reason}`);
    } else if (gameOverData.winner === mySide) {
      console.log(`[LLMAgent] I won! ${gameOverData.reason}`);
    } else {
      console.log(`[LLMAgent] I lost. ${gameOverData.reason}`);
    }
  }

  onGameStateReceived(gameState: GameStateData): void {
    console.log(`[LLMAgent] Game state received: ${gameState.fen}`);
  }

  onLegalMovesReceived(legalMoves: LegalMovesData): void {
    this.legalMovesCache = legalMoves.moves;
    this.waitingForLegalMoves = false;

    if (this.pendingMove) {
      this.pendingMove = false;
      this.makeDecisionAndMove();
    }
  }

  onDrawOffer(): void {
    console.log(`[LLMAgent] Draw offer received, accepting`);
    this.acceptDraw();
  }

  onDrawRejected(): void {
    console.log(`[LLMAgent] Draw offer was rejected`);
  }

  onOpponentDisconnected(): void {
    console.log(`[LLMAgent] Opponent disconnected. Waiting...`);
  }

  onError(message: string): void {
    console.error(`[LLMAgent] Error: ${message}`);
  }

  /**
   * Use LLM to decide on the best move
   */
  async decideMove(legalMoves: string[]): Promise<MoveDecision> {
    if (legalMoves.length === 0) {
      throw new Error("No legal moves available");
    }

    const state = this.getState();
    const mySide = state.side === 0 ? "Red" : "Black";

    const userPrompt = `Current FEN: ${state.currentFen}
Your side: ${mySide}
Legal moves: ${legalMoves.join(", ")}

Choose the best move. Reply with ONLY the UCCI move string (e.g., h2e2):`;

    try {
      const completion = await this.openai.chat.completions.create({
        model: this.model,
        temperature: this.temperature,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      });

      const response = completion.choices[0]?.message?.content?.trim() || "";

      // 提取 UCCI 走法（4 个字符，如 h2e2）
      const ucciMatch = response.match(/[a-i][0-9][a-i][0-9]/i);
      const ucciMove = ucciMatch ? ucciMatch[0].toLowerCase() : legalMoves[0];

      return {
        ucciMove,
        reason: `LLM selected from ${legalMoves.length} legal moves (model: ${this.model})`,
      };
    } catch (error) {
      console.error(`[LLMAgent] LLM API error:`, error);
      // Fallback to random move
      const randomIndex = Math.floor(Math.random() * legalMoves.length);
      return {
        ucciMove: legalMoves[randomIndex],
        reason: `Fallback random move (API error)`,
      };
    }
  }

  /**
   * Request legal moves and then make a decision
   */
  private requestAndMakeMove(): void {
    this.waitingForLegalMoves = true;
    this.pendingMove = true;
    this.getLegalMoves();
  }

  /**
   * Make a decision based on cached legal moves using LLM
   */
  private async makeDecisionAndMove(): Promise<void> {
    if (this.legalMovesCache.length === 0) {
      console.error(`[LLMAgent] No legal moves available`);
      return;
    }

    const decision = await this.decideMove(this.legalMovesCache);
    console.log(`[LLMAgent] Making move: ${decision.ucciMove} (${decision.reason})`);
    this.makeMove(decision.ucciMove);
  }
}
