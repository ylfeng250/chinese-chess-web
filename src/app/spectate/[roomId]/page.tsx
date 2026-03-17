"use client";

import { useParams } from "next/navigation";
import { Suspense, useState, useEffect, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  RoomInfo,
  MoveResult,
  GameOverData,
  SpectateJoinedData,
} from "@/types";
import ChessBoard from "@/components/ChessBoard";
import { GameInfo } from "@/components/GameInfo";

function SpectateContent() {
  const params = useParams();
  const roomId = params.roomId as string;

  const [socket, setSocket] = useState<Socket<
    ServerToClientEvents,
    ClientToServerEvents
  > | null>(null);
  const [roomInfo, setRoomInfo] = useState<RoomInfo | null>(null);
  const [lastMove, setLastMove] = useState<{ from: number; to: number } | null>(null);
  const [gameOver, setGameOver] = useState<GameOverData | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socketInstance = io(window.location.origin, {
      path: "/api/socket",
      autoConnect: true,
    });

    socketInstance.on("connect", () => {
      console.log("[Spectate] Connected");
      setConnected(true);
      socketInstance.emit("spectate-room", { roomId });
    });

    socketInstance.on("spectate-joined", (data: SpectateJoinedData) => {
      console.log("[Spectate] Joined room:", data.roomId);
      setRoomInfo(data.roomInfo);
    });

    socketInstance.on("move-made", (data: MoveResult) => {
      setLastMove({
        from: ucciToIndices(data.ucciMove.substring(0, 2)),
        to: ucciToIndices(data.ucciMove.substring(2, 4)),
      });
      setRoomInfo((prev) =>
        prev
          ? {
              ...prev,
              fen: data.fen,
              currentTurn: data.currentTurn,
            }
          : null
      );
    });

    socketInstance.on("game-over", (data: GameOverData) => {
      setGameOver(data);
    });

    socketInstance.on("disconnect", () => {
      console.log("[Spectate] Disconnected");
      setConnected(false);
    });

    setSocket(socketInstance);

    return () => {
      socketInstance.disconnect();
    };
  }, [roomId]);

  const ucciToIndices = (ucci: string): number => {
    const file = ucci.charCodeAt(0) - "a".charCodeAt(0);
    const rank = parseInt(ucci[1]);
    return rank * 9 + file;
  };

  if (!connected) {
    return (
      <div className="min-h-screen flex items-center justify-center text-gray-400">
        连接中...
      </div>
    );
  }

  if (!roomInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center text-gray-400">
        房间不存在
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 py-8">
      <div className="max-w-6xl mx-auto px-4">
        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-amber-400 mb-2">
            观战房间：{roomId}
          </h1>
          <div className="flex items-center justify-center gap-2 text-sm">
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? "bg-green-500" : "bg-red-500"
              }`}
            />
            <span className="text-gray-400">
              {connected ? "已连接" : "已断开"}
            </span>
          </div>
        </div>

        {/* Game Area */}
        <div className="grid md:grid-cols-3 gap-6">
          {/* Chess Board */}
          <div className="md:col-span-2">
            <div className="bg-gray-800/80 rounded-2xl p-4 shadow-xl backdrop-blur">
              <ChessBoard
                fen={roomInfo.fen}
                lastMove={lastMove}
                selectable={false}
                onMove={() => {}}
              />
            </div>
          </div>

          {/* Game Info */}
          <div className="space-y-4">
            <GameInfo
              roomId={roomId}
              redPlayer={roomInfo.redPlayer || "等待中..."}
              blackPlayer={roomInfo.blackPlayer || "等待中..."}
              currentTurn={roomInfo.currentTurn}
              isMyTurn={false}
              gameOver={gameOver}
              isSpectator={true}
            />

            {/* Game Status */}
            <div className="bg-gray-800/80 rounded-xl p-4 shadow-lg backdrop-blur">
              <h3 className="text-lg font-semibold text-gray-200 mb-3">
                游戏状态
              </h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-400">状态</span>
                  <span className="text-gray-200">
                    {roomInfo.status === "active" ? "进行中" : roomInfo.status === "waiting" ? "等待中" : "已结束"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">当前回合</span>
                  <span className="text-gray-200">
                    {roomInfo.currentTurn === 0 ? "红方" : "黑方"}
                  </span>
                </div>
              </div>
            </div>

            {/* Instructions */}
            <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4">
              <p className="text-sm text-blue-300">
                👁️ 你正在观战这场比赛
              </p>
              <p className="text-xs text-blue-400 mt-2">
                无法进行任何操作，只能观看双方对弈
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SpectatePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-gray-400">
          加载中...
        </div>
      }
    >
      <SpectateContent />
    </Suspense>
  );
}
