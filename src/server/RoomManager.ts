import { GameRoom } from "./GameRoom";
import type { Side } from "../types";

function generateRoomId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let id = "";
  for (let i = 0; i < 6; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

export class RoomManager {
  private rooms: Map<string, GameRoom> = new Map();
  private socketToRoom: Map<string, string> = new Map();

  private static ROOM_EXPIRE_MS = 30 * 60 * 1000; // 30分钟

  createRoom(socketId: string, playerName: string, side: Side): GameRoom {
    let roomId: string;
    do {
      roomId = generateRoomId();
    } while (this.rooms.has(roomId));

    const room = new GameRoom(roomId, side);
    room.addPlayer(socketId, playerName);
    this.rooms.set(roomId, room);
    this.socketToRoom.set(socketId, roomId);

    this.cleanupExpired();
    return room;
  }

  joinRoom(
    roomId: string,
    socketId: string,
    playerName: string
  ): GameRoom | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    if (room.playerCount >= 2) return null;
    if (room.isFinished) return null;

    const player = room.addPlayer(socketId, playerName);
    if (!player) return null;

    this.socketToRoom.set(socketId, roomId);
    return room;
  }

  getRoom(roomId: string): GameRoom | undefined {
    return this.rooms.get(roomId);
  }

  getRoomBySocket(socketId: string): GameRoom | undefined {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return undefined;
    return this.rooms.get(roomId);
  }

  handleDisconnect(socketId: string): GameRoom | undefined {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return undefined;

    const room = this.rooms.get(roomId);
    this.socketToRoom.delete(socketId);

    if (room) {
      room.removePlayer(socketId);
      if (room.playerCount === 0) {
        this.rooms.delete(roomId);
        return undefined;
      }
    }
    return room;
  }

  getActiveRooms(): Array<{
    roomId: string;
    redPlayer: string | null;
    blackPlayer: string | null;
    status: "waiting" | "active" | "finished";
    currentTurn: Side | null;
    playerCount: number;
    createdAt: number;
  }> {
    this.cleanupExpired();
    return Array.from(this.rooms.values()).map((room) => {
      const info = room.getRoomInfo();
      return {
        roomId: room.roomId,
        redPlayer: info.redPlayer,
        blackPlayer: info.blackPlayer,
        status: info.status as "waiting" | "active" | "finished",
        currentTurn: info.currentTurn !== undefined ? info.currentTurn : null,
        playerCount: room.playerCount,
        createdAt: room.createdAt,
      };
    });
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, room] of this.rooms) {
      if (now - room.createdAt > RoomManager.ROOM_EXPIRE_MS && room.playerCount === 0) {
        this.rooms.delete(id);
      }
    }
  }
}
