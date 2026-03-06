"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  BOARD_WIDTH,
  BOARD_HEIGHT,
  SQUARE_SIZE,
  PIECE_IMAGE_MAP,
} from "@/constants";
import { XiangQiEngine } from "@/engine/index";
import { DST, IN_BOARD, SRC, SIDE_TAG } from "@/engine/position";
import type { Move, Square, Side } from "@/engine/types";
import { createMove, unsafeSquare } from "@/engine/types";
import { CoordinateSystem } from "@/game/CoordinateSystem";
import { SoundManager } from "@/core/SoundManager";
import type { MoveResult, GameOverData } from "@/types";

interface PieceData {
  sq: number;
  pieceType: number;
  x: number;
  y: number;
  animating: boolean;
}

interface GameBoardProps {
  mySide: Side;
  currentTurn: Side;
  lastMoveResult: MoveResult | null;
  gameOver: GameOverData | null;
  error: string;
  onMove: (ucciMove: string) => void;
}

const INITIAL_FEN =
  "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";

export function GameBoard({
  mySide,
  currentTurn,
  lastMoveResult,
  gameOver,
  error,
  onMove,
}: GameBoardProps) {
  const engineRef = useRef<XiangQiEngine>(new XiangQiEngine());
  const soundRef = useRef<SoundManager>(new SoundManager(true));
  const [pieces, setPieces] = useState<PieceData[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);
  const [validMoves, setValidMoves] = useState<number[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const processedMoveRef = useRef<string | null>(null);

  const isFlipped = mySide === 1;
  const isMyTurn = currentTurn === mySide;

  const engine = engineRef.current;
  const soundManager = soundRef.current;

  const buildPieces = useCallback(() => {
    const newPieces: PieceData[] = [];
    for (let i = 0; i < 256; i++) {
      if (IN_BOARD(i)) {
        const pieceType = engine.getPiece(unsafeSquare(i));
        const pos = CoordinateSystem.getScreenPosition(i, isFlipped, false);
        newPieces.push({ sq: i, pieceType, x: pos.x, y: pos.y, animating: false });
      }
    }
    return newPieces;
  }, [engine, isFlipped]);

  useEffect(() => {
    setPieces(buildPieces());
  }, [buildPieces]);

  // 处理服务端错误，重置 isBusy 状态
  useEffect(() => {
    if (error && isBusy) {
      setIsBusy(false);
      setSelectedSquare(null);
      setValidMoves([]);
      soundManager.playIllegal();
    }
  }, [error, isBusy, soundManager]);

  useEffect(() => {
    if (!lastMoveResult) return;
    if (processedMoveRef.current === lastMoveResult.ucciMove + lastMoveResult.fen) return;
    processedMoveRef.current = lastMoveResult.ucciMove + lastMoveResult.fen;

    const internalMove = engine.ucciMoveToInternal(lastMoveResult.ucciMove);
    const src = SRC(internalMove as number);
    const dst = DST(internalMove as number);

    const dstPos = CoordinateSystem.getScreenPosition(dst, isFlipped, false);
    setPieces((prev) =>
      prev.map((p) =>
        p.sq === src ? { ...p, x: dstPos.x, y: dstPos.y, animating: true } : p
      )
    );

    setTimeout(() => {
      engine.loadFen(lastMoveResult.fen);
      setPieces(buildPieces());
      setSelectedSquare(null);
      setValidMoves([]);
      setIsBusy(false);

      if (lastMoveResult.isMate) {
        const iWin = lastMoveResult.currentTurn !== mySide;
        iWin ? soundManager.playWin() : soundManager.playLoss();
      } else if (lastMoveResult.isDraw) {
        soundManager.playDraw();
      } else if (lastMoveResult.inCheck) {
        soundManager.playCheck();
      } else if (lastMoveResult.captured) {
        soundManager.playCapture();
      } else {
        soundManager.playMove();
      }
    }, 200);
  }, [lastMoveResult, engine, isFlipped, buildPieces, mySide, soundManager]);

  const clearSelection = useCallback(() => {
    setSelectedSquare(null);
    setValidMoves([]);
  }, []);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isBusy || gameOver || !isMyTurn) return;

      const target = e.currentTarget;
      const rect = target.getBoundingClientRect();
      const xPercent = (e.clientX - rect.left) / rect.width;
      const yPercent = (e.clientY - rect.top) / rect.height;
      const x = xPercent * BOARD_WIDTH;
      const y = yPercent * BOARD_HEIGHT;

      const sq = CoordinateSystem.getSquareAt(x, y, isFlipped);
      if (sq === null) return;

      const square = unsafeSquare(sq);
      const pc = engine.getPiece(square);
      const selfSide = SIDE_TAG(mySide);

      if ((pc & selfSide) !== 0) {
        setSelectedSquare(sq);
        soundManager.playClick();
        const moves = engine.getLegalMovesForPiece(square);
        setValidMoves(moves.map((mv) => DST(mv as number)));
        return;
      }

      if (selectedSquare !== null) {
        const src = unsafeSquare(selectedSquare);
        const dst = square;
        const mv = createMove(src, dst);

        if (!engine.legalMove(mv)) {
          clearSelection();
          return;
        }

        setIsBusy(true);
        clearSelection();
        const ucciMove = engine.moveToString(mv);
        onMove(ucciMove);
      }
    },
    [isBusy, gameOver, isMyTurn, isFlipped, engine, mySide, selectedSquare, clearSelection, onMove, soundManager]
  );

  const selectedPosition = useMemo(() => {
    if (selectedSquare === null) return null;
    return CoordinateSystem.getScreenPosition(selectedSquare, isFlipped, false);
  }, [selectedSquare, isFlipped]);

  return (
    <div className="relative flex justify-center items-center">
      <div
        className="game-board w-[521px] aspect-[521/577] relative cursor-pointer shadow-2xl rounded-sm"
        style={{
          backgroundImage: "url(/images/board.jpg)",
          backgroundSize: "100% 100%",
        }}
        onClick={handleClick}
      >
        {/* 不是我的回合时显示遮罩 */}
        {!isMyTurn && !gameOver && (
          <div className="absolute inset-0 z-[300] rounded-sm" />
        )}

        {/* 选中标记 */}
        {selectedPosition && (
          <img
            src="/images/oos.gif"
            alt="selected"
            style={{
              position: "absolute",
              left: `${(selectedPosition.x / BOARD_WIDTH) * 100}%`,
              top: `${(selectedPosition.y / BOARD_HEIGHT) * 100}%`,
              width: `${(SQUARE_SIZE / BOARD_WIDTH) * 100}%`,
              height: `${(SQUARE_SIZE / BOARD_HEIGHT) * 100}%`,
              pointerEvents: "none",
              zIndex: 5,
            }}
          />
        )}

        {/* 可走位置标记 */}
        {validMoves.map((dst) => {
          const pos = CoordinateSystem.getScreenPosition(dst, isFlipped, true);
          return (
            <div
              key={dst}
              style={{
                position: "absolute",
                left: `${(pos.x / BOARD_WIDTH) * 100}%`,
                top: `${(pos.y / BOARD_HEIGHT) * 100}%`,
                width: "3%",
                aspectRatio: "1/1",
                borderRadius: "50%",
                backgroundColor: "rgba(0, 0, 255, 0.5)",
                pointerEvents: "none",
                zIndex: 15,
                transform: "translate(-50%, -50%)",
              }}
            />
          );
        })}

        {/* 棋子 */}
        {pieces.map((piece) => {
          const texture = PIECE_IMAGE_MAP[piece.pieceType];
          if (!texture || piece.pieceType === 0) return null;
          return (
            <img
              key={piece.sq}
              data-sq={piece.sq}
              src={texture}
              alt="piece"
              style={{
                position: "absolute",
                left: `${(piece.x / BOARD_WIDTH) * 100}%`,
                top: `${(piece.y / BOARD_HEIGHT) * 100}%`,
                width: `${(SQUARE_SIZE / BOARD_WIDTH) * 100}%`,
                height: `${(SQUARE_SIZE / BOARD_HEIGHT) * 100}%`,
                transition: piece.animating
                  ? "left 0.2s linear, top 0.2s linear"
                  : "none",
                pointerEvents: "none",
                zIndex: piece.animating ? 100 : 10,
              }}
            />
          );
        })}

        {/* 游戏结束遮罩 */}
        {gameOver && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-[500] rounded-sm">
            <div className="bg-gray-900/90 rounded-xl px-8 py-6 text-center">
              <p className="text-2xl font-bold mb-2 text-amber-400">
                {gameOver.winner === "draw"
                  ? "和棋"
                  : gameOver.winner === (mySide === 0 ? "red" : "black")
                    ? "你赢了！"
                    : "你输了"}
              </p>
              <p className="text-gray-400">{gameOver.reason}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
