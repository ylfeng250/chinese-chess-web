import { createServer } from "http";
import next from "next";
import { Server } from "socket.io";
import { RoomManager } from "./src/server/RoomManager";
import { ServerBot } from "./src/server/ServerBot";
import { getGameRecorder } from "./src/server/GameRecorder";
import { loadConfig } from "./src/config";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  RoomInfo,
} from "./src/types";

// 加载配置
const config = loadConfig();

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = config.server.port;

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const roomManager = new RoomManager();
  const gameRecorder = getGameRecorder();

  // 存储房间对应的游戏记录信息
  const roomGameInfo = new Map<string, {
    isServerBotGame: boolean;
    botThinking: string;
  }>();

  // 创建内置 Server Bot
  let serverBot: ServerBot | null = null;

  if (config.serverBot.enabled) {
    serverBot = new ServerBot({
      serverUrl: `http://localhost:${port}`,
      playerName: config.serverBot.name,
      apiKey: config.openai.apiKey || undefined,
      baseURL: config.openai.baseUrl,
      model: config.openai.model,
      enableThinking: false,  // 暂时关闭思考模式，直接输出走法
      maxTokens: 10,
      maxHistoryMoves: 4,
    });

    // 连接 Server Bot
    serverBot.connect().then(() => {
      const mode = config.openai.apiKey ? "LLM 模式" : "随机走法模式";
      console.log(`[ServerBot] 内置 Agent "${config.serverBot.name}" 已启动 (${mode})`);
      serverBot!.createRoomAndWait(1);
    }).catch((err) => {
      console.error(`[ServerBot] 启动失败:`, err.message);
    });
  } else {
    console.log(`[ServerBot] 内置 Agent 已禁用`);
  }

  const httpServer = createServer((req, res) => {
    // Handle /api/rooms before Next.js
    if (req.url === "/api/rooms" && req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Access-Control-Allow-Origin", "*");
      const rooms = roomManager.getActiveRooms();
      res.end(JSON.stringify(rooms));
      return;
    }

    // Handle /api/server-bot status
    if (req.url === "/api/server-bot" && req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.end(JSON.stringify({
        enabled: serverBot !== null && serverBot.isConnected(),
        name: config.serverBot.name,
        roomId: serverBot?.getRoomId() || null,
      }));
      return;
    }

    // Handle /api/games - list historical games
    if (req.url?.startsWith("/api/games") && req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Access-Control-Allow-Origin", "*");

      // Check if it's a specific game request
      const match = req.url.match(/^\/api\/games\/([^\/]+)$/);
      if (match) {
        const gameId = match[1];
        const gameDetail = gameRecorder.getGameById(gameId);
        if (gameDetail) {
          res.end(JSON.stringify(gameDetail));
        } else {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: "对局不存在" }));
        }
        return;
      }

      // List games with pagination
      const url = new URL(req.url, `http://localhost`);
      const limit = parseInt(url.searchParams.get("limit") || "50");
      const offset = parseInt(url.searchParams.get("offset") || "0");

      const games = gameRecorder.listGamesFromDB(limit, offset);
      const total = gameRecorder.getGamesCount();
      res.end(JSON.stringify({ games, total, limit, offset }));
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

  // 设置 Server Bot 思考回调
  if (serverBot) {
    serverBot.setThinkingCallback((thinking: string, isComplete: boolean) => {
      const botRoomId = serverBot?.getRoomId();
      const ts = Date.now();
      console.log(`[ThinkingCallback] [${ts}] roomId=${botRoomId}, thinking="${thinking.substring(0, 30)}...", isComplete=${isComplete}`);
      if (botRoomId) {
        // 存储思考内容
        const gameInfo = roomGameInfo.get(botRoomId);
        if (gameInfo) {
          gameInfo.botThinking += thinking;
        }
        // 广播思考过程到房间
        console.log(`[ThinkingCallback] [${ts}] 广播到房间 ${botRoomId}, 客户端数量: ${io.sockets.adapter.rooms.get(botRoomId)?.size || 0}`);
        io.to(botRoomId).emit("opponent-thinking", { thinking, isComplete });
        console.log(`[ThinkingCallback] [${Date.now()}] 广播完成`);
      }
    });

    // 设置 LLM 对话记录回调
    serverBot.setLLMConversationCallback((data) => {
      const currentMoveNumber = gameRecorder.getCurrentMoveNumber() + 1;
      if (gameRecorder.hasActiveGame()) {
        gameRecorder.recordLLMConversation({
          role: data.role,
          content: data.content,
          moveNumber: data.moveNumber || currentMoveNumber,
        });
      }
    });
  }

  // 开始新游戏时记录
  function startGameRecording(roomId: string, roomInfo: RoomInfo, isServerBotGame: boolean) {
    roomGameInfo.set(roomId, {
      isServerBotGame,
      botThinking: "",
    });

    gameRecorder.startGame({
      roomId,
      redPlayer: roomInfo.redPlayer || "红方",
      blackPlayer: roomInfo.blackPlayer || "黑方",
      initialFen: roomInfo.fen,
      isServerBotGame,
    });

    console.log(`[GameRecorder] 开始记录对局: ${roomId}, ServerBot: ${isServerBotGame}`);
  }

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

      // 开始记录对局
      const isServerBotGame = roomInfo.redPlayer === config.serverBot.name ||
                              roomInfo.blackPlayer === config.serverBot.name;
      startGameRecording(roomId, roomInfo, isServerBotGame);
    });

    // 挑战 Server Bot
    socket.on("challenge-server-bot", ({ playerName, side }) => {
      if (!serverBot || !serverBot.isConnected()) {
        socket.emit("error", { message: "Server Bot 当前不可用" });
        return;
      }

      const botRoomId = serverBot.getRoomId();
      if (botRoomId) {
        console.log(`[ServerBot] ${playerName} 挑战 Server Bot，加入房间 ${botRoomId}`);
        socket.emit("challenge-accepted", {
          roomId: botRoomId,
          message: `正在加入 Server Bot 的房间...`,
        });
      } else {
        const room = roomManager.createRoom(socket.id, playerName, side);
        const player = room.getPlayer(socket.id)!;
        socket.join(room.roomId);
        socket.emit("room-created", {
          roomId: room.roomId,
          side: player.side,
        });
        console.log(`[Room] ${playerName} 创建房间 ${room.roomId} 等待 Server Bot`);
        serverBot.acceptChallenge(room.roomId);
      }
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

      // 记录走法
      const player = room.getPlayer(socket.id)!;
      const gameInfo = roomGameInfo.get(roomId);
      gameRecorder.recordMove({
        ucciMove,
        fen: result.fen,
        side: player.side === 0 ? "red" : "black",
        thinking: gameInfo?.isServerBotGame ? gameInfo.botThinking : undefined,
      });

      // 清空思考缓存
      if (gameInfo) {
        gameInfo.botThinking = "";
      }

      if (result.isMate) {
        const winner = player.side === 0 ? "red" : "black";
        io.to(roomId).emit("game-over", {
          winner,
          reason: "将死",
        });

        // 结束记录
        gameRecorder.endGame({
          result: winner,
          reason: "将死",
          finalFen: result.fen,
        });
        roomGameInfo.delete(roomId);

        if (serverBot) {
          setTimeout(() => {
            serverBot.createRoomAndWait(1);
          }, 2000);
        }
      } else if (result.isDraw) {
        io.to(roomId).emit("game-over", {
          winner: "draw",
          reason: "双方不变作和",
        });

        gameRecorder.endGame({
          result: "draw",
          reason: "双方不变作和",
          finalFen: result.fen,
        });
        roomGameInfo.delete(roomId);

        if (serverBot) {
          setTimeout(() => {
            serverBot.createRoomAndWait(1);
          }, 2000);
        }
      }
    });

    socket.on("resign", ({ roomId }) => {
      const room = roomManager.getRoom(roomId);
      if (!room) return;

      const result = room.resign(socket.id);
      if (result) {
        io.to(roomId).emit("game-over", result);

        gameRecorder.endGame({
          result: result.winner,
          reason: result.reason,
        });
        roomGameInfo.delete(roomId);

        if (serverBot) {
          setTimeout(() => {
            serverBot.createRoomAndWait(1);
          }, 2000);
        }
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

      gameRecorder.endGame({
        result: "draw",
        reason: "双方同意和棋",
      });
      roomGameInfo.delete(roomId);

      if (serverBot) {
        setTimeout(() => {
          serverBot.createRoomAndWait(1);
        }, 2000);
      }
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

        // 如果是 Server Bot 对局，结束记录
        const gameInfo = roomGameInfo.get(room.roomId);
        if (gameInfo && gameRecorder.hasActiveGame()) {
          gameRecorder.endGame({
            reason: "对手断线",
          });
          roomGameInfo.delete(room.roomId);
        }
      }
    });
  });

  httpServer.listen(port, () => {
    console.log(`> 服务器运行在 http://${hostname}:${port}`);
    if (serverBot) {
      console.log(`> 内置 Agent "${config.serverBot.name}" 已启用`);
    }
    console.log(`> 对局记录保存在 games/ 目录`);
  });
});