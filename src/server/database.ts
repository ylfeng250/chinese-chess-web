/**
 * SQLite 数据库管理
 * 用于持久化存储对局记录和 LLM 对话历史
 */

import Database from "better-sqlite3";
import { join } from "path";

/**
 * 对局记录（数据库格式）
 */
export interface GameDBRecord {
  id: number;
  game_id: string;
  room_id: string;
  red_player: string;
  black_player: string;
  result: string | null;
  reason: string | null;
  start_time: string;
  end_time: string | null;
  initial_fen: string;
  final_fen: string | null;
  is_server_bot_game: number;
}

/**
 * 走法记录（数据库格式）
 */
export interface MoveDBRecord {
  id: number;
  game_id: string;
  move_number: number;
  ucci_move: string;
  fen: string;
  side: string;
  thinking: string | null;
  timestamp: string;
}

/**
 * LLM 对话记录（数据库格式）
 */
export interface LLMConversationDBRecord {
  id: number;
  game_id: string;
  move_number: number;
  role: string;
  content: string;
  timestamp: string;
}

/**
 * 对局详情（包含走法和对话）
 */
export interface GameDetail extends GameDBRecord {
  moves: MoveDBRecord[];
  conversations: LLMConversationDBRecord[];
}

/**
 * 数据库管理器
 */
export class DatabaseManager {
  private db: Database.Database;

  constructor(dbPath: string = "chess.db") {
    const fullPath = join(process.cwd(), dbPath);
    this.db = new Database(fullPath);
    this.db.pragma("journal_mode = WAL");
    this.initializeTables();
    console.log(`[Database] 数据库已初始化: ${fullPath}`);
  }

  /**
   * 初始化数据表
   */
  private initializeTables(): void {
    // 对局表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS games (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id TEXT UNIQUE NOT NULL,
        room_id TEXT NOT NULL,
        red_player TEXT NOT NULL,
        black_player TEXT NOT NULL,
        result TEXT,
        reason TEXT,
        start_time TEXT NOT NULL,
        end_time TEXT,
        initial_fen TEXT NOT NULL,
        final_fen TEXT,
        is_server_bot_game INTEGER DEFAULT 0
      )
    `);

    // 走法表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS moves (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id TEXT NOT NULL,
        move_number INTEGER NOT NULL,
        ucci_move TEXT NOT NULL,
        fen TEXT NOT NULL,
        side TEXT NOT NULL,
        thinking TEXT,
        timestamp TEXT NOT NULL,
        FOREIGN KEY (game_id) REFERENCES games(game_id)
      )
    `);

    // LLM 对话表
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS llm_conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id TEXT NOT NULL,
        move_number INTEGER NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        FOREIGN KEY (game_id) REFERENCES games(game_id)
      )
    `);

    // 创建索引
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_games_start_time ON games(start_time);
      CREATE INDEX IF NOT EXISTS idx_games_is_server_bot ON games(is_server_bot_game);
      CREATE INDEX IF NOT EXISTS idx_moves_game_id ON moves(game_id);
      CREATE INDEX IF NOT EXISTS idx_conversations_game_id ON llm_conversations(game_id);
    `);
  }

  /**
   * 插入对局
   */
  insertGame(game: {
    gameId: string;
    roomId: string;
    redPlayer: string;
    blackPlayer: string;
    initialFen: string;
    isServerBotGame: boolean;
    startTime: string;
  }): void {
    const stmt = this.db.prepare(`
      INSERT INTO games (game_id, room_id, red_player, black_player, initial_fen, is_server_bot_game, start_time)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      game.gameId,
      game.roomId,
      game.redPlayer,
      game.blackPlayer,
      game.initialFen,
      game.isServerBotGame ? 1 : 0,
      game.startTime
    );
  }

  /**
   * 更新对局结果
   */
  updateGameResult(
    gameId: string,
    result: string | null,
    reason: string | null,
    finalFen: string | null,
    endTime: string
  ): void {
    const stmt = this.db.prepare(`
      UPDATE games
      SET result = ?, reason = ?, final_fen = ?, end_time = ?
      WHERE game_id = ?
    `);
    stmt.run(result, reason, finalFen, endTime, gameId);
  }

  /**
   * 插入走法
   */
  insertMove(move: {
    gameId: string;
    moveNumber: number;
    ucciMove: string;
    fen: string;
    side: string;
    thinking?: string;
    timestamp: string;
  }): void {
    const stmt = this.db.prepare(`
      INSERT INTO moves (game_id, move_number, ucci_move, fen, side, thinking, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      move.gameId,
      move.moveNumber,
      move.ucciMove,
      move.fen,
      move.side,
      move.thinking || null,
      move.timestamp
    );
  }

  /**
   * 插入 LLM 对话
   */
  insertLLMConversation(conversation: {
    gameId: string;
    moveNumber: number;
    role: string;
    content: string;
    timestamp: string;
  }): void {
    const stmt = this.db.prepare(`
      INSERT INTO llm_conversations (game_id, move_number, role, content, timestamp)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(
      conversation.gameId,
      conversation.moveNumber,
      conversation.role,
      conversation.content,
      conversation.timestamp
    );
  }

  /**
   * 获取对局列表
   */
  listGames(limit: number = 50, offset: number = 0): GameDBRecord[] {
    const stmt = this.db.prepare(`
      SELECT * FROM games
      ORDER BY start_time DESC
      LIMIT ? OFFSET ?
    `);
    return stmt.all(limit, offset) as GameDBRecord[];
  }

  /**
   * 获取对局总数
   */
  getGamesCount(): number {
    const stmt = this.db.prepare(`SELECT COUNT(*) as count FROM games`);
    const result = stmt.get() as { count: number };
    return result.count;
  }

  /**
   * 获取单个对局详情
   */
  getGameById(gameId: string): GameDetail | null {
    const gameStmt = this.db.prepare(`SELECT * FROM games WHERE game_id = ?`);
    const game = gameStmt.get(gameId) as GameDBRecord | undefined;
    if (!game) return null;

    const movesStmt = this.db.prepare(`
      SELECT * FROM moves WHERE game_id = ? ORDER BY move_number
    `);
    const moves = movesStmt.all(gameId) as MoveDBRecord[];

    const conversationsStmt = this.db.prepare(`
      SELECT * FROM llm_conversations WHERE game_id = ? ORDER BY move_number, id
    `);
    const conversations = conversationsStmt.all(gameId) as LLMConversationDBRecord[];

    return {
      ...game,
      moves,
      conversations,
    };
  }

  /**
   * 获取对局的走法列表
   */
  getMovesByGameId(gameId: string): MoveDBRecord[] {
    const stmt = this.db.prepare(`
      SELECT * FROM moves WHERE game_id = ? ORDER BY move_number
    `);
    return stmt.all(gameId) as MoveDBRecord[];
  }

  /**
   * 获取对局的 LLM 对话列表
   */
  getConversationsByGameId(gameId: string): LLMConversationDBRecord[] {
    const stmt = this.db.prepare(`
      SELECT * FROM llm_conversations WHERE game_id = ? ORDER BY move_number, id
    `);
    return stmt.all(gameId) as LLMConversationDBRecord[];
  }

  /**
   * 关闭数据库连接
   */
  close(): void {
    this.db.close();
    console.log(`[Database] 数据库连接已关闭`);
  }
}

// 全局单例
let dbInstance: DatabaseManager | null = null;

/**
 * 获取数据库实例
 */
export function getDatabase(): DatabaseManager {
  if (!dbInstance) {
    dbInstance = new DatabaseManager();
  }
  return dbInstance;
}