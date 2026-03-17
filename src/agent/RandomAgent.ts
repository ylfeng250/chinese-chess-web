import type {
  GameOverData,
  GameStateData,
  LegalMovesData,
  MoveResult,
  RoomInfo,
} from "../types";
import { AgentClient } from "./AgentClient";
import type { MoveDecision } from "./types";

export class RandomAgent extends AgentClient {
  private legalMovesCache: string[] = [];
  private waitingForLegalMoves: boolean = false;
  private pendingMove: boolean = false;

  onGameStart(roomInfo: RoomInfo): void {
    console.log(`[RandomAgent] Game started. FEN: ${roomInfo.fen}`);
    console.log(`[RandomAgent] Playing as: ${this.getState().side === 0 ? "red" : "black"}`);

    // If it's our turn, request legal moves
    if (this.isMyTurn()) {
      this.requestAndMakeMove();
    }
  }

  onMoveMade(moveResult: MoveResult): void {
    console.log(`[RandomAgent] Move made: ${moveResult.ucciMove}`);
    console.log(`[RandomAgent] Current FEN: ${moveResult.fen}`);

    if (moveResult.inCheck) {
      console.log(`[RandomAgent] Warning: King is in check!`);
    }
  }

  onMyTurn(moveResult: MoveResult): void {
    console.log(`[RandomAgent] It's my turn!`);
    this.requestAndMakeMove();
  }

  onGameOver(gameOverData: GameOverData): void {
    const state = this.getState();
    const mySide = state.side === 0 ? "red" : "black";

    if (gameOverData.winner === "draw") {
      console.log(`[RandomAgent] Game drawn: ${gameOverData.reason}`);
    } else if (gameOverData.winner === mySide) {
      console.log(`[RandomAgent] I won! ${gameOverData.reason}`);
    } else {
      console.log(`[RandomAgent] I lost. ${gameOverData.reason}`);
    }
  }

  onGameStateReceived(gameState: GameStateData): void {
    console.log(`[RandomAgent] Game state received: ${gameState.fen}`);
  }

  onLegalMovesReceived(legalMoves: LegalMovesData): void {
    this.legalMovesCache = legalMoves.moves;
    this.waitingForLegalMoves = false;

    if (this.pendingMove) {
      this.pendingMove = false;
      this.makeDecisionAndMove();
    }
  }

  onDrawOffer(): void {
    // Random agent accepts draw randomly
    const accept = Math.random() > 0.5;
    if (accept) {
      console.log(`[RandomAgent] Accepting draw offer`);
      this.acceptDraw();
    } else {
      console.log(`[RandomAgent] Rejecting draw offer`);
      this.rejectDraw();
    }
  }

  onDrawRejected(): void {
    console.log(`[RandomAgent] Draw offer was rejected`);
  }

  onOpponentDisconnected(): void {
    console.log(`[RandomAgent] Opponent disconnected. Waiting...`);
  }

  onError(message: string): void {
    console.error(`[RandomAgent] Error: ${message}`);
  }

  /**
   * Decide on a random move from the available legal moves
   */
  decideMove(legalMoves: string[]): MoveDecision {
    if (legalMoves.length === 0) {
      throw new Error("No legal moves available");
    }

    const randomIndex = Math.floor(Math.random() * legalMoves.length);
    const ucciMove = legalMoves[randomIndex];

    return {
      ucciMove,
      reason: `Randomly selected from ${legalMoves.length} legal moves`,
    };
  }

  /**
   * Request legal moves and then make a decision
   */
  private requestAndMakeMove(): void {
    this.waitingForLegalMoves = true;
    this.getLegalMoves();
    this.pendingMove = true;
  }

  /**
   * Make a decision based on cached legal moves
   */
  private makeDecisionAndMove(): void {
    if (this.legalMovesCache.length === 0) {
      console.error(`[RandomAgent] No legal moves available`);
      return;
    }

    const decision = this.decideMove(this.legalMovesCache);
    console.log(`[RandomAgent] Making move: ${decision.ucciMove} (${decision.reason})`);
    this.makeMove(decision.ucciMove);
  }
}
