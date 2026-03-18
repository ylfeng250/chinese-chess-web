"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  BOARD_WIDTH,
  BOARD_HEIGHT,
  SQUARE_SIZE,
  PIECE_IMAGE_MAP,
} from "@/constants";
import { XiangQiEngine } from "@/engine/index";
import { IN_BOARD, FILE_X, RANK_Y } from "@/engine/position";
import { unsafeSquare } from "@/engine/types";
import { CoordinateSystem } from "@/game/CoordinateSystem";

interface PieceData {
  sq: number;
  pieceType: number;
  x: number;
  y: number;
}

interface MoveRecord {
  id: number;
  game_id: string;
  move_number: number;
  ucci_move: string;
  fen: string;
  side: string;
  thinking: string | null;
  timestamp: string;
}

interface LLMConversationRecord {
  id: number;
  game_id: string;
  move_number: number;
  role: string;
  content: string;
  timestamp: string;
}

interface GameDetail {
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
  moves: MoveRecord[];
  conversations: LLMConversationRecord[];
}

interface ReplayBoardProps {
  fen: string;
  lastMove?: { from: string; to: string } | null;
}

/**
 * Convert UCCI coordinate to engine square index
 * UCCI: file 'a'-'i' (left to right from Red view), rank '0'-'9' (bottom to top from Red view)
 */
function ucciToSquare(ucci: string): number {
  const file = ucci.charCodeAt(0) - 97; // 'a' = 0, 'i' = 8
  const rank = parseInt(ucci[1]); // '0' = 0, '9' = 9
  // Convert to internal square representation (engine uses file 3-11, rank 3-12)
  return (rank + 3) * 16 + (file + 3);
}

function ReplayBoard({ fen, lastMove }: ReplayBoardProps) {
  const engineRef = useRef<XiangQiEngine>(new XiangQiEngine());
  const [pieces, setPieces] = useState<PieceData[]>([]);

  const engine = engineRef.current;

  const buildPieces = useCallback(() => {
    engine.loadFen(fen);
    const newPieces: PieceData[] = [];
    for (let i = 0; i < 256; i++) {
      if (IN_BOARD(i)) {
        const pieceType = engine.getPiece(unsafeSquare(i));
        const pos = CoordinateSystem.getScreenPosition(i, false, false);
        newPieces.push({ sq: i, pieceType, x: pos.x, y: pos.y });
      }
    }
    return newPieces;
  }, [engine, fen]);

  useEffect(() => {
    setPieces(buildPieces());
  }, [buildPieces]);

  // Parse last move for highlighting
  const lastMoveSquares = useMemo(() => {
    if (!lastMove) return null;
    const fromPos = CoordinateSystem.getScreenPosition(ucciToSquare(lastMove.from), false, false);
    const toPos = CoordinateSystem.getScreenPosition(ucciToSquare(lastMove.to), false, false);
    return { from: fromPos, to: toPos };
  }, [lastMove]);

  return (
    <div
      className="game-board w-[400px] aspect-[521/577] relative shadow-2xl rounded-sm"
      style={{
        backgroundImage: "url(/images/board.jpg)",
        backgroundSize: "100% 100%",
      }}
    >
      {/* Last move highlight */}
      {lastMoveSquares && (
        <>
          <div
            style={{
              position: "absolute",
              left: `${(lastMoveSquares.from.x / BOARD_WIDTH) * 100}%`,
              top: `${(lastMoveSquares.from.y / BOARD_HEIGHT) * 100}%`,
              width: `${(SQUARE_SIZE / BOARD_WIDTH) * 100}%`,
              height: `${(SQUARE_SIZE / BOARD_HEIGHT) * 100}%`,
              backgroundColor: "rgba(255, 255, 0, 0.3)",
              pointerEvents: "none",
              zIndex: 5,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: `${(lastMoveSquares.to.x / BOARD_WIDTH) * 100}%`,
              top: `${(lastMoveSquares.to.y / BOARD_HEIGHT) * 100}%`,
              width: `${(SQUARE_SIZE / BOARD_WIDTH) * 100}%`,
              height: `${(SQUARE_SIZE / BOARD_HEIGHT) * 100}%`,
              backgroundColor: "rgba(255, 255, 0, 0.3)",
              pointerEvents: "none",
              zIndex: 5,
            }}
          />
        </>
      )}

      {/* Pieces */}
      {pieces.map((piece) => {
        const texture = PIECE_IMAGE_MAP[piece.pieceType];
        if (!texture || piece.pieceType === 0) return null;
        return (
          <img
            key={piece.sq}
            src={texture}
            alt="piece"
            style={{
              position: "absolute",
              left: `${(piece.x / BOARD_WIDTH) * 100}%`,
              top: `${(piece.y / BOARD_HEIGHT) * 100}%`,
              width: `${(SQUARE_SIZE / BOARD_WIDTH) * 100}%`,
              height: `${(SQUARE_SIZE / BOARD_HEIGHT) * 100}%`,
              pointerEvents: "none",
              zIndex: 10,
            }}
          />
        );
      })}
    </div>
  );
}

export default async function ReplayPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;

  return <ReplayContent gameId={gameId} />;
}

function ReplayContent({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [game, setGame] = useState<GameDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentMoveIndex, setCurrentMoveIndex] = useState(-1);
  const [selectedConversationMove, setSelectedConversationMove] = useState<number | null>(null);

  useEffect(() => {
    async function fetchGame() {
      try {
        const res = await fetch(`/api/games/${gameId}`);
        if (res.ok) {
          const data = await res.json();
          setGame(data);
        } else {
          setError("对局不存在");
        }
      } catch (err) {
        setError("加载失败");
      } finally {
        setLoading(false);
      }
    }
    fetchGame();
  }, [gameId]);

  const currentFen = useMemo(() => {
    if (!game) return "";
    if (currentMoveIndex < 0) return game.initial_fen;
    if (currentMoveIndex >= game.moves.length) return game.final_fen || game.moves[game.moves.length - 1]?.fen || game.initial_fen;
    return game.moves[currentMoveIndex].fen;
  }, [game, currentMoveIndex]);

  const lastMove = useMemo(() => {
    if (!game || currentMoveIndex < 0) return null;
    const move = game.moves[currentMoveIndex];
    if (!move) return null;
    return {
      from: move.ucci_move.slice(0, 2),
      to: move.ucci_move.slice(2, 4),
    };
  }, [game, currentMoveIndex]);

  const formatDate = (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getResultText = (result: string | null) => {
    if (!result) return "未完成";
    switch (result) {
      case "red":
        return "红方胜";
      case "black":
        return "黑方胜";
      case "draw":
        return "和棋";
      default:
        return result;
    }
  };

  const goToMove = (index: number) => {
    if (!game) return;
    setCurrentMoveIndex(Math.max(-1, Math.min(game.moves.length - 1, index)));
  };

  const goToFirst = () => goToMove(-1);
  const goToPrev = () => goToMove(currentMoveIndex - 1);
  const goToNext = () => goToMove(currentMoveIndex + 1);
  const goToLast = () => game && goToMove(game.moves.length - 1);

  // Get conversations for selected move
  const selectedConversations = useMemo(() => {
    if (!game || selectedConversationMove === null) return [];
    return game.conversations.filter(c => c.move_number === selectedConversationMove);
  }, [game, selectedConversationMove]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-400 mx-auto"></div>
          <p className="text-gray-400 mt-4">加载中...</p>
        </div>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-400">{error || "对局不存在"}</p>
          <button
            onClick={() => router.push("/history")}
            className="mt-4 px-4 py-2 bg-amber-500 text-black rounded-lg"
          >
            返回历史列表
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 p-4">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-amber-400">对局复盘</h1>
            <p className="text-gray-500 text-sm">{game.game_id}</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => router.push("/history")}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
            >
              历史列表
            </button>
            <button
              onClick={() => router.push("/")}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
            >
              返回首页
            </button>
          </div>
        </div>

        {/* Game Info */}
        <div className="bg-gray-800 rounded-lg p-4 mb-6">
          <div className="flex items-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-red-400">红方:</span>
              <span className="text-white">{game.red_player}</span>
            </div>
            <span className="text-gray-600">vs</span>
            <div className="flex items-center gap-2">
              <span className="text-gray-300">黑方:</span>
              <span className="text-white">{game.black_player}</span>
            </div>
            <div className="text-gray-400">
              {formatDate(game.start_time)}
            </div>
            <div className={`font-semibold ${
              game.result === "red" ? "text-red-400" :
              game.result === "black" ? "text-gray-200" :
              "text-yellow-400"
            }`}>
              {getResultText(game.result)}
              {game.reason && <span className="text-gray-500 ml-2">({game.reason})</span>}
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Board Section */}
          <div className="lg:col-span-1">
            <div className="bg-gray-800 rounded-lg p-4">
              <ReplayBoard fen={currentFen} lastMove={lastMove} />

              {/* Navigation Controls */}
              <div className="flex items-center justify-center gap-2 mt-4">
                <button
                  onClick={goToFirst}
                  disabled={currentMoveIndex < 0}
                  className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {"<<"}
                </button>
                <button
                  onClick={goToPrev}
                  disabled={currentMoveIndex < 0}
                  className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {"<"}
                </button>
                <span className="px-4 py-2 text-white min-w-[80px] text-center">
                  {currentMoveIndex < 0 ? "开局" : `${currentMoveIndex + 1}/${game.moves.length}`}
                </span>
                <button
                  onClick={goToNext}
                  disabled={currentMoveIndex >= game.moves.length - 1}
                  className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {">"}
                </button>
                <button
                  onClick={goToLast}
                  disabled={currentMoveIndex >= game.moves.length - 1}
                  className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {">>"}
                </button>
              </div>
            </div>
          </div>

          {/* Moves List */}
          <div className="lg:col-span-1">
            <div className="bg-gray-800 rounded-lg p-4 h-full">
              <h2 className="text-lg font-semibold text-white mb-4">走法记录</h2>
              <div className="space-y-1 max-h-[500px] overflow-y-auto">
                <div
                  onClick={() => goToMove(-1)}
                  className={`p-2 rounded cursor-pointer transition-colors ${
                    currentMoveIndex === -1 ? "bg-amber-500/20 border border-amber-500/50" : "hover:bg-gray-700"
                  }`}
                >
                  <span className="text-gray-400">开局</span>
                </div>
                {game.moves.map((move, index) => (
                  <div
                    key={move.id}
                    onClick={() => goToMove(index)}
                    className={`p-2 rounded cursor-pointer transition-colors ${
                      currentMoveIndex === index ? "bg-amber-500/20 border border-amber-500/50" : "hover:bg-gray-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={move.side === "red" ? "text-red-400" : "text-gray-300"}>
                        {move.move_number}. [{move.side === "red" ? "红" : "黑"}] {move.ucci_move}
                      </span>
                      {game.is_server_bot_game && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedConversationMove(
                              selectedConversationMove === move.move_number ? null : move.move_number
                            );
                          }}
                          className="text-xs px-2 py-1 bg-purple-500/20 text-purple-400 rounded hover:bg-purple-500/30"
                        >
                          AI思考
                        </button>
                      )}
                    </div>
                    {move.thinking && (
                      <p className="text-xs text-gray-500 mt-1 line-clamp-2">{move.thinking}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* LLM Conversations */}
          {game.is_server_bot_game && (
            <div className="lg:col-span-1">
              <div className="bg-gray-800 rounded-lg p-4 h-full">
                <h2 className="text-lg font-semibold text-white mb-4">
                  LLM 对话记录
                  {selectedConversationMove && (
                    <span className="text-sm text-gray-400 ml-2">
                      (第 {selectedConversationMove} 手)
                    </span>
                  )}
                </h2>
                <div className="space-y-3 max-h-[500px] overflow-y-auto">
                  {selectedConversations.length === 0 ? (
                    <p className="text-gray-500 text-sm">
                      {selectedConversationMove === null
                        ? "点击走法旁边的「AI思考」按钮查看对话记录"
                        : "该步没有对话记录"}
                    </p>
                  ) : (
                    selectedConversations.map((conv) => (
                      <div
                        key={conv.id}
                        className={`p-3 rounded-lg ${
                          conv.role === "user"
                            ? "bg-blue-500/10 border-l-2 border-blue-500"
                            : "bg-green-500/10 border-l-2 border-green-500"
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs font-semibold ${
                            conv.role === "user" ? "text-blue-400" : "text-green-400"
                          }`}>
                            {conv.role === "user" ? "用户提示" : "AI 响应"}
                          </span>
                        </div>
                        <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono">
                          {conv.content}
                        </pre>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}