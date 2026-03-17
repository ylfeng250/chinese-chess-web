import { XiangQiEngine } from "../engine/index";
import type { GameOverData, MoveResult, RoomInfo, Side } from "../types";

const INITIAL_FEN =
  "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";

export interface PlayerInfo {
  socketId: string;
  name: string;
  side: Side;
}

export class GameRoom {
  readonly roomId: string;
  private engine: XiangQiEngine;
  private players: Map<string, PlayerInfo> = new Map();
  private status: "waiting" | "active" | "finished" = "waiting";
  private creatorSide: Side;
  createdAt: number;

  constructor(roomId: string, creatorSide: Side) {
    this.roomId = roomId;
    this.engine = new XiangQiEngine();
    this.creatorSide = creatorSide;
    this.createdAt = Date.now();
  }

  addPlayer(socketId: string, name: string): PlayerInfo | null {
    if (this.players.size >= 2) return null;

    let side: Side;
    if (this.players.size === 0) {
      side = this.creatorSide;
    } else {
      side = this.creatorSide === 0 ? 1 : 0;
    }

    const player: PlayerInfo = { socketId, name, side };
    this.players.set(socketId, player);

    if (this.players.size === 2) {
      this.status = "active";
    }
    return player;
  }

  removePlayer(socketId: string): boolean {
    return this.players.delete(socketId);
  }

  getPlayer(socketId: string): PlayerInfo | undefined {
    return this.players.get(socketId);
  }

  getOpponent(socketId: string): PlayerInfo | undefined {
    for (const [id, player] of this.players) {
      if (id !== socketId) return player;
    }
    return undefined;
  }

  get playerCount(): number {
    return this.players.size;
  }

  get isPlaying(): boolean {
    return this.status === "active";
  }

  get isFinished(): boolean {
    return this.status === "finished";
  }

  tryMove(socketId: string, ucciMove: string): MoveResult | null {
    if (this.status !== "active") return null;

    const player = this.players.get(socketId);
    if (!player) return null;

    if (this.engine.sdPlayer !== player.side) return null;

    const success = this.engine.makeMove(ucciMove);
    if (!success) return null;

    const isMate = this.engine.isMate();
    const repStatus = this.engine.repStatus(3);
    const isDraw = repStatus > 0;

    if (isMate || isDraw) {
      this.status = "finished";
    }

    return {
      ucciMove,
      fen: this.engine.getFen(),
      currentTurn: this.engine.sdPlayer,
      inCheck: this.engine.inCheck(),
      isMate,
      isDraw,
      captured: this.engine.captured(),
    };
  }

  resign(socketId: string): GameOverData | null {
    if (this.status !== "active") return null;
    const player = this.players.get(socketId);
    if (!player) return null;

    this.status = "finished";
    const winner = player.side === 0 ? "black" : "red";
    return { winner, reason: `${player.name} 认输` };
  }

  declareDraw(reason: string): GameOverData {
    this.status = "finished";
    return { winner: "draw", reason };
  }

  getRoomInfo(): RoomInfo {
    let redPlayer: string | null = null;
    let blackPlayer: string | null = null;
    for (const player of this.players.values()) {
      if (player.side === 0) redPlayer = player.name;
      else blackPlayer = player.name;
    }
    return {
      roomId: this.roomId,
      redPlayer,
      blackPlayer,
      status: this.status,
      currentTurn: this.engine.sdPlayer,
      fen: this.engine.getFen(),
    };
  }

  getLegalMovesForPlayer(socketId: string): string[] | null {
    const player = this.players.get(socketId);
    if (!player) return null;

    // Only return moves if it's this player's turn
    if (this.engine.sdPlayer !== player.side) {
      return [];
    }

    return this.engine.getAllLegalMoves();
  }
}
