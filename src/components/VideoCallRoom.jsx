import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, VideoPresets, VideoQuality } from 'livekit-client';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  Headphones,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  SwitchCamera,
  Video as VideoIcon,
  VideoOff,
  X,
} from 'lucide-react';
import useVideoRoom from '../hooks/useVideoRoom';
import {
  completeRoom,
  fetchLiveKitToken,
  fetchSignals,
  getRoomApiOnline,
  heartbeatRoom,
  joinRoom,
  leaveRoom,
  sendSignal,
  subscribeRoomApi,
} from '../lib/videoRoom';

const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];
const TURN_URL = import.meta.env?.VITE_TURN_URL;
if (TURN_URL) {
  ICE_SERVERS.push({
    urls: TURN_URL,
    username: import.meta.env?.VITE_TURN_USERNAME || '',
    credential: import.meta.env?.VITE_TURN_CREDENTIAL || '',
  });
}
const HEARTBEAT_MS = 4000;
const SIGNAL_POLL_MS = 800;

export default function VideoCallRoom({
  roomCode,
  role,
  selfName,
  peerName,
  defaultCamOn = true,
  onClose,
}) {
  const { room, bothPresent } = useVideoRoom(roomCode);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(defaultCamOn);
  const [audioOnly, setAudioOnly] = useState(!defaultCamOn);
  const [facingMode, setFacingMode] = useState('user'); // 'user' | 'environment'
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mediaError, setMediaError] = useState('');
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [livekitRemoteVideo, setLivekitRemoteVideo] = useState(false);
  const [livekitPeerPresent, setLivekitPeerPresent] = useState(false);
  const [transportMode, setTransportMode] = useState('negotiating'); // 'negotiating' | 'livekit' | 'webrtc'
  const [pcState, setPcState] = useState('idle');
  const [roomApiOnline, setRoomApiOnline] = useState(() => getRoomApiOnline());

  const videoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const chatScrollRef = useRef(null);
  const chatOpenRef = useRef(chatOpen);
  const streamRef = useRef(null);
  const livekitRoomRef = useRef(null);
  const clientIdRef = useRef(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const pcRef = useRef(null);
  const pendingCandidates = useRef([]);
  const lastSignalId = useRef(0);
  const offerSent = useRef(false);

  const effectiveBothPresent = bothPresent || livekitPeerPresent;
  const hasRemoteVideo = Boolean(remoteStream) || livekitRemoteVideo;

  const peer = role === 'doctor' ? room?.patient : room?.doctor;
  const peerLabel = role === 'doctor' ? 'patient' : 'doctor';
  const remoteName = peer?.name || peerName || (role === 'doctor' ? 'Patient' : 'Doctor');
  const roomCompleted = room?.status === 'completed' && !effectiveBothPresent;

  const publishChatPayload = useCallback(async (payloadObj) => {
    const lkRoom = livekitRoomRef.current;
    let sentLiveKit = false;
    if (lkRoom?.state === 'connected' && lkRoom.remoteParticipants.size > 0) {
      try {
        const payload = new TextEncoder().encode(JSON.stringify(payloadObj));
        await lkRoom.localParticipant.publishData(payload, { reliable: true });
        sentLiveKit = true;
      } catch {
        sentLiveKit = false;
      }
    }
    // Also persist via room signaling when LiveKit peer isn't connected yet
    // so whoever joins first (doctor OR patient) can send the first message.
    if (!sentLiveKit) {
      await sendSignal(roomCode, role, 'chat', payloadObj);
    }
  }, [roomCode, role]);

  const markMessagesSeen = useCallback((ids) => {
    if (!ids.length) return;
    void publishChatPayload({ kind: 'read_receipt', ids, by: role });
  }, [publishChatPayload, role]);

  const handleIncomingChatPacket = useCallback((decoded, fallbackId) => {
    if (!decoded || typeof decoded !== 'object') return;
    if (decoded.kind === 'read_receipt' && Array.isArray(decoded.ids)) {
      const seenSet = new Set(decoded.ids);
      setChatMessages((prev) =>
        prev.map((m) => (m.role === role && seenSet.has(m.id) ? { ...m, status: 'seen' } : m)),
      );
      return;
    }
    if (!decoded.text) return;
    const msgId = decoded.id || fallbackId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const incomingRole = decoded.role === 'doctor' ? 'doctor' : 'patient';
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === msgId)) return prev;
      return [
        ...prev,
        {
          id: msgId,
          sender: String(decoded.sender || (incomingRole === 'doctor' ? 'Doctor' : 'Patient')).slice(0, 60),
          role: incomingRole,
          text: String(decoded.text).slice(0, 500),
          time: decoded.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: 'seen',
        },
      ];
    });
    if (incomingRole !== role) {
      if (chatOpenRef.current) {
        markMessagesSeen([msgId]);
      } else {
        setUnreadCount((c) => c + 1);
      }
    }
  }, [role, markMessagesSeen]);

  // Send read receipts for peer messages when the chat panel opens.
  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadCount(0);
      const peerIds = chatMessages.filter((m) => m.role !== role && !m.receiptSent).map((m) => m.id);
      if (peerIds.length) {
        setChatMessages((prev) =>
          prev.map((m) => (peerIds.includes(m.id) ? { ...m, receiptSent: true } : m)),
        );
        markMessagesSeen(peerIds);
      }
    }
  }, [chatOpen, chatMessages, role, markMessagesSeen]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen]);

  const toggleAudioOnly = useCallback(() => {
    setAudioOnly((prev) => {
      const next = !prev;
      setCamOn(!next);
      return next;
    });
  }, []);

  const switchCamera = useCallback(async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);

    // 1. LiveKit active track restart
    const lkRoom = livekitRoomRef.current;
    if (lkRoom?.state === 'connected') {
      try {
        const videoPub = lkRoom.localParticipant.getTrackPublication(Track.Source.Camera);
        if (videoPub?.track?.restartTrack) {
          await videoPub.track.restartTrack({ facingMode: nextFacing });
        }
      } catch {
        /* ignore on single-camera devices */
      }
    }

    // 2. Local preview + WebRTC fallback track replace
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: nextFacing,
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const oldStream = streamRef.current;
      const oldVideoTrack = oldStream?.getVideoTracks()[0];
      if (oldVideoTrack) {
        oldStream.removeTrack(oldVideoTrack);
        oldVideoTrack.stop();
      }
      newVideoTrack.enabled = camOn;
      if (oldStream) {
        oldStream.addTrack(newVideoTrack);
        if (videoRef.current) videoRef.current.srcObject = oldStream;
        setLocalStream(new MediaStream(oldStream.getTracks()));
      } else {
        streamRef.current = newStream;
        if (videoRef.current) videoRef.current.srcObject = newStream;
        setLocalStream(newStream);
      }

      const pc = pcRef.current;
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newVideoTrack);
      }
    } catch {
      /* revert facing label if device has no secondary camera */
      setFacingMode(facingMode);
    }
  }, [facingMode, camOn]);

  const sendChatMessage = useCallback(async (textOverride) => {
    const text = String(textOverride ?? chatInput).trim().slice(0, 500);
    if (!text) return;
    const message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sender: selfName || (role === 'doctor' ? 'Doctor' : 'Patient'),
      role,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'sent',
    };
    setChatMessages((prev) => [...prev, message]);
    if (textOverride === undefined) setChatInput('');

    await publishChatPayload(message);
  }, [chatInput, selfName, role, publishChatPayload]);

  useEffect(() => subscribeRoomApi(setRoomApiOnline), []);

  const handleEndCall = useCallback(() => {
    if (effectiveBothPresent) completeRoom(roomCode);
    livekitRoomRef.current?.disconnect();
    livekitRoomRef.current = null;
    onClose?.();
  }, [effectiveBothPresent, roomCode, onClose]);

  // Publish presence (and keep it fresh) for as long as this room is open.
  useEffect(() => {
    joinRoom(roomCode, role, selfName);
    const heartbeat = window.setInterval(() => heartbeatRoom(roomCode, role, selfName), HEARTBEAT_MS);
    const release = () => leaveRoom(roomCode, role);
    window.addEventListener('beforeunload', release);
    window.addEventListener('pagehide', release);
    return () => {
      window.clearInterval(heartbeat);
      release();
      window.removeEventListener('beforeunload', release);
      window.removeEventListener('pagehide', release);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [roomCode, role, selfName]);

  // Local camera + microphone preview.
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('This browser cannot open a camera. The room still tracks both participants.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 30 },
          },
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        setLocalStream(stream);
        if (videoRef.current) videoRef.current.srcObject = stream;
        setMediaError('');
      } catch {
        if (!cancelled) setMediaError('Camera and microphone are blocked. Allow access in the browser, then rejoin the room.');
      }
    };
    start();
    return () => {
      cancelled = true;
    };
  }, []);

  // Connect to LiveKit Cloud when configured; otherwise fall back to WebRTC signaling.
  useEffect(() => {
    let cancelled = false;
    let lkRoom = null;
    const attachedAudioEls = [];

    const connectLiveKit = async () => {
      const tokenData = await fetchLiveKitToken(roomCode, role, selfName, clientIdRef.current);
      if (cancelled) return;
      if (!tokenData) {
        setTransportMode('webrtc');
        return;
      }

      setTransportMode('livekit');
      setPcState('connecting');

      lkRoom = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h1080.resolution,
        },
        publishDefaults: {
          simulcast: true,
          videoCodec: 'vp8',
          degradationPreference: 'maintain-resolution',
          videoEncoding: {
            maxBitrate: 3_000_000,
            maxFramerate: 30,
          },
        },
      });
      livekitRoomRef.current = lkRoom;

      const syncRemotePresence = () => {
        if (!cancelled) setLivekitPeerPresent(lkRoom.remoteParticipants.size > 0);
      };

      const attachTrack = (track, publication) => {
        if (cancelled) return;
        if (track.kind === Track.Kind.Video && remoteVideoRef.current) {
          publication?.setVideoQuality?.(VideoQuality.HIGH);
          track.attach(remoteVideoRef.current);
          setLivekitRemoteVideo(true);
        } else if (track.kind === Track.Kind.Audio && remoteAudioRef.current) {
          const el = track.attach();
          el.autoplay = true;
          el.playsInline = true;
          remoteAudioRef.current.appendChild(el);
          attachedAudioEls.push(el);
        }
      };

      const detachTrack = (track) => {
        track.detach().forEach((el) => {
          if (el !== remoteVideoRef.current && el.parentNode) el.parentNode.removeChild(el);
        });
        if (track.kind === Track.Kind.Video && !cancelled) setLivekitRemoteVideo(false);
      };

      lkRoom.on(RoomEvent.Connected, () => {
        if (cancelled) return;
        setPcState('connected');
        syncRemotePresence();
      });
      lkRoom.on(RoomEvent.Reconnecting, () => {
        if (!cancelled) setPcState('connecting');
      });
      lkRoom.on(RoomEvent.Reconnected, () => {
        if (cancelled) return;
        setPcState('connected');
        syncRemotePresence();
      });
      lkRoom.on(RoomEvent.Disconnected, () => {
        if (cancelled) return;
        setPcState('idle');
        setLivekitRemoteVideo(false);
        setLivekitPeerPresent(false);
      });
      lkRoom.on(RoomEvent.ParticipantConnected, syncRemotePresence);
      lkRoom.on(RoomEvent.ParticipantDisconnected, () => {
        syncRemotePresence();
        if (!cancelled && lkRoom.remoteParticipants.size === 0) setLivekitRemoteVideo(false);
      });
      lkRoom.on(RoomEvent.TrackSubscribed, attachTrack);
      lkRoom.on(RoomEvent.TrackUnsubscribed, detachTrack);
      lkRoom.on(RoomEvent.DataReceived, (payload) => {
        if (cancelled) return;
        try {
          const decoded = JSON.parse(new TextDecoder().decode(payload));
          handleIncomingChatPacket(decoded);
        } catch {
          /* ignore malformed data packets */
        }
      });

      try {
        await lkRoom.connect(tokenData.url, tokenData.token);
        if (cancelled) {
          lkRoom.disconnect();
          return;
        }
        // Attach any tracks already published before we joined.
        lkRoom.remoteParticipants.forEach((participant) => {
          participant.trackPublications.forEach((publication) => {
            if (publication.track) attachTrack(publication.track, publication);
          });
        });
        syncRemotePresence();
        // Publish local camera & mic through LiveKit (gracefully keeps room open if blocked).
        await lkRoom.localParticipant.setMicrophoneEnabled(micOn).catch(() => {});
        await lkRoom.localParticipant.setCameraEnabled(camOn).catch(() => {});
      } catch {
        if (!cancelled) {
          lkRoom.disconnect();
          livekitRoomRef.current = null;
          setTransportMode('webrtc');
        }
      }
    };

    connectLiveKit();

    return () => {
      cancelled = true;
      attachedAudioEls.forEach((el) => el.parentNode?.removeChild(el));
      if (lkRoom) {
        lkRoom.disconnect();
        if (livekitRoomRef.current === lkRoom) livekitRoomRef.current = null;
      }
    };
    // Run once per room/role/name session; micOn & camOn sync in their own effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode, role, selfName]);

  useEffect(() => {
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = micOn;
    });
    if (transportMode === 'livekit' && livekitRoomRef.current?.state === 'connected') {
      livekitRoomRef.current.localParticipant.setMicrophoneEnabled(micOn).catch(() => {});
    }
  }, [micOn, transportMode]);

  useEffect(() => {
    streamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = camOn;
    });
    if (transportMode === 'livekit' && livekitRoomRef.current?.state === 'connected') {
      livekitRoomRef.current.localParticipant.setCameraEnabled(camOn).catch(() => {});
    }
  }, [camOn, transportMode]);

  useEffect(() => {
    if (transportMode !== 'livekit' && remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream || null;
    }
  }, [remoteStream, transportMode]);

  // Attach local camera/mic tracks if permission resolves after peer connection creation.
  useEffect(() => {
    if (transportMode !== 'webrtc') return;
    const pc = pcRef.current;
    if (!pc || !localStream) return;
    const existingTrackIds = new Set(
      pc.getSenders().map((sender) => sender.track?.id).filter(Boolean),
    );
    let added = false;
    localStream.getTracks().forEach((track) => {
      if (!existingTrackIds.has(track.id)) {
        pc.addTrack(track, localStream);
        added = true;
      }
    });
    if (added && role === 'patient' && bothPresent && pc.signalingState === 'stable') {
      pc.createOffer()
        .then(async (offer) => {
          await pc.setLocalDescription(offer);
          await sendSignal(roomCode, role, 'offer', { type: offer.type, sdp: offer.sdp });
        })
        .catch(() => {});
    }
  }, [transportMode, localStream, bothPresent, role, roomCode]);

  const ensurePeer = useCallback(() => {
    if (pcRef.current) return pcRef.current;
    if (typeof RTCPeerConnection === 'undefined') return null;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const stream = streamRef.current;
    if (stream) stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.ontrack = (event) => {
      if (event.streams?.[0]) setRemoteStream(event.streams[0]);
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) sendSignal(roomCode, role, 'candidate', event.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => setPcState(pc.connectionState);

    pcRef.current = pc;
    return pc;
  }, [roomCode, role]);

  // Patient is the caller: create the offer once both people are in the room (WebRTC fallback).
  useEffect(() => {
    if (transportMode !== 'webrtc') return undefined;
    if (!bothPresent || role !== 'patient' || offerSent.current) return undefined;
    if (!localStream && !mediaError) return undefined;

    offerSent.current = true;
    let cancelled = false;
    const start = async () => {
      const pc = ensurePeer();
      if (!pc || cancelled) return;
      const offer = await pc.createOffer();
      if (cancelled) return;
      await pc.setLocalDescription(offer);
      await sendSignal(roomCode, role, 'offer', { type: offer.type, sdp: offer.sdp });
    };
    start().catch(() => setMediaError('Could not start the video connection. Close and rejoin the room.'));

    return () => {
      cancelled = true;
    };
  }, [transportMode, bothPresent, role, ensurePeer, localStream, mediaError, roomCode]);

  // Always poll chat & read-receipt signals (and WebRTC signaling in fallback mode)
  // so either doctor or patient can send the very first message before the peer connects.
  useEffect(() => {
    let cancelled = false;
    let timer = 0;

    const pollSignals = async () => {
      const messages = await fetchSignals(roomCode, role, lastSignalId.current);
      for (const message of messages) {
        if (cancelled) return;
        lastSignalId.current = Math.max(lastSignalId.current, message.id);

        if (message.type === 'chat') {
          handleIncomingChatPacket(message.payload, `sig-${message.id}`);
          continue;
        }

        if (transportMode !== 'webrtc' || !bothPresent) continue;

        const pc = ensurePeer();
        if (!pc) break;

        try {
          if (message.type === 'offer') {
            await pc.setRemoteDescription(message.payload);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal(roomCode, role, 'answer', { type: answer.type, sdp: answer.sdp });
          } else if (message.type === 'answer') {
            if (pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(message.payload);
          } else if (message.type === 'candidate' && message.payload) {
            if (pc.remoteDescription) await pc.addIceCandidate(message.payload);
            else pendingCandidates.current.push(message.payload);
          }

          if (pc.remoteDescription && pendingCandidates.current.length) {
            const queued = pendingCandidates.current.splice(0);
            for (const candidate of queued) await pc.addIceCandidate(candidate).catch(() => {});
          }
        } catch {
          /* a duplicate or stale signal should not stop the poll loop */
        }
      }
      if (!cancelled) timer = window.setTimeout(pollSignals, SIGNAL_POLL_MS);
    };

    timer = window.setTimeout(pollSignals, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [transportMode, bothPresent, roomCode, role, ensurePeer, handleIncomingChatPacket]);

  // Closing or losing the peer resets the peer connection but keeps the room open.
  useEffect(() => {
    if (transportMode !== 'webrtc' || bothPresent) return undefined;
    pcRef.current?.close();
    pcRef.current = null;
    pendingCandidates.current = [];
    offerSent.current = false;
    setRemoteStream(null);
    setPcState('idle');
    return undefined;
  }, [transportMode, bothPresent]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') handleEndCall();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleEndCall]);

  return (
    <div className="fixed inset-0 z-[70] flex w-full flex-col overflow-hidden bg-[#050B18] text-white">
      {roomApiOnline === false && (
        <div className="shrink-0 border-b border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-center text-[11px] font-semibold text-amber-200 sm:px-4 sm:py-2 sm:text-xs">
          Video room server is unreachable. Deploy the rooms service and set VITE_ROOM_API_URL before building.
        </div>
      )}

      <main className="relative flex min-h-0 flex-1 items-center justify-center gap-3 p-0 sm:p-4">
        <div className="relative flex h-full min-h-0 min-w-0 flex-1 max-w-[1400px] items-center justify-center overflow-hidden bg-gradient-to-br from-[#0B1B3A] via-[#0A1526] to-[#06101F] sm:rounded-3xl sm:border sm:border-white/10">
          {/* Always mounted so LiveKit TrackSubscribed can attach immediately */}
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`absolute inset-0 h-full w-full bg-black object-cover sm:object-contain ${hasRemoteVideo ? '' : 'pointer-events-none opacity-0'}`}
          />
          <div ref={remoteAudioRef} className="hidden" aria-hidden="true" />
          {hasRemoteVideo ? (
            <span className="absolute bottom-3 left-3 z-10 max-w-[45%] truncate rounded-lg bg-black/60 px-2.5 py-1 text-xs font-bold text-white sm:bottom-4 sm:left-4">
              {remoteName}
            </span>
          ) : effectiveBothPresent ? (
            <div className="relative z-10 flex max-h-full flex-col items-center gap-3 overflow-y-auto px-4 py-6 text-center sm:px-6">
              <span className="grid h-20 w-20 place-items-center rounded-full bg-[#16A34A]/20 text-3xl font-extrabold text-[#4ADE80] ring-4 ring-[#16A34A]/20 sm:h-24 sm:w-24">
                {remoteName.charAt(0).toUpperCase()}
              </span>
              <p className="text-lg font-bold sm:text-xl">{remoteName}</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {pcState === 'connected' ? 'Starting video…' : 'Connecting video…'}
              </span>
              <p className="max-w-sm text-xs leading-relaxed text-slate-400">
                You are both in the room. If the video does not appear, check camera permissions on both devices.
              </p>
            </div>
          ) : roomCompleted ? (
            <div className="relative z-10 flex max-h-full flex-col items-center gap-3 overflow-y-auto px-4 py-6 text-center sm:px-6">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-500/15 text-[#4ADE80] sm:h-20 sm:w-20">
                <CheckCircle2 className="h-7 w-7 sm:h-8 sm:w-8" />
              </span>
              <p className="text-base font-bold sm:text-lg">Consultation completed</p>
              <p className="max-w-sm text-xs leading-relaxed text-slate-400">
                This session is marked as completed for both {role === 'doctor' ? 'you and the patient' : 'you and the doctor'}. Rejoin any time if you need to continue.
              </p>
            </div>
          ) : (
            <div className="relative z-10 flex max-h-full flex-col items-center gap-3 overflow-y-auto px-4 py-6 text-center sm:px-6">
              <span className="grid h-16 w-16 place-items-center rounded-full bg-white/5 sm:h-20 sm:w-20">
                <Loader2 className="h-7 w-7 animate-spin text-[#4ADE80] sm:h-8 sm:w-8" />
              </span>
              <p className="text-base font-bold sm:text-lg">Waiting for the {peerLabel} to join</p>
              <p className="max-w-sm text-xs leading-relaxed text-slate-400">
                Keep this tab open. {remoteName} will appear here the moment they join the room.
              </p>
            </div>
          )}

          <div className="absolute bottom-3 right-3 z-20 h-24 w-36 overflow-hidden rounded-xl border border-white/15 bg-black/60 sm:bottom-4 sm:right-4 sm:h-40 sm:w-60 sm:rounded-2xl">
            <video ref={videoRef} autoPlay playsInline muted className={`h-full w-full object-cover ${camOn ? '' : 'opacity-0'}`} />
            {!camOn && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-300">
                {audioOnly ? <Headphones className="h-5 w-5 text-[#4ADE80]" /> : <VideoOff className="h-5 w-5" />}
                <span className="text-[10px] font-bold uppercase tracking-wide">{audioOnly ? 'Audio-only' : 'Camera off'}</span>
              </div>
            )}
            <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">You</span>
          </div>
        </div>

        {/* In-Call Encrypted Chat Panel (full cover on mobile, side panel on desktop) */}
        {chatOpen && (
          <aside
            aria-label="In-call chat"
            className="absolute inset-0 z-40 flex flex-col overflow-hidden bg-[#0A1526] lg:static lg:inset-auto lg:h-full lg:w-80 lg:shrink-0 lg:rounded-3xl lg:border lg:border-white/10 lg:shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#4ADE80]" />
                <div>
                  <p className="text-xs font-bold text-white">In-Call Chat</p>
                  <p className="text-[10px] text-slate-400">
                    {transportMode === 'livekit' ? 'LiveKit encrypted data' : 'Encrypted room chat'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close chat"
                onClick={() => setChatOpen(false)}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-white/10 hover:text-white transition"
              >
                <span className="lg:hidden">Video</span>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div ref={chatScrollRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
              {chatMessages.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-xs font-semibold text-slate-300">No messages yet</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Share symptoms, links, or quick notes privately during the call.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                    {['Audio-only please', 'Can you hear me?', 'Thank you, Doctor'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => sendChatMessage(preset)}
                        className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-slate-200 hover:bg-white/10 transition"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                chatMessages.map((msg) => {
                  const isSelf = msg.role === role;
                  return (
                    <div key={msg.id} className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
                      <span className="mb-0.5 text-[10px] text-slate-400">
                        {isSelf ? 'You' : msg.sender} · {msg.time}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                          isSelf
                            ? 'rounded-tr-sm bg-[#16A34A] text-white'
                            : 'rounded-tl-sm bg-white/10 text-slate-100'
                        }`}
                      >
                        <span>{msg.text}</span>
                        {isSelf && (
                          <span
                            className="ml-1.5 inline-flex align-middle"
                            aria-label={msg.status === 'seen' ? 'Seen' : 'Sent'}
                            title={msg.status === 'seen' ? 'Seen' : 'Sent'}
                          >
                            {msg.status === 'seen' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-emerald-100/80" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChatMessage();
              }}
              className="flex items-center gap-2 border-t border-white/10 p-3"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a private message..."
                aria-label="In-call chat message"
                className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs text-white placeholder-slate-400 focus:border-[#4ADE80] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                aria-label="Send chat message"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#16A34A] text-white transition hover:bg-[#15803D] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </aside>
        )}
      </main>

      <footer className="shrink-0 border-t border-white/10 px-3 py-3 sm:px-6 sm:py-4">
        {mediaError && (
          <p className="mb-2 flex items-center justify-center gap-2 text-center text-[11px] font-semibold text-amber-300 sm:mb-3 sm:text-xs">
            <AlertTriangle className="h-4 w-4 shrink-0" />{mediaError}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setMicOn((value) => !value)}
            aria-pressed={micOn}
            className={`inline-flex h-12 w-12 items-center justify-center rounded-full border transition ${micOn ? 'border-white/15 bg-white/10 text-white hover:bg-white/15' : 'border-red-400/40 bg-red-500/20 text-red-300'}`}
            aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          >
            {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setCamOn((value) => {
                const next = !value;
                setAudioOnly(!next);
                return next;
              });
            }}
            aria-pressed={camOn}
            className={`inline-flex h-12 w-12 items-center justify-center rounded-full border transition ${camOn ? 'border-white/15 bg-white/10 text-white hover:bg-white/15' : 'border-red-400/40 bg-red-500/20 text-red-300'}`}
            aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
          >
            {camOn ? <VideoIcon className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={switchCamera}
            aria-label={facingMode === 'user' ? 'Switch to back camera' : 'Switch to front camera'}
            title="Switch Camera (Front / Back)"
            className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition hover:bg-white/15"
          >
            <SwitchCamera className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={toggleAudioOnly}
            aria-pressed={audioOnly}
            title="Audio-Only Mode (camera off for privacy & low bandwidth)"
            className={`inline-flex h-12 items-center gap-1.5 rounded-full border px-4 text-xs font-bold transition ${
              audioOnly
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                : 'border-white/15 bg-white/10 text-white hover:bg-white/15'
            }`}
          >
            <Headphones className="h-4 w-4" />
            <span className="hidden sm:inline">{audioOnly ? 'Audio-Only On' : 'Audio-Only'}</span>
          </button>
          <button
            type="button"
            onClick={() => setChatOpen((prev) => !prev)}
            aria-pressed={chatOpen}
            aria-label={chatOpen ? 'Close in-call chat' : 'Open in-call chat'}
            className={`relative inline-flex h-12 w-12 items-center justify-center rounded-full border transition ${
              chatOpen
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                : 'border-white/15 bg-white/10 text-white hover:bg-white/15'
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            {unreadCount > 0 && !chatOpen && (
              <span className="absolute -right-1 -top-1 grid h-5 min-w-[20px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-black text-white">
                {unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleEndCall}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-red-500 px-6 text-sm font-bold text-white transition hover:bg-red-600"
          >
            <PhoneOff className="h-5 w-5" /> {effectiveBothPresent ? 'End & complete' : 'End call'}
          </button>
        </div>
        <p className="mt-2 hidden text-center text-[11px] text-slate-500 sm:mt-3 sm:block">
          {pcState === 'connected'
            ? transportMode === 'livekit'
              ? 'LiveKit HD cloud video · encrypted media · nothing is recorded.'
              : 'Live peer-to-peer video · encrypted media · nothing is recorded.'
            : 'Both devices connect through the secure room server; video starts automatically once both cameras are available.'}
        </p>
      </footer>
    </div>
  );
}
