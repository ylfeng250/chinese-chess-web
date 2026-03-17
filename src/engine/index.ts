import { ASC, DST, Position, SRC } from "./position";
import type { GameScores, GameStatus, Move, PieceType, Side, Square } from "./types";
import {
  createMove,
  createSquare,
  getSquareFile,
  getSquareRank,
  unsafeMove,
  unsafeSquare,
} from "./types";

export type { PieceType, Square, Move, Side, GameScores, GameStatus };

export class XiangQiEngine {
  private _position: Position;
  private _currentFen: string;

  constructor() {
    this._position = new Position();
    this._currentFen =
      "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";
    this._position.fromFen(this._currentFen);
  }

  loadFen(fen: string): boolean {
    try {
      this._position.fromFen(fen);
      this._currentFen = fen;
      return true;
    } catch (e) {
      console.error("Invalid FEN:", e);
      return false;
    }
  }

  ucciMoveToInternal(ucciMove: string): Move {
    if (ucciMove.length !== 4) {
      return 0 as Move;
    }
    const srcSquare = this.ucciToSquare(ucciMove.substring(0, 2));
    const dstSquare = this.ucciToSquare(ucciMove.substring(2, 4));
    return createMove(srcSquare, dstSquare);
  }

  moveToString(move: Move): string {
    const sqSrc = unsafeSquare(SRC(move as number));
    const sqDst = unsafeSquare(DST(move as number));
    return `${this.squareToUcci(sqSrc)}${this.squareToUcci(sqDst)}`;
  }

  private squareToUcci(sq: Square): string {
    const file = getSquareFile(sq) - 3;
    const rank = 9 - (getSquareRank(sq) - 3);
    if (file < 0 || file > 8 || rank < 0 || rank > 9) {
      return "invalid";
    }
    return `${String.fromCharCode(ASC("a") + file)}${rank}`;
  }

  private ucciToSquare(ucciCoord: string): Square {
    if (ucciCoord.length !== 2) {
      throw new Error(`Invalid UCCI coordinate format: ${ucciCoord}`);
    }
    const fileChar = ucciCoord.charCodeAt(0);
    const rankChar = ucciCoord.charCodeAt(1);
    const file = fileChar - ASC("a") + 3;
    const rank = 9 - (rankChar - ASC("0")) + 3;
    if (file < 3 || file > 11 || rank < 3 || rank > 12) {
      throw new Error(`UCCI coordinate out of board bounds: ${ucciCoord}`);
    }
    return createSquare(rank, file);
  }

  makeMove(ucciMove: string): boolean {
    const internalMove = this.ucciMoveToInternal(ucciMove);
    if ((internalMove as number) === 0) {
      return false;
    }
    if (!this._position.legalMove(internalMove as number)) {
      return false;
    }
    return this._position.makeMove(internalMove as number);
  }

  makeInternalMove(mv: Move): boolean {
    if (!this._position.legalMove(mv as number)) {
      return false;
    }
    return this._position.makeMove(mv as number);
  }

  undoInternalMove(): void {
    this._position.undoMakeMove();
  }

  undoMove(): void {
    this._position.undoMakeMove();
  }

  get squares(): number[] {
    return this._position.squares;
  }

  get sdPlayer(): Side {
    return this._position.sdPlayer as Side;
  }

  legalMove(mv: Move): boolean {
    return this._position.legalMove(mv as number);
  }

  isMate(): boolean {
    return this._position.isMate();
  }

  inCheck(): boolean {
    return this._position.inCheck();
  }

  repStatus(recur: number): number {
    return this._position.repStatus(recur);
  }

  repValue(vlRep: number): number {
    return this._position.repValue(vlRep);
  }

  captured(): boolean {
    return this._position.captured();
  }

  getPieceListLength(): number {
    return this._position.pcList.length;
  }

  lastMove(): Move {
    return unsafeMove(
      this._position.mvList[this._position.mvList.length - 1]
    );
  }

  getHistoryLength(): number {
    return this._position.mvList.length;
  }

  getPiece(sq: Square): PieceType {
    return this._position.squares[sq as number] as PieceType;
  }

  getMoveList(): Move[] {
    return this._position.mvList.map((m) => unsafeMove(m));
  }

  getLegalMovesForPiece(sq: Square): Move[] {
    const moves = this._position.generateMoves(null);
    return moves
      .filter(
        (mv) =>
          SRC(mv) === (sq as number) && this._position.legalMove(mv)
      )
      .map((m) => unsafeMove(m));
  }

  getAllLegalMoves(): string[] {
    const moves = this._position.generateMoves(null);
    const legalMoves: string[] = [];

    for (const mv of moves) {
      if (this._position.legalMove(mv)) {
        const sqSrc = unsafeSquare(SRC(mv));
        const sqDst = unsafeSquare(DST(mv));
        const ucciMove = `${this.squareToUcci(sqSrc)}${this.squareToUcci(sqDst)}`;
        legalMoves.push(ucciMove);
      }
    }

    return legalMoves;
  }

  getFen(): string {
    return this._position.toFen();
  }

  getStatus(): GameStatus {
    return {
      isMate: this._position.isMate(),
      inCheck: this._position.inCheck(),
    };
  }

  getScores(): GameScores {
    return {
      red: this._position.vlWhite,
      black: this._position.vlBlack,
    };
  }
}
