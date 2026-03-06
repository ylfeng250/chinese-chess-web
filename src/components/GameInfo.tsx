"use client";

import type { RoomInfo, GameOverData, Side } from "@/types";
import { useRouter } from "next/navigation";

interface GameInfoProps {
  roomId: string;
  roomInfo: RoomInfo | null;
  mySide: Side;
  gameOver: GameOverData | null;
  opponentDisconnected: boolean;
  drawOffered: boolean;
  onResign: () => void;
  onOfferDraw: () => void;
  onAcceptDraw: () => void;
  onRejectDraw: () => void;
  error: string;
}

export function GameInfo({
  roomId,
  roomInfo,
  mySide,
  gameOver,
  opponentDisconnected,
  drawOffered,
  onResign,
  onOfferDraw,
  onAcceptDraw,
  onRejectDraw,
  error,
}: GameInfoProps) {
  const router = useRouter();
  const isMyTurn = roomInfo?.currentTurn === mySide;

  return (
    <div className="w-64 bg-gray-800/80 rounded-2xl p-6 shadow-xl backdrop-blur space-y-5">
      {/* 房间号 */}
      <div className="text-center">
        <p className="text-xs text-gray-500 mb-1">房间号</p>
        <p className="font-mono text-xl text-white tracking-widest">{roomId}</p>
      </div>

      {/* 对局双方 */}
      <div className="space-y-3">
        <div
          className={`flex items-center gap-3 p-3 rounded-lg ${
            roomInfo?.currentTurn === 0
              ? "bg-red-500/10 border border-red-500/30"
              : "bg-gray-700/30"
          }`}
        >
          <div className="w-8 h-8 rounded-full bg-red-700 flex items-center justify-center text-white text-sm font-bold">
            红
          </div>
          <div className="flex-1">
            <p className="text-sm text-gray-300">
              {roomInfo?.redPlayer || "等待中..."}
              {mySide === 0 && <span className="text-amber-400 ml-1">(我)</span>}
            </p>
          </div>
          {roomInfo?.currentTurn === 0 && !gameOver && (
            <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
          )}
        </div>

        <div
          className={`flex items-center gap-3 p-3 rounded-lg ${
            roomInfo?.currentTurn === 1
              ? "bg-gray-400/10 border border-gray-400/30"
              : "bg-gray-700/30"
          }`}
        >
          <div className="w-8 h-8 rounded-full bg-gray-800 border border-gray-500 flex items-center justify-center text-white text-sm font-bold">
            黑
          </div>
          <div className="flex-1">
            <p className="text-sm text-gray-300">
              {roomInfo?.blackPlayer || "等待中..."}
              {mySide === 1 && <span className="text-amber-400 ml-1">(我)</span>}
            </p>
          </div>
          {roomInfo?.currentTurn === 1 && !gameOver && (
            <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
          )}
        </div>
      </div>

      {/* 当前状态 */}
      {!gameOver && (
        <div className="text-center">
          <p className={`text-sm font-medium ${isMyTurn ? "text-green-400" : "text-gray-500"}`}>
            {isMyTurn ? "轮到你走棋" : "等待对手走棋..."}
          </p>
        </div>
      )}

      {/* 求和对话框 */}
      {drawOffered && !gameOver && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
          <p className="text-sm text-amber-300 mb-2 text-center">对手请求和棋</p>
          <div className="flex gap-2">
            <button
              onClick={onAcceptDraw}
              className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm rounded-lg transition-colors"
            >
              同意
            </button>
            <button
              onClick={onRejectDraw}
              className="flex-1 py-1.5 bg-gray-600 hover:bg-gray-700 text-white text-sm rounded-lg transition-colors"
            >
              拒绝
            </button>
          </div>
        </div>
      )}

      {/* 对手断线 */}
      {opponentDisconnected && !gameOver && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-3 text-center">
          <p className="text-sm text-yellow-300">对手已断开连接</p>
          <p className="text-xs text-gray-500">等待对手重连...</p>
        </div>
      )}

      {/* 操作按钮 */}
      {!gameOver && (
        <div className="space-y-2">
          <button
            onClick={onOfferDraw}
            className="w-full py-2 bg-gray-600 hover:bg-gray-700 text-white text-sm rounded-lg transition-colors"
          >
            求和
          </button>
          <button
            onClick={onResign}
            className="w-full py-2 bg-red-700/60 hover:bg-red-700 text-white text-sm rounded-lg transition-colors"
          >
            认输
          </button>
        </div>
      )}

      {/* 游戏结束 */}
      {gameOver && (
        <div className="text-center space-y-3">
          <div className="bg-gray-700/50 rounded-lg p-3">
            <p className="text-lg font-bold text-amber-400">
              {gameOver.winner === "draw"
                ? "和棋"
                : gameOver.winner === (mySide === 0 ? "red" : "black")
                  ? "你赢了！"
                  : "你输了"}
            </p>
            <p className="text-xs text-gray-500 mt-1">{gameOver.reason}</p>
          </div>
          <button
            onClick={() => router.push("/")}
            className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-black text-sm font-semibold rounded-lg transition-colors"
          >
            返回大厅
          </button>
        </div>
      )}

      {/* 错误 */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-2">
          <p className="text-xs text-red-400">{error}</p>
        </div>
      )}
    </div>
  );
}
