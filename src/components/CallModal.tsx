"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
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
  peerName: string;
  peerAvatar?: string | null;
  myUserId: string;
  myName: string;
  myAvatar?: string | null;
  incomingOffer?: IncomingCallPayload | null;
  onClose: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
};

function formatCallDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function CallModal({
  open,
  mode,
  direction,
  conversationId,
  peerName,
  peerAvatar,
  myUserId,
  myName,
  myAvatar,
  incomingOffer,
  onClose,
}: CallModalProps) {
  const [status, setStatus] = useState<
    "ringing" | "connecting" | "connected" | "ended" | "error"
  >(direction === "incoming" ? "ringing" : "connecting");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(mode === "audio");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [elapsed, setElapsed] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const callChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null
  );
  const callIdRef = useRef<string>(incomingOffer?.callId || "");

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
    pendingIceRef.current = [];
  }, []);

  const sendSignal = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      if (!callChannelRef.current) return;
      void callChannelRef.current.send({
        type: "broadcast",
        event,
        payload: {
          ...payload,
          callId: callIdRef.current,
          senderId: myUserId,
          conversationId,
        },
      });
    },
    [myUserId, conversationId]
  );

  const createPeerConnection = useCallback(
    async (useVideo: boolean, facing: "user" | "environment") => {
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

  // Duration timer once connected
  useEffect(() => {
    if (status !== "connected") return;
    const id = setInterval(() => setElapsed((prev) => prev + 1), 1000);
    return () => clearInterval(id);
  }, [status]);

  // Setup signaling channel & outgoing offer
  useEffect(() => {
    if (!open) return;
    if (!callIdRef.current) {
      callIdRef.current = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    }
    let active = true;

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
            sendSignal("call_offer", {
              callerId: myUserId,
              callerName: myName,
              callerAvatar: myAvatar || "",
              mode,
              offer,
            });
            setStatus("ringing");
          } catch (err) {
            setErrorMsg(
              err instanceof Error
                ? err.message
                : "Không thể truy cập micro / camera."
            );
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
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể nhận cuộc gọi (cần cấp quyền micro/camera)."
      );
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
      // device may only have 1 camera
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0B1320] text-[#F1F5F9]">
      {/* Hidden audio element for audio-only calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Remote Video Surface */}
      {mode === "video" && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}

      {/* Local PiP Video */}
      {mode === "video" && !cameraOff && (
        <video
          ref={localVideoRef}
          autoPlay
          muted
          playsInline
          className="absolute top-14 right-4 z-20 h-36 w-24 rounded-2xl border border-[#233552] bg-[#121D30] object-cover sm:h-44 sm:w-32"
        />
      )}

      {/* Top Info */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
        {(mode === "audio" || status !== "connected") && (
          <>
            <div className="rounded-full border-2 border-[#2B6CE6] p-1">
              <Avatar src={peerAvatar} name={peerName} size="xl" />
            </div>
            <h2 className="mt-4 text-xl font-bold">{peerName}</h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              {status === "ringing"
                ? direction === "incoming"
                  ? mode === "video"
                    ? "Cuộc gọi video đến..."
                    : "Cuộc gọi thoại đến..."
                  : "Đang đổ chuông..."
                : status === "connecting"
                  ? "Đang kết nối..."
                  : status === "connected"
                    ? formatCallDuration(elapsed)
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

      {/* Bottom Controls */}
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
                muted ? "bg-[#F1F5F9] text-[#0B1320]" : "bg-[#121D30]/90 text-white"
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
