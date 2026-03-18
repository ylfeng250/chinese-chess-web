"use client";

import type { GameOverData, Side } from "@/types";
import { useRouter } from "next/navigation";

interface GameInfoProps {
  roomId: string;
  redPlayer: string;
  blackPlayer: string;
  currentTurn: Side | null;
  isMyTurn: boolean;
  gameOver: GameOverData | null;
  isSpectator?: boolean;
  onResign?: () => void;
  onOfferDraw?: () => void;
  onAcceptDraw?: () => void;
  onRejectDraw?: () => void;
  error?: string;
  opponentThinking?: string[];
  opponentThinkingComplete?: boolean;
}

export function GameInfo({
  roomId,
  redPlayer,
  blackPlayer,
  currentTurn,
  isMyTurn,
  gameOver,
  isSpectator = false,
  onResign,
  onOfferDraw,
  onAcceptDraw,
  onRejectDraw,
  error,
  opponentThinking = [],
  opponentThinkingComplete = false,
}: GameInfoProps) {
  const router = useRouter();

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
            currentTurn === 0
              ? "bg-red-500/10 border border-red-500/30"
              : "bg-gray-700/30"
          }`}
        >
          <div className="w-8 h-8 rounded-full bg-red-700 flex items-center justify-center text-white text-sm font-bold">
            红
          </div>
          <div className="flex-1">
            <p className="text-sm text-gray-300">{redPlayer}</p>
          </div>
          {currentTurn === 0 && !gameOver && (
            <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
          )}
        </div>

        <div
          className={`flex items-center gap-3 p-3 rounded-lg ${
            currentTurn === 1
              ? "bg-gray-400/10 border border-gray-400/30"
              : "bg-gray-700/30"
          }`}
        >
          <div className="w-8 h-8 rounded-full bg-gray-800 border border-gray-500 flex items-center justify-center text-white text-sm font-bold">
            黑
          </div>
          <div className="flex-1">
            <p className="text-sm text-gray-300">{blackPlayer}</p>
          </div>
          {currentTurn === 1 && !gameOver && (
            <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
          )}
        </div>
      </div>

      {/* 当前状态 */}
      {!gameOver && !isSpectator && (
        <div className="text-center">
          <p className={`text-sm font-medium ${isMyTurn ? "text-green-400" : "text-gray-500"}`}>
            {isMyTurn ? "轮到你走棋" : "等待对手走棋..."}
          </p>
        </div>
      )}

      {/* 对手思考过程 */}
      {opponentThinking.length > 0 && !gameOver && !isSpectator && (
        <div className="bg-gray-700/50 rounded-lg p-3">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
            <p className="text-xs text-blue-400 font-medium">对手思考中...</p>
          </div>
          <div className="text-xs text-gray-300 max-h-32 overflow-y-auto whitespace-pre-wrap break-words">
            {opponentThinking.join("")}
            {!opponentThinkingComplete && (
              <span className="inline-block w-1 h-3 bg-blue-400 animate-pulse ml-0.5" />
            )}
          </div>
        </div>
      )}

      {/*  spectator mode */}
      {isSpectator && (
        <div className="text-center">
          <p className="text-sm text-blue-400 font-medium">👁️ 观战模式</p>
        </div>
      )}

      {/* 操作按钮 */}
      {!gameOver && !isSpectator && onResign && onOfferDraw && (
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
                : gameOver.winner === "red"
                  ? "红方获胜"
                  : "黑方获胜"}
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
