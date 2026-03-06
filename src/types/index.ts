export type Side = 0 | 1;

export interface RoomInfo {
  roomId: string;
  redPlayer: string | null;
  blackPlayer: string | null;
  status: "waiting" | "playing" | "finished";
  currentTurn: Side;
  fen: string;
}

export interface MoveData {
  roomId: string;
  ucciMove: string;
}

export interface MoveResult {
  ucciMove: string;
  fen: string;
  currentTurn: Side;
  inCheck: boolean;
  isMate: boolean;
  isDraw: boolean;
  captured: boolean;
}

export interface GameOverData {
  winner: "red" | "black" | "draw";
  reason: string;
}

export interface ServerToClientEvents {
  "room-created": (data: { roomId: string; side: Side }) => void;
  "room-joined": (data: { roomId: string; side: Side; roomInfo: RoomInfo }) => void;
  "game-start": (data: RoomInfo) => void;
  "move-made": (data: MoveResult) => void;
  "game-over": (data: GameOverData) => void;
  "opponent-disconnected": () => void;
  "opponent-reconnected": () => void;
  error: (data: { message: string }) => void;
  "resign-result": (data: GameOverData) => void;
  "draw-offer": () => void;
  "draw-accepted": (data: GameOverData) => void;
  "draw-rejected": () => void;
}

export interface ClientToServerEvents {
  "create-room": (data: { playerName: string; side: Side }) => void;
  "join-room": (data: { roomId: string; playerName: string }) => void;
  move: (data: MoveData) => void;
  resign: (data: { roomId: string }) => void;
  "offer-draw": (data: { roomId: string }) => void;
  "accept-draw": (data: { roomId: string }) => void;
  "reject-draw": (data: { roomId: string }) => void;
}
