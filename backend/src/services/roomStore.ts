import { prisma } from '../config/prisma';

export type RoomRole = 'doctor' | 'patient';
export type RoomSignalType = 'offer' | 'answer' | 'candidate' | 'chat';
export type RoomParticipant = { name: string; joinedAt: number; lastSeen: number };
export type RoomSignal = { id: number; from: RoomRole; type: RoomSignalType; payload: unknown };
export type RoomState = {
  code: string;
  participants: Record<RoomRole, RoomParticipant | null>;
  signals: RoomSignal[];
  seq: number;
  status: 'waiting' | 'completed';
  completedAt: number | null;
  lastActivity: number;
};

export type RoomStoreMode = 'memory' | 'postgres';

const ROOM_KEY_PREFIX = 'video-room:';
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const memoryRooms = new Map<string, RoomState>();

export function getRoomStoreMode(): RoomStoreMode {
  return process.env.ROOM_STORE_MODE === 'postgres' ? 'postgres' : 'memory';
}

function emptyRoom(code: string, now = Date.now()): RoomState {
  return {
    code,
    participants: { doctor: null, patient: null },
    signals: [],
    seq: 0,
    status: 'waiting',
    completedAt: null,
    lastActivity: now,
  };
}

function cleanupMemoryRooms() {
  const now = Date.now();
  for (const [code, room] of memoryRooms) {
    if (now - room.lastActivity > ROOM_TTL_MS) memoryRooms.delete(code);
  }
}

/**
 * Loads a consultation room from either fast local memory (single instance)
 * or shared PostgreSQL `PlatformSetting` (multi-instance behind AWS ALB).
 */
export async function loadRoom(code: string): Promise<RoomState> {
  if (getRoomStoreMode() === 'postgres') {
    const row = await prisma.platformSetting.findUnique({ where: { key: `${ROOM_KEY_PREFIX}${code}` } });
    if (row) {
      try {
        const parsed = JSON.parse(row.value) as RoomState;
        if (parsed && parsed.code === code && parsed.participants && Array.isArray(parsed.signals)) {
          if (Date.now() - parsed.lastActivity <= ROOM_TTL_MS) return parsed;
        }
      } catch {
        /* reset corrupt room snapshot */
      }
    }
    return emptyRoom(code);
  }

  cleanupMemoryRooms();
  let room = memoryRooms.get(code);
  if (!room) {
    room = emptyRoom(code);
    memoryRooms.set(code, room);
  }
  return room;
}

/**
 * Persists a consultation room mutation. In `memory` mode this is a no-op
 * because the room object is mutated in place; in `postgres` mode it writes
 * the updated room state so every server behind a load balancer sees it.
 */
export async function saveRoom(room: RoomState): Promise<void> {
  if (getRoomStoreMode() === 'postgres') {
    const key = `${ROOM_KEY_PREFIX}${room.code}`;
    const value = JSON.stringify(room);
    await prisma.platformSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
    return;
  }
  memoryRooms.set(room.code, room);
}
