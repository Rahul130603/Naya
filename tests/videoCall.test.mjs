import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('demoRooms preserves waiting peer signals on join and removes leaving role signals', () => {
  const backend = read('backend/src/routes/demoRooms.ts');
  assert.match(backend, /otherFresh \? room\.signals\.filter\(\(signal\) => signal\.from !== role\) : \[\]/);
  assert.match(backend, /room\.signals = room\.signals\.filter\(\(signal\) => signal\.from !== role\);/);
  assert.doesNotMatch(backend, /room\.signals = room\.signals\.filter\(\(signal\) => signal\.from === role\);/);
  assert.match(backend, /room\.status = 'waiting'/);
});

test('standalone rooms-server mirrors the same signaling join and leave fixes', () => {
  const roomsServer = read('rooms-server/server.mjs');
  assert.match(roomsServer, /otherFresh \? room\.signals\.filter\(\(signal\) => signal\.from !== role\) : \[\]/);
  assert.match(roomsServer, /room\.signals = room\.signals\.filter\(\(signal\) => signal\.from !== body\.role\);/);
  assert.doesNotMatch(roomsServer, /room\.signals = room\.signals\.filter\(\(signal\) => signal\.from === body\.role\);/);
});

test('videoRoom retries within presence TTL and uses keepalive on leave', () => {
  const lib = read('src/lib/videoRoom.js');
  assert.match(lib, /const API_RETRY_MS = 3_000;/);
  assert.match(lib, /keepalive:\s*true/);
  assert.doesNotMatch(lib, /apiRetryAt = Date\.now\(\) \+ 15_000;/);
});

test('VideoCallRoom attaches late local tracks and clears remote stream when peer leaves', () => {
  const room = read('src/components/VideoCallRoom.jsx');
  assert.match(room, /pc\.getSenders\(\)\.map\(\(sender\) => sender\.track\?\.id\)/);
  assert.match(room, /setRemoteStream\(null\);\s*setPcState\('idle'\);/);
});

test('demoRooms issues LiveKit tokens and VideoCallRoom connects with WebRTC fallback', () => {
  const backend = read('backend/src/routes/demoRooms.ts');
  assert.match(backend, /demoRoomsRouter\.post\('\/:code\/livekit-token'/);
  assert.match(backend, /new AccessToken\(/);
  assert.match(backend, /provider:\s*'LIVEKIT'/);

  const lib = read('src/lib/videoRoom.js');
  assert.match(lib, /export async function fetchLiveKitToken\(/);

  const room = read('src/components/VideoCallRoom.jsx');
  assert.match(room, /from 'livekit-client'/);
  assert.match(room, /fetchLiveKitToken\(/);
  assert.match(room, /setTransportMode\('livekit'\)/);
  assert.match(room, /setTransportMode\('webrtc'\)/);
  assert.match(room, /RoomEvent\.TrackSubscribed/);
  assert.match(room, /LiveKit HD/);
});

test('demoRooms rate limit supports 50 doctors and 50 patients on a shared IP', () => {
  const backend = read('backend/src/routes/demoRooms.ts');
  assert.match(backend, /limit:\s*6000,/);
});

test('VideoCallRoom includes Audio-Only toggle and LiveKit DataChannel in-call chat', () => {
  const room = read('src/components/VideoCallRoom.jsx');
  assert.match(room, /RoomEvent\.DataReceived/);
  assert.match(room, /publishData\(/);
  assert.match(room, /sendSignal\(roomCode, role, 'chat', payloadObj\)/);
  assert.match(room, /message\.type === 'chat'/);
  assert.match(room, /absolute inset-0 z-40/);
  assert.match(room, /lg:static/);
  assert.match(room, /toggleAudioOnly/);
  assert.match(room, /aria-label="In-call chat"/);
  assert.match(room, /Audio-Only/);
  // Full-screen clean UI (top header removed), double blue ticks, and camera flip
  assert.doesNotMatch(room, /<header\b/);
  assert.match(room, /read_receipt/);
  assert.match(room, /CheckCheck/);
  assert.match(room, /#38BDF8/);
  assert.match(room, /switchCamera/);
  assert.match(room, /facingMode/);
  // Full HD 1080p capture/publish defaults and HIGH remote quality preference
  assert.match(room, /VideoPresets\.h1080/);
  assert.match(room, /VideoQuality\.HIGH/);
  assert.match(room, /maxBitrate:\s*3_000_000/);
  assert.match(room, /degradationPreference:\s*'maintain-resolution'/);
  assert.match(room, /object-cover sm:object-contain/);

  assert.match(read('backend/src/services/roomStore.ts'), /'offer' \| 'answer' \| 'candidate' \| 'chat'/);
  assert.match(read('rooms-server/server.mjs'), /\['offer', 'answer', 'candidate', 'chat'\]/);
});

test('booking requests notify chosen doctor and schedule 10-minute reminders for doctor and patient', () => {
  const reminders = read('backend/src/services/callReminders.ts');
  assert.match(reminders, /findDoctorContactByName/);
  assert.match(reminders, /notifyDoctorOfNewBooking/);
  assert.match(reminders, /processDueCallReminders/);
  assert.match(reminders, /startCallReminderScheduler/);
  assert.match(reminders, /reminder-10m:/);
  assert.match(reminders, /11 \* 60 \* 1000/);

  const bookings = read('backend/src/routes/bookingRequests.ts');
  assert.match(bookings, /notifyDoctorOfNewBooking\(/);

  const index = read('backend/src/index.ts');
  assert.match(index, /startCallReminderScheduler\(\)/);
});

test('Argon2id concurrency limiter and ALB-ready roomStore are wired into backend', () => {
  const passwords = read('backend/src/services/passwords.ts');
  assert.match(passwords, /MAX_CONCURRENT_ARGON2/);
  assert.match(passwords, /MAX_ARGON2_QUEUE/);
  assert.match(passwords, /withArgon2Slot/);
  assert.match(passwords, /AUTH_BUSY/);
  assert.match(passwords, /getAuthQueueStats/);

  const roomStore = read('backend/src/services/roomStore.ts');
  assert.match(roomStore, /ROOM_STORE_MODE === 'postgres'/);
  assert.match(roomStore, /export async function loadRoom/);
  assert.match(roomStore, /export async function saveRoom/);

  const demoRooms = read('backend/src/routes/demoRooms.ts');
  assert.match(demoRooms, /from '\.\.\/services\/roomStore'/);
  assert.match(demoRooms, /await loadRoom\(code\)/);
  assert.match(demoRooms, /await saveRoom\(room\)/);

  const app = read('backend/src/app.ts');
  assert.match(app, /roomStoreMode:\s*getRoomStoreMode\(\)/);
  assert.match(app, /authQueue:\s*getAuthQueueStats\(\)/);
});

test('livekit-token and notify email endpoints have strict dedicated rate limiters', () => {
  const demoRooms = read('backend/src/routes/demoRooms.ts');
  assert.match(demoRooms, /const livekitTokenLimiter = rateLimit\([\s\S]*?limit:\s*30,/);
  assert.match(demoRooms, /const notifyLimiter = rateLimit\([\s\S]*?limit:\s*10,/);
  assert.match(demoRooms, /post\('\/:code\/livekit-token',\s*livekitTokenLimiter,/);
  assert.match(demoRooms, /post\('\/notify\/welcome',\s*notifyLimiter,/);
  assert.match(demoRooms, /post\('\/notify\/doctor-approved',\s*notifyLimiter,/);
});
