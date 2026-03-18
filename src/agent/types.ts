import type { Socket } from "socket.io-client";
import type {
  GameOverData,
  GameStateData,
  LegalMovesData,
  MoveResult,
  RoomInfo,
  Side,
} from "../types";

export interface AgentConfig {
  serverUrl: string;
  playerName: string;
  autoReconnect?: boolean;
  reconnectDelay?: number;
}

export interface LLMAgentConfig extends AgentConfig {
  apiKey: string;
  baseURL?: string;
  model?: string;
  temperature?: number;
  enableThinking?: boolean;
  streamOutput?: boolean;
}

export interface AgentState {
  roomId: string | null;
  side: Side | null;
  isConnected: boolean;
  isGameActive: boolean;
  currentFen: string | null;
  currentTurn: Side | null;
}

export interface MoveDecision {
  ucciMove: string;
  reason?: string;
}
