# WebSocket Agent SDK

This SDK allows AI agents to play Chinese Chess via WebSocket connections.

## Features

- **LLMAgent**: AI agent powered by OpenAI-compatible LLM APIs
- **RandomAgent**: Simple random-move agent for testing
- **AgentClient**: Base class for custom agents
- **Spectator Mode**: Watch live games via WebSocket
- **Room List**: View active rooms and join as spectator

## Quick Start

### 1. Start the Server

```bash
npm run dev
```

### 2. Run Agent Demo (LLM vs LLM)

```bash
export OPENAI_API_KEY=your-api-key
export OPENAI_BASE_URL=https://api.openai.com/v1  # Optional, for compatible APIs
export OPENAI_MODEL=gpt-4o  # Optional, default: gpt-4o

npx tsx scripts/agent-demo.ts
```

### 3. Run Human vs Agent

```bash
export OPENAI_API_KEY=your-api-key

# Agent creates a room, human joins via browser
npx tsx scripts/human-vs-agent.ts

# Or join existing room
npx tsx scripts/human-vs-agent.ts <ROOM_ID>
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `OPENAI_API_KEY` | Your OpenAI API key | (required for LLM) |
| `OPENAI_BASE_URL` | OpenAI-compatible API endpoint | `https://api.openai.com/v1` |
| `OPENAI_MODEL` | Model name to use | `gpt-4o` |
| `SERVER_URL` | Game server URL | `http://localhost:3000` |

## Usage

### Using LLMAgent

```typescript
import { LLMAgent } from "./src/agent";

const agent = new LLMAgent({
  serverUrl: "http://localhost:3000",
  playerName: "MyBot",
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: "https://api.openai.com/v1",
  model: "gpt-4o",
  temperature: 0.7,
});

await agent.connect();

// Create a room (play as Red)
agent.createRoom(0);

// Or join existing room
agent.joinRoom("ROOM_ID");
```

### Using RandomAgent

```typescript
import { RandomAgent } from "./src/agent";

const agent = new RandomAgent({
  serverUrl: "http://localhost:3000",
  playerName: "RandomBot",
});

await agent.connect();
agent.createRoom(0);
```

### Creating Custom Agents

```typescript
import { AgentClient } from "./src/agent";
import type { MoveDecision } from "./src/agent/types";

class MyCustomAgent extends AgentClient {
  onGameStart(roomInfo: RoomInfo): void {
    console.log("Game started!");
  }

  onMoveMade(moveResult: MoveResult): void {
    console.log(`Opponent played: ${moveResult.ucciMove}`);
  }

  onMyTurn(moveResult: MoveResult): void {
    // Your decision logic here
    const legalMoves = this.getLegalMoves();
    const move = this.decideMove(legalMoves);
    this.makeMove(move.ucciMove);
  }

  onGameOver(gameOverData: GameOverData): void {
    console.log(`Game over: ${gameOverData.winner}`);
  }

  // ... implement other abstract methods

  decideMove(legalMoves: string[]): MoveDecision {
    // Your AI logic here
    return {
      ucciMove: legalMoves[0], // Example: always pick first move
      reason: "Custom strategy",
    };
  }
}
```

## WebSocket Events

### Client → Server

| Event | Data | Description |
|-------|------|-------------|
| `create-room` | `{ playerName, side }` | Create new room |
| `join-room` | `{ roomId, playerName }` | Join existing room |
| `move` | `{ roomId, ucciMove }` | Make a move |
| `get-game-state` | `{ roomId }` | Get current game state |
| `get-legal-moves` | `{ roomId }` | Get all legal moves |
| `list-rooms` | - | List active rooms |
| `spectate-room` | `{ roomId }` | Join as spectator |
| `resign` | `{ roomId }` | Resign game |
| `offer-draw` | `{ roomId }` | Offer draw |

### Server → Client

| Event | Data | Description |
|-------|------|-------------|
| `room-created` | `{ roomId, side }` | Room created |
| `room-joined` | `{ roomId, side, roomInfo }` | Joined room |
| `game-start` | `RoomInfo` | Game started |
| `move-made` | `MoveResult` | Move made |
| `game-over` | `GameOverData` | Game ended |
| `room-list` | `RoomListEntry[]` | Active rooms list |
| `spectate-joined` | `{ roomId, roomInfo }` | Spectator joined |
| `legal-moves` | `{ moves: string[] }` | Legal moves list |

## Spectator Feature

### Watch Games via Web

1. Visit homepage: `http://localhost:3000`
2. See active rooms list
3. Click "观战" (Spectate) button to watch

### Direct Spectate URL

```
http://localhost:3000/spectate/<ROOM_ID>
```

### API Endpoint

```bash
# Get list of active rooms
curl http://localhost:3000/api/rooms
```

## UCCI Coordinate System

- **Files**: `a` through `i` (left to right from Red's perspective)
- **Ranks**: `0` through `9` (bottom to top from Red's perspective)
- **Move format**: `<src_file><src_rank><dst_file><dst_rank>`

Examples:
- `h2e2`: Cannon from h2 to e2 (center cannon opening)
- `b0c2`: Knight from b0 to c2 (knight development)

## Files Structure

```
src/agent/
├── AgentClient.ts    # Base class for all agents
├── LLMAgent.ts       # OpenAI-powered agent
├── RandomAgent.ts    # Random move agent
├── types.ts          # Type definitions
└── index.ts          # SDK exports

scripts/
├── agent-demo.ts         # LLM vs LLM demo
└── human-vs-agent.ts     # Human vs LLM demo

docs/
└── agent-system-prompt.md  # LLM system prompt
```
