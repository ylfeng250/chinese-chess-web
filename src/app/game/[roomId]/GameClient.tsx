"use client";

import { useSocket } from "@/hooks/useSocket";
import { GameBoard } from "@/components/GameBoard";
import { GameInfo } from "@/components/GameInfo";
import type { Side } from "@/types";

interface GameClientProps {
  roomId: string;
  playerName: string;
  isCreate: boolean;
  createSide: Side;
}

export default function GameClient({
  roomId,
  playerName,
  isCreate,
  createSide,
}: GameClientProps) {
  const {
    connected,
    actualRoomId,
    roomInfo,
    gameStarted,
    lastMove,
    gameOver,
    opponentDisconnected,
    drawOffered,
    mySide,
    opponentThinking,
    opponentThinkingComplete,
    sendMove,
    resign,
    offerDraw,
    acceptDraw,
    rejectDraw,
    error,
  } = useSocket({ roomId, playerName, isCreate, createSide });

  if (!connected) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-gray-400">正在连接服务器...</p>
        </div>
      </div>
    );
  }

  if (!gameStarted) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center bg-gray-800/80 rounded-2xl p-10 shadow-xl">
          <h2 className="text-2xl font-bold text-amber-400 mb-4">等待对手加入</h2>
          <p className="text-gray-300 mb-6">
            房间号：
            <span className="font-mono text-2xl text-white tracking-widest">
              {actualRoomId}
            </span>
          </p>
          <p className="text-gray-500 text-sm mb-2">
            将房间号分享给好友，等待对手加入
          </p>
          <p className="text-gray-500 text-sm">
            你执{mySide === 0 ? "红" : "黑"}棋
          </p>
          {error && (
            <p className="text-red-400 mt-4 text-sm">{error}</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="flex gap-6 items-start">
        <GameBoard
          mySide={mySide}
          currentTurn={roomInfo?.currentTurn ?? 0}
          lastMoveResult={lastMove}
          gameOver={gameOver}
          error={error}
          onMove={sendMove}
        />
        <GameInfo
          roomId={actualRoomId}
          redPlayer={roomInfo?.redPlayer || "等待中..."}
          blackPlayer={roomInfo?.blackPlayer || "等待中..."}
          currentTurn={roomInfo?.currentTurn ?? null}
          isMyTurn={roomInfo?.currentTurn === mySide}
          gameOver={gameOver}
          isSpectator={false}
          onResign={resign}
          onOfferDraw={offerDraw}
          onAcceptDraw={acceptDraw}
          onRejectDraw={rejectDraw}
          error={error}
          opponentThinking={opponentThinking}
          opponentThinkingComplete={opponentThinkingComplete}
        />
      </div>
    </div>
  );
}
