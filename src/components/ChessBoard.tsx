"use client";

import { useState, useEffect, useMemo } from "react";
import { BOARD_WIDTH, BOARD_HEIGHT, SQUARE_SIZE, PIECE_IMAGE_MAP } from "@/constants";
import { XiangQiEngine } from "@/engine/index";
import { CoordinateSystem } from "@/game/CoordinateSystem";
import { unsafeSquare } from "@/engine/types";
import { IN_BOARD } from "@/engine/position";

interface PieceData {
  sq: number;
  pieceType: number;
  x: number;
  y: number;
}

interface ChessBoardProps {
  fen: string;
  lastMove: { from: number; to: number } | null;
  selectable?: boolean;
  onMove?: (from: number, to: number) => void;
}

export default function ChessBoard({
  fen,
  lastMove,
  selectable = false,
  onMove,
}: ChessBoardProps) {
  const [highlighted, setHighlighted] = useState<{ from: number; to: number } | null>(null);

  const engine = useMemo(() => {
    const eng = new XiangQiEngine();
    eng.loadFen(fen);
    return eng;
  }, [fen]);

  const pieces = useMemo(() => {
    const newPieces: PieceData[] = [];
    for (let i = 0; i < 256; i++) {
      if (IN_BOARD(i)) {
        const pieceType = engine.getPiece(unsafeSquare(i));
        const pos = CoordinateSystem.getScreenPosition(i, false, false);
        newPieces.push({ sq: i, pieceType, x: pos.x, y: pos.y });
      }
    }
    return newPieces;
  }, [engine]);

  useEffect(() => {
    if (lastMove) {
      setHighlighted(lastMove);
      setTimeout(() => setHighlighted(null), 1000);
    }
  }, [lastMove]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!selectable || !onMove) return;

    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    const xPercent = (e.clientX - rect.left) / rect.width;
    const yPercent = (e.clientY - rect.top) / rect.height;
    const x = xPercent * BOARD_WIDTH;
    const y = yPercent * BOARD_HEIGHT;

    const sq = CoordinateSystem.getSquareAt(x, y, false);
    if (sq === null) return;

    console.log("Clicked square:", sq);
  };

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
        {highlighted && (
          <>
            {[highlighted.from, highlighted.to].map((sq) => {
              const pos = CoordinateSystem.getScreenPosition(sq, false, false);
              return (
                <div
                  key={sq}
                  style={{
                    position: "absolute",
                    left: `${(pos.x / BOARD_WIDTH) * 100}%`,
                    top: `${(pos.y / BOARD_HEIGHT) * 100}%`,
                    width: `${(SQUARE_SIZE / BOARD_WIDTH) * 100}%`,
                    height: `${(SQUARE_SIZE / BOARD_HEIGHT) * 100}%`,
                    backgroundColor: "rgba(255, 255, 0, 0.3)",
                    pointerEvents: "none",
                    zIndex: 1,
                  }}
                />
              );
            })}
          </>
        )}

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
                pointerEvents: "none",
                zIndex: 10,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
