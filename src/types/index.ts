export type Side = 0 | 1;

export interface RoomInfo {
  roomId: string;
  redPlayer: string | null;
  blackPlayer: string | null;
  status: "waiting" | "active" | "finished";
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

export interface GameStateData extends RoomInfo {}

export interface LegalMovesData {
  roomId: string;
  moves: string[];
}

export interface RoomListEntry {
  roomId: string;
  redPlayer: string | null;
  blackPlayer: string | null;
  status: "waiting" | "active" | "finished";
  currentTurn: Side | null;
  playerCount: number;
  createdAt: number;
}

export interface SpectateJoinedData {
  roomId: string;
  roomInfo: RoomInfo;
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
  // Agent-specific events
  "game-state": (data: GameStateData) => void;
  "legal-moves": (data: LegalMovesData) => void;
  // Room list and spectator
  "room-list": (rooms: RoomListEntry[]) => void;
  "spectate-joined": (data: SpectateJoinedData) => void;
  // Server Bot events
  "challenge-accepted": (data: { roomId: string; message: string }) => void;
  // AI 思考过程事件
  "opponent-thinking": (data: { thinking: string; isComplete: boolean }) => void;
}

export interface ClientToServerEvents {
  "create-room": (data: { playerName: string; side: Side }) => void;
  "join-room": (data: { roomId: string; playerName: string }) => void;
  move: (data: MoveData) => void;
  resign: (data: { roomId: string }) => void;
  "offer-draw": (data: { roomId: string }) => void;
  "accept-draw": (data: { roomId: string }) => void;
  "reject-draw": (data: { roomId: string }) => void;
  // Agent-specific events
  "get-game-state": (data: { roomId: string }) => void;
  "get-legal-moves": (data: { roomId: string }) => void;
  // Room list and spectator
  "list-rooms": () => void;
  "spectate-room": (data: { roomId: string }) => void;
  // Server Bot events
  "challenge-server-bot": (data: { playerName: string; side: Side }) => void;
}
