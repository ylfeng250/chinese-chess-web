import { io, Socket } from "socket.io-client";
import type {
  ClientToServerEvents,
  GameOverData,
  GameStateData,
  LegalMovesData,
  MoveResult,
  RoomInfo,
  ServerToClientEvents,
  Side,
} from "../types";
import type { AgentConfig, AgentState, MoveDecision } from "./types";

export abstract class AgentClient {
  protected socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  protected config: AgentConfig;
  protected state: AgentState = {
    roomId: null,
    side: null,
    isConnected: false,
    isGameActive: false,
    currentFen: null,
    currentTurn: null,
  };

  constructor(config: AgentConfig) {
    this.config = {
      autoReconnect: true,
      reconnectDelay: 3000,
      ...config,
    };
  }

  /**
   * Connect to the WebSocket server
   */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = io(this.config.serverUrl, {
        path: "/api/socket",
        autoConnect: true,
        transports: ["websocket"],
      });

      this.socket.on("connect", () => {
        console.log(`[Agent] Connected: ${this.socket?.id}`);
        this.state.isConnected = true;
        this.setupEventHandlers();
        resolve();
      });

      this.socket.on("connect_error", (error) => {
        console.error(`[Agent] Connection error:`, error);
        reject(error);
      });

      this.socket.on("disconnect", () => {
        console.log(`[Agent] Disconnected`);
        this.state.isConnected = false;
        this.state.isGameActive = false;
      });

      this.socket.on("error", (error) => {
        console.error(`[Agent] Socket error:`, error);
        reject(error);
      });
    });
  }

  /**
   * Disconnect from the server
   */
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.state.isConnected = false;
    this.state.isGameActive = false;
  }

  /**
   * Create a new game room
   */
  createRoom(side: Side): void {
    if (!this.socket?.connected) {
      throw new Error("Not connected to server");
    }
    this.socket.emit("create-room", {
      playerName: this.config.playerName,
      side,
    });
  }

  /**
   * Join an existing room
   */
  joinRoom(roomId: string): void {
    if (!this.socket?.connected) {
      throw new Error("Not connected to server");
    }
    this.socket.emit("join-room", {
      roomId,
      playerName: this.config.playerName,
    });
  }

  /**
   * Request current game state
   */
  getGameState(): void {
    if (!this.socket?.connected || !this.state.roomId) {
      throw new Error("Not connected or not in a room");
    }
    this.socket.emit("get-game-state", { roomId: this.state.roomId });
  }

  /**
   * Request all legal moves for current position
   */
  getLegalMoves(): void {
    if (!this.socket?.connected || !this.state.roomId) {
      throw new Error("Not connected or not in a room");
    }
    this.socket.emit("get-legal-moves", { roomId: this.state.roomId });
  }

  /**
   * Make a move
   */
  makeMove(ucciMove: string): void {
    if (!this.socket?.connected || !this.state.roomId) {
      throw new Error("Not connected or not in a room");
    }
    this.socket.emit("move", {
      roomId: this.state.roomId,
      ucciMove,
    });
  }

  /**
   * Resign the game
   */
  resign(): void {
    if (!this.socket?.connected || !this.state.roomId) {
      throw new Error("Not connected or not in a room");
    }
    this.socket.emit("resign", { roomId: this.state.roomId });
  }

  /**
   * Offer a draw
   */
  offerDraw(): void {
    if (!this.socket?.connected || !this.state.roomId) {
      throw new Error("Not connected or not in a room");
    }
    this.socket.emit("offer-draw", { roomId: this.state.roomId });
  }

  /**
   * Accept a draw offer
   */
  acceptDraw(): void {
    if (!this.socket?.connected || !this.state.roomId) {
      throw new Error("Not connected or not in a room");
    }
    this.socket.emit("accept-draw", { roomId: this.state.roomId });
  }

  /**
   * Reject a draw offer
   */
  rejectDraw(): void {
    if (!this.socket?.connected || !this.state.roomId) {
      throw new Error("Not connected or not in a room");
    }
    this.socket.emit("reject-draw", { roomId: this.state.roomId });
  }

  /**
   * Get current agent state
   */
  getState(): AgentState {
    return { ...this.state };
  }

  /**
   * Check if it's this agent's turn
   */
  isMyTurn(): boolean {
    return this.state.isGameActive && this.state.currentTurn === this.state.side;
  }

  /**
   * Setup event handlers for socket events
   */
  private setupEventHandlers(): void {
    if (!this.socket) return;

    this.socket.on("room-created", (data) => {
      console.log(`[Agent] Room created: ${data.roomId}, side: ${data.side === 0 ? "red" : "black"}`);
      this.state.roomId = data.roomId;
      this.state.side = data.side;
    });

    this.socket.on("room-joined", (data) => {
      console.log(`[Agent] Room joined: ${data.roomId}, side: ${data.side === 0 ? "red" : "black"}`);
      this.state.roomId = data.roomId;
      this.state.side = data.side;
    });

    this.socket.on("game-start", (data) => {
      console.log(`[Agent] Game started`);
      this.state.isGameActive = true;
      this.state.currentFen = data.fen;
      this.state.currentTurn = data.currentTurn;
      this.onGameStart(data);
    });

    this.socket.on("move-made", (data) => {
      this.state.currentFen = data.fen;
      this.state.currentTurn = data.currentTurn;
      this.onMoveMade(data);

      // If it's our turn, decide on a move
      if (this.isMyTurn()) {
        this.onMyTurn(data);
      }
    });

    this.socket.on("game-over", (data) => {
      console.log(`[Agent] Game over: ${data.winner} - ${data.reason}`);
      this.state.isGameActive = false;
      this.onGameOver(data);
    });

    this.socket.on("game-state", (data) => {
      this.onGameStateReceived(data);
    });

    this.socket.on("legal-moves", (data) => {
      this.onLegalMovesReceived(data);
    });

    this.socket.on("draw-offer", () => {
      console.log(`[Agent] Draw offer received`);
      this.onDrawOffer();
    });

    this.socket.on("draw-accepted", (data) => {
      this.state.isGameActive = false;
      this.onGameOver(data);
    });

    this.socket.on("draw-rejected", () => {
      console.log(`[Agent] Draw rejected`);
      this.onDrawRejected();
    });

    this.socket.on("opponent-disconnected", () => {
      console.log(`[Agent] Opponent disconnected`);
      this.onOpponentDisconnected();
    });

    this.socket.on("error", (data) => {
      console.error(`[Agent] Error:`, data.message);
      this.onError(data.message);
    });
  }

  // Abstract methods to be implemented by subclasses

  /**
   * Called when game starts
   */
  abstract onGameStart(roomInfo: RoomInfo): void;

  /**
   * Called when a move is made
   */
  abstract onMoveMade(moveResult: MoveResult): void;

  /**
   * Called when it's this agent's turn to move
   * Subclasses should implement their decision logic here
   */
  abstract onMyTurn(moveResult: MoveResult): void;

  /**
   * Called when game ends
   */
  abstract onGameOver(gameOverData: GameOverData): void;

  /**
   * Called when game state is received
   */
  abstract onGameStateReceived(gameState: GameStateData): void;

  /**
   * Called when legal moves are received
   */
  abstract onLegalMovesReceived(legalMoves: LegalMovesData): void;

  /**
   * Called when a draw is offered
   */
  abstract onDrawOffer(): void;

  /**
   * Called when draw is rejected
   */
  abstract onDrawRejected(): void;

  /**
   * Called when opponent disconnects
   */
  abstract onOpponentDisconnected(): void;

  /**
   * Called when an error occurs
   */
  abstract onError(message: string): void;

  /**
   * Decide on a move - main decision method
   * Subclasses must implement this
   */
  abstract decideMove(legalMoves: string[]): MoveDecision | Promise<MoveDecision>;
}
