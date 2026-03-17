import { createServer } from "http";
import next from "next";
import { Server } from "socket.io";
import { RoomManager } from "./src/server/RoomManager";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "./src/types";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const roomManager = new RoomManager();

  const httpServer = createServer((req, res) => {
    // Handle /api/rooms before Next.js
    if (req.url === "/api/rooms" && req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Access-Control-Allow-Origin", "*");
      const rooms = roomManager.getActiveRooms();
      res.end(JSON.stringify(rooms));
      return;
    }
    handle(req, res);
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(
    httpServer,
    {
      path: "/api/socket",
      addTrailingSlash: false,
    }
  );

  io.on("connection", (socket) => {
    console.log(`[Socket] 连接: ${socket.id}`);

    socket.on("create-room", ({ playerName, side }) => {
      const room = roomManager.createRoom(socket.id, playerName, side);
      const player = room.getPlayer(socket.id)!;
      socket.join(room.roomId);
      socket.emit("room-created", {
        roomId: room.roomId,
        side: player.side,
      });
      console.log(
        `[Room] ${playerName} 创建房间 ${room.roomId}, 执${side === 0 ? "红" : "黑"}`
      );
    });

    socket.on("join-room", ({ roomId, playerName }) => {
      const room = roomManager.joinRoom(roomId, socket.id, playerName);
      if (!room) {
        socket.emit("error", { message: "房间不存在或已满" });
        return;
      }

      const player = room.getPlayer(socket.id)!;
      socket.join(roomId);
      socket.emit("room-joined", {
        roomId,
        side: player.side,
        roomInfo: room.getRoomInfo(),
      });

      const roomInfo = room.getRoomInfo();
      io.to(roomId).emit("game-start", roomInfo);
      console.log(`[Room] ${playerName} 加入房间 ${roomId}`);
    });

    socket.on("move", ({ roomId, ucciMove }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) {
        socket.emit("error", { message: "房间不存在" });
        return;
      }

      const result = room.tryMove(socket.id, ucciMove);
      if (!result) {
        socket.emit("error", { message: "走法无效" });
        return;
      }

      io.to(roomId).emit("move-made", result);

      if (result.isMate) {
        const player = room.getPlayer(socket.id)!;
        const winner = player.side === 0 ? "red" : "black";
        io.to(roomId).emit("game-over", {
          winner,
          reason: "将死",
        });
      } else if (result.isDraw) {
        io.to(roomId).emit("game-over", {
          winner: "draw",
          reason: "双方不变作和",
        });
      }
    });

    socket.on("resign", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const result = room.resign(socket.id);
      if (result) {
        io.to(roomId).emit("game-over", result);
      }
    });

    socket.on("offer-draw", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const opponent = room.getOpponent(socket.id);
      if (opponent) {
        io.to(opponent.socketId).emit("draw-offer");
      }
    });

    socket.on("accept-draw", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const result = room.declareDraw("双方同意和棋");
      io.to(roomId).emit("draw-accepted", result);
    });

    socket.on("reject-draw", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const opponent = room.getOpponent(socket.id);
      if (opponent) {
        io.to(opponent.socketId).emit("draw-rejected");
      }
    });

    // Agent-specific events
    socket.on("get-game-state", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) {
        socket.emit("error", { message: "房间不存在" });
        return;
      }

      const player = room.getPlayer(socket.id);
      if (!player) {
        socket.emit("error", { message: "你不是该房间的玩家" });
        return;
      }

      socket.emit("game-state", room.getRoomInfo());
    });

    socket.on("get-legal-moves", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) {
        socket.emit("error", { message: "房间不存在" });
        return;
      }

      const player = room.getPlayer(socket.id);
      if (!player) {
        socket.emit("error", { message: "你不是该房间的玩家" });
        return;
      }

      // Get legal moves from the engine via room
      const legalMoves = room.getLegalMovesForPlayer(socket.id);
      socket.emit("legal-moves", { roomId, moves: legalMoves || [] });
    });

    // List active rooms (for spectator feature)
    socket.on("list-rooms", () => {
      const rooms = roomManager.getActiveRooms();
      socket.emit("room-list", rooms);
    });

    // Spectator join (read-only)
    socket.on("spectate-room", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) {
        socket.emit("error", { message: "房间不存在" });
        return;
      }

      socket.join(roomId);
      socket.emit("spectate-joined", {
        roomId,
        roomInfo: room.getRoomInfo(),
      });
      console.log(`[Spectator] 用户 ${socket.id} 开始观战房间 ${roomId}`);
    });

    socket.on("disconnect", () => {
      console.log(`[Socket] 断开: ${socket.id}`);
      const room = roomManager.handleDisconnect(socket.id);
      if (room) {
        io.to(room.roomId).emit("opponent-disconnected");
      }
    });
  });

  httpServer.listen(port, () => {
    console.log(`> 服务器运行在 http://${hostname}:${port}`);
  });
});
