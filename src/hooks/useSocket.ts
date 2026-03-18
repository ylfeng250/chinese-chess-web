"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { io, type Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  RoomInfo,
  MoveResult,
  GameOverData,
  Side,
} from "@/types";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface UseSocketOptions {
  roomId: string;
  playerName: string;
  isCreate: boolean;
  createSide?: Side;
}

interface UseSocketReturn {
  connected: boolean;
  actualRoomId: string;
  roomInfo: RoomInfo | null;
  gameStarted: boolean;
  lastMove: MoveResult | null;
  gameOver: GameOverData | null;
  opponentDisconnected: boolean;
  drawOffered: boolean;
  mySide: Side;
  opponentThinking: string[];
  opponentThinkingComplete: boolean;
  sendMove: (ucciMove: string) => void;
  resign: () => void;
  offerDraw: () => void;
  acceptDraw: () => void;
  rejectDraw: () => void;
  error: string;
}

export function useSocket({
  roomId,
  playerName,
  isCreate,
  createSide = 0,
}: UseSocketOptions): UseSocketReturn {
  const socketRef = useRef<AppSocket | null>(null);
  const actualRoomIdRef = useRef(roomId);
  const [connected, setConnected] = useState(false);
  const [actualRoomId, setActualRoomId] = useState(roomId);
  const [roomInfo, setRoomInfo] = useState<RoomInfo | null>(null);
  const [gameStarted, setGameStarted] = useState(false);
  const [lastMove, setLastMove] = useState<MoveResult | null>(null);
  const [gameOver, setGameOver] = useState<GameOverData | null>(null);
  const [opponentDisconnected, setOpponentDisconnected] = useState(false);
  const [drawOffered, setDrawOffered] = useState(false);
  const [mySide, setMySide] = useState<Side>(createSide);
  const [error, setError] = useState("");
  const [opponentThinking, setOpponentThinking] = useState<string[]>([]);
  const [opponentThinkingComplete, setOpponentThinkingComplete] = useState(false);

  useEffect(() => {
    const socket: AppSocket = io({
      path: "/api/socket",
      transports: ["websocket"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      if (isCreate) {
        socket.emit("create-room", { playerName, side: createSide });
      } else {
        socket.emit("join-room", { roomId, playerName });
      }
    });

    socket.on("room-created", ({ roomId: rid, side }) => {
      setActualRoomId(rid);
      actualRoomIdRef.current = rid;
      setMySide(side);
      window.history.replaceState(null, "", `/game/${rid}`);
    });

    socket.on("room-joined", ({ side: assignedSide, roomInfo: info }) => {
      setMySide(assignedSide);
      setRoomInfo(info);
    });

    socket.on("game-start", (info) => {
      setRoomInfo(info);
      setGameStarted(true);
      setOpponentThinking([]);
      setOpponentThinkingComplete(false);
    });

    socket.on("move-made", (result) => {
      setLastMove(result);
      setError("");
      setOpponentThinking([]);
      setOpponentThinkingComplete(false);
      setRoomInfo((prev) =>
        prev
          ? { ...prev, fen: result.fen, currentTurn: result.currentTurn }
          : prev
      );
    });

    socket.on("game-over", (data) => {
      setGameOver(data);
    });

    socket.on("resign-result", (data) => {
      setGameOver(data);
    });

    socket.on("opponent-disconnected", () => {
      setOpponentDisconnected(true);
    });

    socket.on("opponent-reconnected", () => {
      setOpponentDisconnected(false);
    });

    socket.on("draw-offer", () => {
      setDrawOffered(true);
    });

    socket.on("draw-accepted", (data) => {
      setGameOver(data);
      setDrawOffered(false);
    });

    socket.on("draw-rejected", () => {
      setDrawOffered(false);
    });

    socket.on("opponent-thinking", ({ thinking, isComplete }) => {
      if (isComplete) {
        setOpponentThinkingComplete(true);
      } else {
        setOpponentThinking((prev) => [...prev, thinking]);
      }
    });

    socket.on("error", ({ message }) => {
      setError(message);
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    return () => {
      socket.disconnect();
    };
  }, [roomId, playerName, isCreate, createSide]);

  const sendMove = useCallback(
    (ucciMove: string) => {
      socketRef.current?.emit("move", {
        roomId: actualRoomIdRef.current,
        ucciMove,
      });
    },
    []
  );

  const resign = useCallback(() => {
    socketRef.current?.emit("resign", {
      roomId: actualRoomIdRef.current,
    });
  }, []);

  const offerDraw = useCallback(() => {
    socketRef.current?.emit("offer-draw", {
      roomId: actualRoomIdRef.current,
    });
  }, []);

  const acceptDraw = useCallback(() => {
    socketRef.current?.emit("accept-draw", {
      roomId: actualRoomIdRef.current,
    });
    setDrawOffered(false);
  }, []);

  const rejectDraw = useCallback(() => {
    socketRef.current?.emit("reject-draw", {
      roomId: actualRoomIdRef.current,
    });
    setDrawOffered(false);
  }, []);

  return {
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
  };
}
