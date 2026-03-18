/**
 * 对局记录管理
 * 记录所有对局到本地文件和 SQLite 数据库
 */

import { writeFileSync, mkdirSync, existsSync, readdirSync } from "fs";
import { join } from "path";
import { getDatabase } from "./database";

/**
 * 走法记录
 */
export interface MoveRecord {
  ucciMove: string;
  fen: string;
  side: "red" | "black";
  thinking?: string;
  moveNumber: number;
  timestamp: string;
}

/**
 * LLM 对话记录
 */
export interface LLMConversationRecord {
  role: "user" | "assistant" | "system";
  content: string;
  moveNumber: number;
  timestamp: string;
}

/**
 * 对局记录
 */
export interface GameRecord {
  gameId: string;
  roomId: string;
  startTime: string;
  endTime?: string;
  initialFen: string;
  finalFen?: string;
  redPlayer: string;
  blackPlayer: string;
  result?: "red" | "black" | "draw";
  reason?: string;
  moves: MoveRecord[];
  conversations: LLMConversationRecord[];
  isServerBotGame: boolean;
}

/**
 * 对局记录管理器
 */
export class GameRecorder {
  private gamesDir: string;
  private currentGame: GameRecord | null = null;
  private moveCount: number = 0;
  private useDatabase: boolean = true;

  constructor(gamesDir: string = "games") {
    this.gamesDir = join(process.cwd(), gamesDir);
    this.ensureGamesDir();
  }

  /**
   * 确保游戏目录存在
   */
  private ensureGamesDir(): void {
    if (!existsSync(this.gamesDir)) {
      mkdirSync(this.gamesDir, { recursive: true });
    }
  }

  /**
   * 开始新对局
   */
  startGame(data: {
    roomId: string;
    redPlayer: string;
    blackPlayer: string;
    initialFen: string;
    isServerBotGame: boolean;
  }): string {
    const gameId = this.generateGameId();
    this.currentGame = {
      gameId,
      roomId: data.roomId,
      startTime: new Date().toISOString(),
      initialFen: data.initialFen,
      redPlayer: data.redPlayer,
      blackPlayer: data.blackPlayer,
      moves: [],
      conversations: [],
      isServerBotGame: data.isServerBotGame,
    };
    this.moveCount = 0;

    // 保存到数据库
    if (this.useDatabase) {
      try {
        const db = getDatabase();
        db.insertGame({
          gameId,
          roomId: data.roomId,
          redPlayer: data.redPlayer,
          blackPlayer: data.blackPlayer,
          initialFen: data.initialFen,
          isServerBotGame: data.isServerBotGame,
          startTime: this.currentGame.startTime,
        });
      } catch (error) {
        console.error("[GameRecorder] 保存对局到数据库失败:", error);
      }
    }

    console.log(`[GameRecorder] 开始记录对局: ${gameId}`);
    return gameId;
  }

  /**
   * 记录走法
   */
  recordMove(data: {
    ucciMove: string;
    fen: string;
    side: "red" | "black";
    thinking?: string;
  }): void {
    if (!this.currentGame) {
      console.warn("[GameRecorder] 没有正在进行的对局");
      return;
    }

    this.moveCount++;
    const timestamp = new Date().toISOString();
    const move: MoveRecord = {
      ucciMove: data.ucciMove,
      fen: data.fen,
      side: data.side,
      thinking: data.thinking,
      moveNumber: this.moveCount,
      timestamp,
    };

    this.currentGame.moves.push(move);

    // 保存到数据库
    if (this.useDatabase) {
      try {
        const db = getDatabase();
        db.insertMove({
          gameId: this.currentGame.gameId,
          moveNumber: this.moveCount,
          ucciMove: data.ucciMove,
          fen: data.fen,
          side: data.side,
          thinking: data.thinking,
          timestamp,
        });
      } catch (error) {
        console.error("[GameRecorder] 保存走法到数据库失败:", error);
      }
    }
  }

  /**
   * 记录 LLM 对话
   */
  recordLLMConversation(data: {
    role: "user" | "assistant" | "system";
    content: string;
    moveNumber: number;
  }): void {
    if (!this.currentGame) {
      console.warn("[GameRecorder] 没有正在进行的对局");
      return;
    }

    const timestamp = new Date().toISOString();
    const conversation: LLMConversationRecord = {
      role: data.role,
      content: data.content,
      moveNumber: data.moveNumber,
      timestamp,
    };

    this.currentGame.conversations.push(conversation);

    // 保存到数据库
    if (this.useDatabase) {
      try {
        const db = getDatabase();
        db.insertLLMConversation({
          gameId: this.currentGame.gameId,
          moveNumber: data.moveNumber,
          role: data.role,
          content: data.content,
          timestamp,
        });
      } catch (error) {
        console.error("[GameRecorder] 保存 LLM 对话到数据库失败:", error);
      }
    }
  }

  /**
   * 获取当前走法编号
   */
  getCurrentMoveNumber(): number {
    return this.moveCount;
  }

  /**
   * 结束对局
   */
  endGame(data: {
    result?: "red" | "black" | "draw";
    reason?: string;
    finalFen?: string;
  }): GameRecord | null {
    if (!this.currentGame) {
      console.warn("[GameRecorder] 没有正在进行的对局");
      return null;
    }

    const endTime = new Date().toISOString();
    this.currentGame.endTime = endTime;
    this.currentGame.result = data.result;
    this.currentGame.reason = data.reason;
    this.currentGame.finalFen = data.finalFen;

    const game = this.currentGame;
    this.saveGame(game);

    // 更新数据库
    if (this.useDatabase) {
      try {
        const db = getDatabase();
        db.updateGameResult(
          game.gameId,
          game.result || null,
          game.reason || null,
          game.finalFen || null,
          endTime
        );
      } catch (error) {
        console.error("[GameRecorder] 更新对局结果到数据库失败:", error);
      }
    }

    this.currentGame = null;
    this.moveCount = 0;

    console.log(`[GameRecorder] 对局结束: ${game.gameId}, 结果: ${game.result || "未知"}`);
    return game;
  }

  /**
   * 保存对局到文件
   */
  private saveGame(game: GameRecord): void {
    const timestamp = new Date(game.startTime)
      .toISOString()
      .replace(/[:.]/g, "-")
      .slice(0, 19);

    const opponent = game.isServerBotGame
      ? "ServerBot"
      : `${game.redPlayer}_vs_${game.blackPlayer}`;

    const filename = `${timestamp}_${opponent}.json`;
    const filepath = join(this.gamesDir, filename);

    try {
      // 保存 JSON 格式
      writeFileSync(filepath, JSON.stringify(game, null, 2), "utf-8");

      // 保存可读的 TXT 格式
      const txtFilename = `${timestamp}_${opponent}.txt`;
      const txtFilepath = join(this.gamesDir, txtFilename);
      const txtContent = this.formatGameAsText(game);
      writeFileSync(txtFilepath, txtContent, "utf-8");

      console.log(`[GameRecorder] 对局已保存: ${filename}`);
    } catch (error) {
      console.error(`[GameRecorder] 保存对局失败:`, error);
    }
  }

  /**
   * 格式化对局为文本
   */
  private formatGameAsText(game: GameRecord): string {
    const lines: string[] = [];
    lines.push("=".repeat(50));
    lines.push("中国象棋对局记录");
    lines.push("=".repeat(50));
    lines.push("");
    lines.push(`对局 ID: ${game.gameId}`);
    lines.push(`房间 ID: ${game.roomId}`);
    lines.push(`开始时间: ${game.startTime}`);
    lines.push(`结束时间: ${game.endTime || "未结束"}`);
    lines.push(`红方: ${game.redPlayer}`);
    lines.push(`黑方: ${game.blackPlayer}`);
    lines.push(`Server Bot 对局: ${game.isServerBotGame ? "是" : "否"}`);
    lines.push("");
    lines.push("-".repeat(50));
    lines.push("对局结果");
    lines.push("-".repeat(50));

    if (game.result) {
      const resultText = game.result === "draw" ? "和棋" :
        game.result === "red" ? "红方胜" : "黑方胜";
      lines.push(`结果: ${resultText}`);
      lines.push(`原因: ${game.reason || "未知"}`);
    } else {
      lines.push("结果: 未完成");
    }
    lines.push("");

    lines.push("-".repeat(50));
    lines.push("走法记录");
    lines.push("-".repeat(50));
    lines.push("");

    for (const move of game.moves) {
      const sideText = move.side === "red" ? "红" : "黑";
      let moveLine = `${move.moveNumber}. [${sideText}] ${move.ucciMove}`;

      if (move.thinking) {
        moveLine += `\n   思考: ${move.thinking}`;
      }

      lines.push(moveLine);
    }

    // 添加 LLM 对话记录
    if (game.conversations && game.conversations.length > 0) {
      lines.push("");
      lines.push("-".repeat(50));
      lines.push("LLM 对话记录");
      lines.push("-".repeat(50));
      lines.push("");

      for (const conv of game.conversations) {
        lines.push(`[第${conv.moveNumber}手] ${conv.role}:`);
        lines.push(conv.content);
        lines.push("");
      }
    }

    lines.push("");
    lines.push("-".repeat(50));
    lines.push("FEN 记录");
    lines.push("-".repeat(50));
    lines.push(`初始 FEN: ${game.initialFen}`);
    if (game.finalFen) {
      lines.push(`最终 FEN: ${game.finalFen}`);
    }
    lines.push("");
    lines.push("=".repeat(50));

    return lines.join("\n");
  }

  /**
   * 生成游戏 ID
   */
  private generateGameId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 6);
    return `game_${timestamp}_${random}`;
  }

  /**
   * 获取当前对局
   */
  getCurrentGame(): GameRecord | null {
    return this.currentGame;
  }

  /**
   * 是否有正在进行的对局
   */
  hasActiveGame(): boolean {
    return this.currentGame !== null;
  }

  /**
   * 获取所有对局文件列表
   */
  listGames(): string[] {
    try {
      return readdirSync(this.gamesDir)
        .filter(f => f.endsWith(".json"))
        .sort()
        .reverse();
    } catch {
      return [];
    }
  }

  /**
   * 从数据库获取对局列表
   */
  listGamesFromDB(limit: number = 50, offset: number = 0) {
    if (!this.useDatabase) return [];
    try {
      const db = getDatabase();
      return db.listGames(limit, offset);
    } catch (error) {
      console.error("[GameRecorder] 从数据库获取对局列表失败:", error);
      return [];
    }
  }

  /**
   * 从数据库获取对局总数
   */
  getGamesCount(): number {
    if (!this.useDatabase) return 0;
    try {
      const db = getDatabase();
      return db.getGamesCount();
    } catch (error) {
      console.error("[GameRecorder] 从数据库获取对局数量失败:", error);
      return 0;
    }
  }

  /**
   * 从数据库获取对局详情
   */
  getGameById(gameId: string) {
    if (!this.useDatabase) return null;
    try {
      const db = getDatabase();
      return db.getGameById(gameId);
    } catch (error) {
      console.error("[GameRecorder] 从数据库获取对局详情失败:", error);
      return null;
    }
  }
}

// 全局单例
let gameRecorderInstance: GameRecorder | null = null;

/**
 * 获取全局对局记录器
 */
export function getGameRecorder(): GameRecorder {
  if (!gameRecorderInstance) {
    gameRecorderInstance = new GameRecorder();
  }
  return gameRecorderInstance;
}