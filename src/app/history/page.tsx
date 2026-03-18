"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";

interface GameRecord {
  id: number;
  game_id: string;
  room_id: string;
  red_player: string;
  black_player: string;
  result: string | null;
  reason: string | null;
  start_time: string;
  end_time: string | null;
  is_server_bot_game: number;
}

interface GamesResponse {
  games: GameRecord[];
  total: number;
  limit: number;
  offset: number;
}

export default function HistoryPage() {
  const router = useRouter();
  const [games, setGames] = useState<GameRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const pageSize = 20;

  const fetchGames = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/games?limit=${pageSize}&offset=${page * pageSize}`);
      if (res.ok) {
        const data: GamesResponse = await res.json();
        setGames(data.games);
        setTotal(data.total);
      }
    } catch (err) {
      console.error("Failed to fetch games:", err);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchGames();
  }, [fetchGames]);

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

  const getResultColor = (result: string | null) => {
    if (!result) return "text-gray-400";
    switch (result) {
      case "red":
        return "text-red-400";
      case "black":
        return "text-gray-200";
      case "draw":
        return "text-yellow-400";
      default:
        return "text-gray-400";
    }
  };

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="min-h-screen bg-gray-900 p-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-amber-400">历史对局</h1>
          <button
            onClick={() => router.push("/")}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
          >
            返回首页
          </button>
        </div>

        {/* Stats */}
        <div className="bg-gray-800 rounded-lg p-4 mb-6">
          <p className="text-gray-400">
            共 <span className="text-amber-400 font-bold">{total}</span> 局对局记录
          </p>
        </div>

        {/* Games List */}
        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-400 mx-auto"></div>
            <p className="text-gray-400 mt-4">加载中...</p>
          </div>
        ) : games.length === 0 ? (
          <div className="text-center py-12 bg-gray-800 rounded-lg">
            <p className="text-gray-400">暂无对局记录</p>
          </div>
        ) : (
          <div className="space-y-3">
            {games.map((game) => (
              <div
                key={game.id}
                className="bg-gray-800 rounded-lg p-4 border border-gray-700 hover:border-amber-400/50 transition-colors cursor-pointer"
                onClick={() => router.push(`/replay/${game.game_id}`)}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm text-gray-500">
                      {game.game_id.slice(0, 12)}...
                    </span>
                    {game.is_server_bot_game === 1 && (
                      <span className="text-xs px-2 py-1 bg-purple-500/20 text-purple-400 rounded">
                        AI 对局
                      </span>
                    )}
                  </div>
                  <span className={`font-semibold ${getResultColor(game.result)}`}>
                    {getResultText(game.result)}
                  </span>
                </div>
                <div className="flex items-center gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-red-400">红:</span>
                    <span className="text-gray-300">{game.red_player}</span>
                  </div>
                  <span className="text-gray-600">vs</span>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-300">黑:</span>
                    <span className="text-gray-300">{game.black_player}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
                  <span>{formatDate(game.start_time)}</span>
                  {game.reason && <span>{game.reason}</span>}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 mt-6">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              上一页
            </button>
            <span className="text-gray-400">
              {page + 1} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              下一页
            </button>
          </div>
        )}
      </div>
    </div>
  );
}