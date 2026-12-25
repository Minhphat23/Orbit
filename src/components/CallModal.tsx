"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { triggerConversationPush } from "@/lib/fcm";
import { isSoundMuted } from "@/lib/sounds";
import { supabase } from "@/lib/supabase";

export type CallMode = "audio" | "video";

export interface IncomingCallPayload {
  callId: string;
  conversationId: string;
  callerId: string;
  callerName: string;
  callerAvatar?: string | null;
  mode: CallMode;
  offer: RTCSessionDescriptionInit;
}

interface CallModalProps {
  open: boolean;
  mode: CallMode;
  direction: "outgoing" | "incoming";
  conversationId: string;
  peerUserId?: string | null;
  peerName: string;
  peerAvatar?: string | null;
  myUserId: string;
  myName: string;
  myAvatar?: string | null;
  incomingOffer?: IncomingCallPayload | null;
  onMissedCall?: () => void;
  onClose: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
};

const RING_TIMEOUT_SECONDS = 30;

function formatCallDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function friendlyMediaError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();
  if (
    lower.includes("permission") ||
    lower.includes("notallowed") ||
    lower.includes("denied")
  ) {
    return "Chưa được cấp quyền Micro/Camera. Vào Cài đặt điện thoại → Ứng dụng → Orbit → Quyền → Bật Micro & Camera (và cài bản Orbit.apk mới nhất).";
  }
  if (lower.includes("notfound") || lower.includes("device")) {
    return "Không tìm thấy Micro hoặc Camera trên thiết bị này.";
  }
  return raw || "Không thể kết nối cuộc gọi.";
}

function playRingTonePulse(): void {
  if (typeof window === "undefined" || isSoundMuted()) return;
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.setValueAtTime(660, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
    setTimeout(() => void ctx.close().catch(() => {}), 500);
  } catch {
    // ignore autoplay restriction
  }
}

export function CallModal({
  open,
  mode,
  direction,
  conversationId,
  peerUserId,
  peerName,
  peerAvatar,
  myUserId,
  myName,
  myAvatar,
  incomingOffer,
  onMissedCall,
  onClose,
}: CallModalProps) {
  const [status, setStatus] = useState<
    "ringing" | "connecting" | "connected" | "missed" | "ended" | "error"
  >(direction === "incoming" ? "ringing" : "connecting");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(mode === "audio");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [elapsed, setElapsed] = useState(0);
  const [ringRemaining, setRingRemaining] = useState(RING_TIMEOUT_SECONDS);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null
  );
  const peerRingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null
  );
  const offerRef = useRef<RTCSessionDescriptionInit | null>(null);
  const callIdRef = useRef<string>(incomingOffer?.callId || "");
  const statusRef = useRef(status);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const cleanup = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (callChannelRef.current) {
      void supabase.removeChannel(callChannelRef.current);
      callChannelRef.current = null;
    }
    if (peerRingChannelRef.current) {
      void supabase.removeChannel(peerRingChannelRef.current);
      peerRingChannelRef.current = null;
    }
    pendingIceRef.current = [];
    offerRef.current = null;
  }, []);

  const sendSignal = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      const fullPayload = {
        ...payload,
        callId: callIdRef.current,
        senderId: myUserId,
        conversationId,
      };
      if (callChannelRef.current) {
        void callChannelRef.current.send({
          type: "broadcast",
          event,
          payload: fullPayload,
        });
      }
      if (
        peerRingChannelRef.current &&
        (event === "call_offer" || event === "call_end")
      ) {
        void peerRingChannelRef.current.send({
          type: "broadcast",
          event,
          payload: fullPayload,
        });
      }
    },
    [myUserId, conversationId]
  );

  const createPeerConnection = useCallback(
    async (useVideo: boolean, facing: "user" | "environment") => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Trình duyệt/app không hỗ trợ gọi âm thanh/video.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: useVideo ? { facingMode: facing } : false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current && useVideo) {
        localVideoRef.current.srcObject = stream;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendSignal("call_ice", { candidate: ev.candidate.toJSON() });
        }
      };

      pc.ontrack = (ev) => {
        const [remoteStream] = ev.streams;
        if (!remoteStream) return;
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
        }
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          setStatus("connected");
        } else if (
          state === "disconnected" ||
          state === "failed" ||
          state === "closed"
        ) {
          setStatus("ended");
        }
      };

      return pc;
    },
    [sendSignal]
  );

  // Connected duration counter
  useEffect(() => {
    if (status !== "connected") return;
    const id = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(id);
  }, [status]);

  // Ringing 30s auto-timeout + gentle ringtone + repeat offer ping every 2.5s
  useEffect(() => {
    if (!open || status !== "ringing") return;
    playRingTonePulse();
    const toneId = setInterval(() => {
      if (statusRef.current === "ringing") {
        playRingTonePulse();
        // Re-broadcast offer so late-opening receiver picks it up instantly
        if (direction === "outgoing" && offerRef.current) {
          sendSignal("call_offer", {
            callerId: myUserId,
            callerName: myName,
            callerAvatar: myAvatar || "",
            mode,
            offer: offerRef.current,
          });
        }
      }
    }, 2500);

    const countdownId = setInterval(() => {
      setRingRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(countdownId);
          clearInterval(toneId);
          if (statusRef.current === "ringing") {
            sendSignal("call_end", { reason: "timeout" });
            cleanup();
            setStatus("missed");
            if (direction === "outgoing") {
              onMissedCall?.();
            }
            setTimeout(() => onClose(), 1400);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(toneId);
      clearInterval(countdownId);
    };
  }, [
    open,
    status,
    direction,
    myUserId,
    myName,
    myAvatar,
    mode,
    sendSignal,
    cleanup,
    onMissedCall,
    onClose,
  ]);

  // Setup signaling channels (conversation channel + peer global ring channel)
  useEffect(() => {
    if (!open) return;
    if (!callIdRef.current) {
      callIdRef.current = `call_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;
    }
    let active = true;

    const ringTargetId =
      direction === "outgoing"
        ? peerUserId
        : incomingOffer?.callerId || peerUserId;

    if (ringTargetId) {
      const ringCh = supabase.channel(`orbit_user_ring_${ringTargetId}`, {
        config: { broadcast: { self: false } },
      });
      ringCh.subscribe();
      peerRingChannelRef.current = ringCh;
    }

    const ch = supabase
      .channel(`orbit_call_${conversationId}`, {
        config: { broadcast: { self: false } },
      })
      .on("broadcast", { event: "call_answer" }, async (msg) => {
        const data = msg.payload as {
          senderId?: string;
          answer?: RTCSessionDescriptionInit;
        };
        if (!active || data.senderId === myUserId || !data.answer) return;
        const pc = pcRef.current;
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          for (const c of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          pendingIceRef.current = [];
          setStatus("connected");
        } catch {
          // ignore duplicate answer
        }
      })
      .on("broadcast", { event: "call_ice" }, async (msg) => {
        const data = msg.payload as {
          senderId?: string;
          candidate?: RTCIceCandidateInit;
        };
        if (!active || data.senderId === myUserId || !data.candidate) return;
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) {
          await pc
            .addIceCandidate(new RTCIceCandidate(data.candidate))
            .catch(() => {});
        } else {
          pendingIceRef.current.push(data.candidate);
        }
      })
      .on("broadcast", { event: "call_end" }, (msg) => {
        const data = msg.payload as { senderId?: string };
        if (!active || data.senderId === myUserId) return;
        cleanup();
        setStatus("ended");
        setTimeout(() => onClose(), 600);
      })
      .subscribe(async (subStatus) => {
        if (!active || subStatus !== "SUBSCRIBED") return;
        if (direction === "outgoing") {
          try {
            const pc = await createPeerConnection(mode === "video", "user");
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            offerRef.current = offer;
            sendSignal("call_offer", {
              callerId: myUserId,
              callerName: myName,
              callerAvatar: myAvatar || "",
              mode,
              offer,
            });
            triggerConversationPush({
              conversationId,
              title: myName,
              body:
                mode === "video"
                  ? "📹 Đang gọi video cho bạn trên Orbit..."
                  : "📞 Đang gọi thoại cho bạn trên Orbit...",
              senderName: myName,
              type: "call",
            });
            setStatus("ringing");
          } catch (err) {
            setErrorMsg(friendlyMediaError(err));
            setStatus("error");
          }
        }
      });

    callChannelRef.current = ch;

    return () => {
      active = false;
      cleanup();
    };
  }, [
    open,
    conversationId,
    peerUserId,
    incomingOffer?.callerId,
    direction,
    mode,
    myUserId,
    myName,
    myAvatar,
    createPeerConnection,
    sendSignal,
    cleanup,
    onClose,
  ]);

  const handleAcceptIncoming = async () => {
    if (!incomingOffer) return;
    setStatus("connecting");
    setErrorMsg(null);
    try {
      const pc = await createPeerConnection(mode === "video", "user");
      await pc.setRemoteDescription(
        new RTCSessionDescription(incomingOffer.offer)
      );
      for (const c of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
      }
      pendingIceRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal("call_answer", { answer });
      setStatus("connected");
    } catch (err) {
      setErrorMsg(friendlyMediaError(err));
      setStatus("error");
    }
  };

  const handleHangup = () => {
    sendSignal("call_end", {});
    cleanup();
    onClose();
  };

  const toggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !muted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCam = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !cameraOff;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  };

  const switchCamera = async () => {
    if (mode !== "video" || !pcRef.current) return;
    const nextFacing = facingMode === "user" ? "environment" : "user";
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
      });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current
        .getSenders()
        .find((s) => s.track?.kind === "video");
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
      }
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        if (newTrack) localStreamRef.current.addTrack(newTrack);
      }
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setFacingMode(nextFacing);
    } catch {
      // single camera device
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0B1320] text-[#F1F5F9]">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {mode === "video" && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}

      {mode === "video" && !cameraOff && (
        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
          className="absolute top-14 right-4 z-20 h-36 w-24 rounded-2xl border border-[#233552] bg-[#121D30] object-cover sm:h-44 sm:w-32"
        />
      )}

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
        {(mode === "audio" || status !== "connected") && (
          <>
            <div className="rounded-full border-2 border-[#2B6CE6] p-1">
              <Avatar src={peerAvatar} name={peerName} size="xl" />
            </div>
            <h2 className="mt-4 text-xl font-bold">{peerName}</h2>
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#94A3B8]">
              {status === "ringing"
                ? direction === "incoming"
                  ? mode === "video"
                    ? "Cuộc gọi video đến..."
                    : "Cuộc gọi thoại đến..."
                  : `Đang đổ chuông... (${ringRemaining}s)`
                : status === "connecting"
                  ? "Đang kết nối..."
                  : status === "connected"
                    ? formatCallDuration(elapsed)
                    : status === "missed"
                      ? "Không có phản hồi (Cuộc gọi nhỡ)"
                      : status === "ended"
                        ? "Cuộc gọi đã kết thúc"
                        : errorMsg || "Không thể kết nối cuộc gọi"}
            </p>
          </>
        )}
        {mode === "video" && status === "connected" && (
          <div className="absolute top-6 left-4 rounded-full bg-[#0B1320]/70 px-3 py-1 text-xs font-semibold backdrop-blur-md">
            {peerName} · {formatCallDuration(elapsed)}
          </div>
        )}
      </div>

      <div className="relative z-20 flex items-center justify-center gap-4 px-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        {direction === "incoming" && status === "ringing" ? (
          <>
            <button
              type="button"
              onClick={handleHangup}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#DC2626] text-xl text-white transition active:scale-95"
              title="Từ chối"
            >
              ✕
            </button>
            <button
              type="button"
              onClick={() => void handleAcceptIncoming()}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#2B6CE6] text-xl text-white transition active:scale-95"
              title="Trả lời"
            >
              ✓
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMic}
              className={`flex h-12 w-12 items-center justify-center rounded-full border border-[#233552] text-sm font-semibold transition ${
                muted
                  ? "bg-[#F1F5F9] text-[#0B1320]"
                  : "bg-[#121D30]/90 text-white"
              }`}
              title={muted ? "Bật micro" : "Tắt micro"}
            >
              {muted ? "🔇" : "🎤"}
            </button>

            {mode === "video" && (
              <>
                <button
                  type="button"
                  onClick={toggleCam}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border border-[#233552] text-sm font-semibold transition ${
                    cameraOff
                      ? "bg-[#F1F5F9] text-[#0B1320]"
                      : "bg-[#121D30]/90 text-white"
                  }`}
                  title={cameraOff ? "Bật camera" : "Tắt camera"}
                >
                  {cameraOff ? "🚫" : "📷"}
                </button>
                <button
                  type="button"
                  onClick={() => void switchCamera()}
                  className="flex h-12 w-12 items-center justify-center rounded-full border border-[#233552] bg-[#121D30]/90 text-sm font-semibold text-white transition"
                  title="Đổi camera"
                >
                  🔄
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleHangup}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-[#DC2626] text-lg font-bold text-white transition active:scale-95"
              title="Kết thúc cuộc gọi"
            >
              ✕
            </button>
          </>
        )}
      </div>
    </div>
  );
}
