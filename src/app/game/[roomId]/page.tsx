"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import GameClient from "./GameClient";

function GameContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const roomId = params.roomId as string;
  const playerName = searchParams.get("name") || "玩家";
  const sideParam = searchParams.get("side");
  const isCreate = roomId === "new";
  const createSide = sideParam ? (parseInt(sideParam) as 0 | 1) : 0;

  return (
    <GameClient
      roomId={roomId}
      playerName={playerName}
      isCreate={isCreate}
      createSide={createSide}
    />
  );
}

export default function GamePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-gray-400">
          加载中...
        </div>
      }
    >
      <GameContent />
    </Suspense>
  );
}
