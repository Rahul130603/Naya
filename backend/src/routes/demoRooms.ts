import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { env } from '../config/env';
import {
  sendDoctorApplicationReceived,
  sendDoctorCredentialsEmail,
  sendPatientWelcomeEmail,
} from '../services/mailer';

type Role = 'doctor' | 'patient';
type SignalType = 'offer' | 'answer' | 'candidate' | 'chat';

type Participant = { name: string; joinedAt: number; lastSeen: number };
type Signal = { id: number; from: Role; type: SignalType; payload: unknown };
type Room = {
  code: string;
  participants: Record<Role, Participant | null>;
  signals: Signal[];
  seq: number;
  status: 'waiting' | 'completed';
  completedAt: number | null;
  lastActivity: number;
};

const PRESENCE_TTL_MS = 12_000;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_SIGNALS = 300;
const ROOM_CODE = /^[A-Z0-9-]{3,32}$/;
const ROLES: Role[] = ['doctor', 'patient'];
const SIGNAL_TYPES: SignalType[] = ['offer', 'answer', 'candidate', 'chat'];

const rooms = new Map<string, Room>();

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 6000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { message: 'Video room is receiving too many requests.', code: 'ROOM_RATE_LIMITED' },
});

function prune(room: Room) {
  const now = Date.now();
  for (const role of ROLES) {
    const participant = room.participants[role];
    if (participant && now - participant.lastSeen > PRESENCE_TTL_MS) {
      room.participants[role] = null;
    }
  }
  if (room.signals.length > MAX_SIGNALS) {
    room.signals.splice(0, room.signals.length - MAX_SIGNALS);
  }
}

function cleanupRooms() {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.lastActivity > ROOM_TTL_MS) rooms.delete(code);
  }
}

function snapshot(room: Room) {
  prune(room);
  const bothPresent = Boolean(room.participants.doctor && room.participants.patient);
  return {
    code: room.code,
    doctor: room.participants.doctor,
    patient: room.participants.patient,
    status: bothPresent ? 'live' : room.status,
    completedAt: room.completedAt,
    updatedAt: room.lastActivity,
  };
}

function getRoom(code: string) {
  cleanupRooms();
  let room = rooms.get(code);
  if (!room) {
    room = {
      code,
      participants: { doctor: null, patient: null },
      signals: [],
      seq: 0,
      status: 'waiting',
      completedAt: null,
      lastActivity: Date.now(),
    };
    rooms.set(code, room);
  }
  return room;
}

function readRole(value: unknown): Role | null {
  return typeof value === 'string' && ROLES.includes(value as Role) ? (value as Role) : null;
}

export const demoRoomsRouter = Router();

demoRoomsRouter.post('/notify/welcome', limiter, async (req, res) => {
  const to = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const role = req.body?.role === 'doctor' ? 'doctor' : 'patient';
  const applicationId = typeof req.body?.applicationId === 'string' ? req.body.applicationId.trim() : undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !name) {
    res.status(400).json({ sent: false, message: 'Valid email and name are required.' });
    return;
  }
  const result = role === 'doctor'
    ? await sendDoctorApplicationReceived(to, name, applicationId)
    : await sendPatientWelcomeEmail(to, name);
  res.json({
    sent: result.delivered,
    from: env.SMTP_FROM,
    mode: result.mode,
    reason: result.reason,
    previewUrl: result.previewUrl,
  });
});

demoRoomsRouter.post('/notify/doctor-approved', limiter, async (req, res) => {
  const to = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const doctorId = typeof req.body?.doctorId === 'string' ? req.body.doctorId.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const regNo = typeof req.body?.regNo === 'string' ? req.body.regNo.trim() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !name || !doctorId || !password) {
    res.status(400).json({ sent: false, message: 'Invalid notification payload.' });
    return;
  }
  const result = await sendDoctorCredentialsEmail({ to, name, doctorId, password, regNo });
  res.json({
    sent: result.delivered,
    from: env.SMTP_FROM,
    mode: result.mode,
    reason: result.reason,
    previewUrl: result.previewUrl,
  });
});

demoRoomsRouter.post('/:code/livekit-token', limiter, async (req, res) => {
  const { code } = req.params;
  const role = readRole(req.body?.role);
  const name = String(req.body?.name ?? '').trim().slice(0, 80) || (role === 'doctor' ? 'Doctor' : 'Patient');
  if (!ROOM_CODE.test(code) || !role) {
    res.status(400).json({ available: false, message: 'Invalid room or role.' });
    return;
  }

  if (!env.livekitConfigured) {
    res.status(503).json({ available: false, message: 'LiveKit is not configured on the server.' });
    return;
  }

  const roomName = code;
  try {
    const roomService = new RoomServiceClient(
      env.LIVEKIT_URL as string,
      env.LIVEKIT_API_KEY as string,
      env.LIVEKIT_API_SECRET as string,
    );
    await roomService.createRoom({
      name: roomName,
      emptyTimeout: 10 * 60,
      maxParticipants: 4,
    }).catch(() => undefined);
  } catch {
    // Token issuance still works even if the room pre-create call fails.
  }

  const rawClientId = String(req.body?.clientId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const identity = `${role}_${code}_${rawClientId || Date.now().toString(36)}`;
  const token = new AccessToken(env.LIVEKIT_API_KEY as string, env.LIVEKIT_API_SECRET as string, {
    identity,
    name,
    ttl: '2h',
  });
  token.addGrant({
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  res.set('Cache-Control', 'no-store').json({
    available: true,
    provider: 'LIVEKIT',
    url: env.LIVEKIT_URL,
    token: await token.toJwt(),
    roomName,
    role,
  });
});

demoRoomsRouter.get('/:code', limiter, (req, res) => {
  const { code } = req.params;
  if (!ROOM_CODE.test(code)) {
    res.status(400).json({ message: 'Invalid room code.' });
    return;
  }
  res.json({ room: snapshot(getRoom(code)) });
});

demoRoomsRouter.post('/:code/heartbeat', limiter, (req, res) => {
  const { code } = req.params;
  const role = readRole(req.body?.role);
  const name = String(req.body?.name ?? '').trim().slice(0, 80);
  if (!ROOM_CODE.test(code) || !role) {
    res.status(400).json({ message: 'Invalid room or role.' });
    return;
  }

  const room = getRoom(code);
  const now = Date.now();
  const existing = room.participants[role];
  const stillFresh = existing && now - existing.lastSeen <= PRESENCE_TTL_MS;

  const otherRole: Role = role === 'doctor' ? 'patient' : 'doctor';
  const otherParticipant = room.participants[otherRole];
  const otherFresh = Boolean(otherParticipant && now - otherParticipant.lastSeen <= PRESENCE_TTL_MS);

  if (!stillFresh) {
    // If the peer is already waiting, drop only this joining role's stale signals
    // so the peer's pending offer/candidates are preserved. When the room is empty,
    // reset everything for a fresh call session.
    room.signals = otherFresh ? room.signals.filter((signal) => signal.from !== role) : [];
    if (room.status === 'completed' && !otherFresh) {
      room.status = 'waiting';
      room.completedAt = null;
    }
  }

  room.participants[role] = {
    name: name || existing?.name || role,
    joinedAt: stillFresh ? existing.joinedAt : now,
    lastSeen: now,
  };
  room.lastActivity = now;
  res.json({ room: snapshot(room) });
});

demoRoomsRouter.post('/:code/leave', limiter, (req, res) => {
  const { code } = req.params;
  const role = readRole(req.body?.role);
  if (!ROOM_CODE.test(code) || !role) {
    res.status(400).json({ message: 'Invalid room or role.' });
    return;
  }
  const room = getRoom(code);
  room.participants[role] = null;
  room.signals = room.signals.filter((signal) => signal.from !== role);
  room.lastActivity = Date.now();
  res.json({ room: snapshot(room) });
});

demoRoomsRouter.post('/:code/complete', limiter, (req, res) => {
  const { code } = req.params;
  if (!ROOM_CODE.test(code)) {
    res.status(400).json({ message: 'Invalid room code.' });
    return;
  }
  const room = getRoom(code);
  room.status = 'completed';
  room.completedAt = Date.now();
  room.lastActivity = Date.now();
  res.json({ room: snapshot(room) });
});

demoRoomsRouter.post('/:code/signal', limiter, (req, res) => {
  const { code } = req.params;
  const from = readRole(req.body?.from);
  const type = SIGNAL_TYPES.includes(req.body?.type) ? (req.body.type as SignalType) : null;
  if (!ROOM_CODE.test(code) || !from || !type || req.body?.payload === undefined) {
    res.status(400).json({ message: 'Invalid signal payload.' });
    return;
  }

  const room = getRoom(code);
  const signal: Signal = { id: room.seq + 1, from, type, payload: req.body.payload };
  room.seq = signal.id;
  room.signals.push(signal);
  room.lastActivity = Date.now();
  prune(room);
  res.json({ id: signal.id });
});

demoRoomsRouter.get('/:code/signals', limiter, (req, res) => {
  const { code } = req.params;
  const role = readRole(req.query.role);
  const after = Number(req.query.after ?? 0);
  if (!ROOM_CODE.test(code) || !role || !Number.isFinite(after)) {
    res.status(400).json({ message: 'Invalid signal query.' });
    return;
  }

  const room = getRoom(code);
  const signals = room.signals.filter((signal) => signal.from !== role && signal.id > after);
  res.set('Cache-Control', 'no-store').json({ signals, lastId: room.seq });
});
