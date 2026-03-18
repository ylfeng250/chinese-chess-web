"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import type { Side, RoomListEntry } from "@/types";

interface RoomInfo {
  roomId: string;
  redPlayer: string | null;
  blackPlayer: string | null;
  status: "waiting" | "active" | "finished";
  playerCount: number;
}

interface ServerBotStatus {
  enabled: boolean;
  name: string;
  roomId: string | null;
}

export default function HomePage() {
  const router = useRouter();
  const [playerName, setPlayerName] = useState("");
  const [roomId, setRoomId] = useState("");
  const [side, setSide] = useState<Side>(0);
  const [error, setError] = useState("");
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [serverBot, setServerBot] = useState<ServerBotStatus | null>(null);

  const fetchRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/rooms");
      if (res.ok) {
        const data = await res.json();
        console.log('[HomePage] Rooms data:', data);
        setRooms(data);
      } else {
        console.error('[HomePage] Failed to fetch rooms, status:', res.status);
      }
    } catch (err) {
      console.error('[HomePage] Failed to fetch rooms:', err);
    }
  }, []);

  const fetchServerBotStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/server-bot");
      if (res.ok) {
        const data = await res.json();
        setServerBot(data);
      }
    } catch (err) {
      console.error('[HomePage] Failed to fetch server bot status:', err);
    }
  }, []);

  useEffect(() => {
    fetchRooms();
    fetchServerBotStatus();
    const interval = setInterval(fetchRooms, 3000);
    return () => clearInterval(interval);
  }, [fetchRooms, fetchServerBotStatus]);

  function handleCreate() {
    if (!playerName.trim()) {
      setError("请输入你的昵称");
      return;
    }
    router.push(
      `/game/new?name=${encodeURIComponent(playerName.trim())}&side=${side}`
    );
  }

  function handleJoin() {
    if (!playerName.trim()) {
      setError("请输入你的昵称");
      return;
    }
    if (!roomId.trim()) {
      setError("请输入房间号");
      return;
    }
    router.push(
      `/game/${roomId.trim().toUpperCase()}?name=${encodeURIComponent(playerName.trim())}`
    );
  }

  function handleSpectate(roomId: string) {
    router.push(`/spectate/${roomId}`);
  }

  function handleChallengeServerBot() {
    if (!playerName.trim()) {
      setError("请输入你的昵称");
      return;
    }
    if (!serverBot?.enabled) {
      setError("Server Bot 当前不可用");
      return;
    }
    // 挑战 Server Bot：用户执红方先手
    if (serverBot.roomId) {
      // Server Bot 已有房间，直接跳转加入
      router.push(
        `/game/${serverBot.roomId}?name=${encodeURIComponent(playerName.trim())}`
      );
    } else {
      setError("Server Bot 正在准备中，请稍后重试");
    }
  }

  const statusText = {
    waiting: "等待中",
    active: "进行中",
    finished: "已结束",
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-10">
          <h1 className="text-4xl font-bold mb-2 text-amber-400">中国象棋</h1>
          <p className="text-gray-400">在线两人对战 / AI 对弈 / 观战</p>
        </div>

        {/* History Button */}
        <div className="mb-6">
          <button
            onClick={() => router.push("/history")}
            className="w-full py-3 bg-gray-700 hover:bg-gray-600 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            <span>📚 历史对局</span>
          </button>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Left: Join/Create */}
          <div className="bg-gray-800/80 rounded-2xl p-6 shadow-xl backdrop-blur space-y-6">
            {error && (
              <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-3 text-red-300 text-sm">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm text-gray-300 mb-2">你的昵称</label>
              <input
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="输入昵称"
                maxLength={12}
                className="w-full px-4 py-3 bg-gray-700/50 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-amber-400 transition-colors"
              />
            </div>

            {/* Server Bot 对战 */}
            {serverBot?.enabled && (
              <div className="border-t border-gray-700 pt-6">
                <h2 className="text-lg font-semibold mb-4 text-gray-200">
                  🤖 与 AI 对战
                </h2>
                <button
                  onClick={handleChallengeServerBot}
                  className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <span>挑战 {serverBot.name}</span>
                  {serverBot.roomId && (
                    <span className="text-xs bg-purple-800/50 px-2 py-1 rounded">
                      等待中
                    </span>
                  )}
                </button>
                <p className="text-xs text-gray-500 mt-2 text-center">
                  你将执红方先手
                </p>
              </div>
            )}

            <div className="border-t border-gray-700 pt-6">
              <h2 className="text-lg font-semibold mb-4 text-gray-200">创建房间</h2>
              <div className="mb-4">
                <label className="block text-sm text-gray-300 mb-2">选择执棋</label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setSide(0)}
                    className={`flex-1 py-2 rounded-lg border transition-colors ${
                      side === 0
                        ? "border-red-500 bg-red-500/20 text-red-300"
                        : "border-gray-600 text-gray-400 hover:border-gray-500"
                    }`}
                  >
                    执红先手
                  </button>
                  <button
                    onClick={() => setSide(1)}
                    className={`flex-1 py-2 rounded-lg border transition-colors ${
                      side === 1
                        ? "border-gray-300 bg-gray-500/20 text-gray-200"
                        : "border-gray-600 text-gray-400 hover:border-gray-500"
                    }`}
                  >
                    执黑后手
                  </button>
                </div>
              </div>
              <button
                onClick={handleCreate}
                className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-black font-semibold rounded-lg transition-colors"
              >
                创建房间
              </button>
            </div>

            <div className="border-t border-gray-700 pt-6">
              <h2 className="text-lg font-semibold mb-4 text-gray-200">加入房间</h2>
              <div className="mb-4">
                <input
                  type="text"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                  placeholder="输入 6 位房间号"
                  maxLength={6}
                  className="w-full px-4 py-3 bg-gray-700/50 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-amber-400 transition-colors tracking-widest text-center text-lg font-mono"
                />
              </div>
              <button
                onClick={handleJoin}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg transition-colors"
              >
                加入房间
              </button>
            </div>
          </div>

          {/* Right: Room List */}
          <div className="bg-gray-800/80 rounded-2xl p-6 shadow-xl backdrop-blur">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-200">活跃房间</h2>
              <button
                onClick={fetchRooms}
                disabled={loading}
                className="text-sm text-amber-400 hover:text-amber-300 disabled:text-gray-500"
              >
                {loading ? "刷新中..." : "刷新"}
              </button>
            </div>

            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {rooms.length === 0 ? (
                <div className="text-gray-500 text-sm py-8 text-center">
                  暂无活跃房间
                </div>
              ) : (
                rooms.map((room) => (
                  <div
                    key={room.roomId}
                    className="bg-gray-700/50 rounded-lg p-3 border border-gray-600"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-amber-400 text-sm">
                        {room.roomId}
                      </span>
                      <span
                        className={`text-xs px-2 py-1 rounded ${
                          room.status === "active"
                            ? "bg-green-500/20 text-green-400"
                            : room.status === "waiting"
                            ? "bg-yellow-500/20 text-yellow-400"
                            : "bg-gray-500/20 text-gray-400"
                        }`}
                      >
                        {statusText[room.status]}
                      </span>
                    </div>
                    <div className="text-sm text-gray-400 mb-2">
                      <div>红方：{room.redPlayer || "-"}</div>
                      <div>黑方：{room.blackPlayer || "-"}</div>
                      <div>
                        玩家：{room.playerCount}/2
                      </div>
                    </div>
                    <button
                      onClick={() => handleSpectate(room.roomId)}
                      className="w-full py-2 bg-blue-600/80 hover:bg-blue-700 text-white text-sm font-semibold rounded transition-colors"
                    >
                      观战
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}