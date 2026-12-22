import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckSquare,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Square,
  Video,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { Appointment } from '../lib/types';

interface ConsultationRoomModalProps {
  appointment: Appointment | null;
  onClose: () => void;
  onScheduleFollowUp: () => void;
}

interface PrepItem {
  id: string;
  label: string;
  checked: boolean;
}

export const ConsultationRoomModal: React.FC<ConsultationRoomModalProps> = ({
  appointment,
  onClose,
  onScheduleFollowUp,
}) => {
  const [commMode, setCommMode] = useState<'video' | 'audio' | 'text'>('video');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [connectionState, setConnectionState] = useState<'good' | 'reconnecting' | 'fallback_audio'>('good');
  const [secondsLeft, setSecondsLeft] = useState(50 * 60);
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [rightTab, setRightTab] = useState<'chat' | 'prep'>('chat');
  const [prepItems, setPrepItems] = useState<PrepItem[]>([
    { id: 'prep_1', label: 'Share one moment from this week that felt heavy', checked: false },
    { id: 'prep_2', label: 'Check in on sleep & energy patterns', checked: false },
  ]);
  const [newPrepText, setNewPrepText] = useState('');
  const [messages, setMessages] = useState<Array<{ sender: 'patient' | 'clinician'; text: string; time: string }>>([
    {
      sender: 'clinician',
      text: 'Welcome in—take a slow breath whenever you are ready. Audio, video, or text-only are all completely fine today.',
      time: 'Now',
    },
  ]);
  const [draft, setDraft] = useState('');
  const [previewActive, setPreviewActive] = useState(false);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const stopMediaPreview = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setPreviewActive(false);
  };

  useEffect(() => {
    if (!appointment) {
      stopMediaPreview();
      return;
    }
    setSecondsLeft(appointment.durationMinutes * 60);
    setConnectionState('good');
    setRecordingConsent(false);
    setPreviewNotice(null);
    return () => {
      stopMediaPreview();
    };
  }, [appointment]);

  useEffect(() => {
    if (previewActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [previewActive]);

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = micOn;
      });
      streamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = camOn && commMode === 'video';
      });
    }
  }, [micOn, camOn, commMode]);

  const toggleLocalMediaPreview = async () => {
    setPreviewNotice(null);
    if (previewActive) {
      stopMediaPreview();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPreviewNotice('Camera/mic preview is not supported in this browser context. Audio/text controls still work.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setPreviewActive(true);
    } catch {
      setPreviewNotice('Camera or microphone permission was denied or unavailable. You can still use text mode.');
    }
  };

  useEffect(() => {
    if (!appointment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appointment, onClose]);

  useEffect(() => {
    if (!appointment) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [appointment]);

  if (!appointment) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const simulateDropAndReconnect = () => {
    setConnectionState('reconnecting');
    window.setTimeout(() => {
      setConnectionState('fallback_audio');
      setCamOn(false);
      setCommMode('audio');
      setMessages((prev) => [
        ...prev,
        {
          sender: 'clinician',
          text: 'Connection dipped briefly—Aven automatically switched us to low-bandwidth audio & secure chat so our session stays uninterrupted.',
          time: 'Auto-recovered',
        },
      ]);
    }, 1400);
  };

  const restoreVideo = () => {
    setConnectionState('good');
    setCommMode('video');
    setCamOn(true);
  };

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setMessages((prev) => [...prev, { sender: 'patient', text: draft.trim(), time: 'Just now' }]);
    setDraft('');
  };

  const addPrepItem = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newPrepText.trim();
    if (!text) return;
    setPrepItems((prev) => [...prev, { id: `prep_${Date.now()}`, label: text, checked: false }]);
    setNewPrepText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consult-room-title"
    >
      <div className="w-full max-w-5xl rounded-3xl bg-slate-900 text-white border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Session Bar */}
        <div className="px-5 py-3.5 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={appointment.clinicianPhotoUrl}
              alt={`Portrait of ${appointment.clinicianName}`}
              width={36}
              height={36}
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover"
            />
            <div>
              <h2 id="consult-room-title" className="text-sm font-bold">
                Private Consultation · {appointment.clinicianName}
              </h2>
              <p className="text-[11px] text-slate-400">
                {appointment.clinicianCategory} · Interactive preview room (no recording by default)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                connectionState === 'good'
                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/60'
                  : connectionState === 'reconnecting'
                    ? 'bg-amber-950/70 text-amber-300 border border-amber-800/60'
                    : 'bg-sky-950/70 text-sky-300 border border-sky-800/60'
              }`}
            >
              {connectionState === 'reconnecting' ? (
                <WifiOff className="w-3.5 h-3.5" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              {connectionState === 'good'
                ? 'Strong · 42ms'
                : connectionState === 'reconnecting'
                  ? 'Reconnecting safely...'
                  : 'Low-Bandwidth Audio + Chat'}
            </span>

            <span className="px-3 py-1 rounded-full bg-slate-800 text-xs font-mono-tabular">
              {mins}:{secs}
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Leave consultation room"
              className="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Room Grid */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Video / Audio Stage */}
          <div className="lg:col-span-8 p-5 flex flex-col justify-between gap-4 bg-slate-900">
            {/* Explicit Privacy & Recording Policy Notice */}
            <div className="rounded-2xl bg-slate-800/70 border border-slate-700/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 text-slate-200">
                <Shield className="w-4 h-4 text-emerald-400 shrink-0" />
                Recording & transcription are <strong className="text-white">OFF by default</strong>.
              </span>
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordingConsent}
                  onChange={(e) => setRecordingConsent(e.target.checked)}
                  className="rounded text-[#2B6BF3]"
                />
                Explicitly consent to session notes/transcript
              </label>
            </div>

            {/* Stage Canvas */}
            <div className="relative flex-1 min-h-[260px] rounded-3xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center p-6 text-center overflow-hidden">
              <img
                src={appointment.clinicianPhotoUrl}
                alt={`Portrait of ${appointment.clinicianName}`}
                width={112}
                height={112}
                decoding="async"
                referrerPolicy="no-referrer"
                className={`w-28 h-28 rounded-full object-cover ring-4 ring-slate-800 transition-opacity ${
                  connectionState === 'reconnecting' ? 'opacity-40' : 'opacity-100'
                }`}
              />
              <p className="text-base font-bold mt-4">{appointment.clinicianName}</p>
              <p className="text-xs text-slate-400 mt-1">
                {connectionState === 'reconnecting'
                  ? 'Connection lost — holding your room & switching to audio/text fallback...'
                  : commMode === 'video'
                    ? 'Video consultation active'
                    : commMode === 'audio'
                      ? 'Voice-only consultation active (low-bandwidth safe)'
                      : 'Text-first private messaging mode'}
              </p>

              {/* Self preview badge / live local camera preview */}
              <div className="absolute bottom-4 right-4 flex flex-col items-end gap-2">
                {previewActive && (
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Local camera self-preview"
                    className={`w-36 h-24 rounded-2xl object-cover border border-slate-700 bg-slate-900 shadow-lg ${
                      camOn && commMode === 'video' ? 'block' : 'hidden'
                    }`}
                  />
                )}
                <div className="rounded-2xl bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-xs text-slate-300">
                  You · {camOn && commMode === 'video' ? 'Camera On' : 'Camera Off'} · {micOn ? 'Mic On' : 'Muted'}
                </div>
              </div>
            </div>

            {previewNotice && (
              <p className="text-xs text-amber-300 bg-amber-950/50 border border-amber-800/50 rounded-xl px-3.5 py-2">
                {previewNotice}
              </p>
            )}

            {/* Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMicOn((m) => !m)}
                  aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
                  className={`p-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 ${
                    micOn ? 'bg-slate-800 text-white' : 'bg-rose-600 text-white'
                  }`}
                >
                  {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  {micOn ? 'Mic On' : 'Muted'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCamOn((c) => !c);
                    if (commMode !== 'video') setCommMode('video');
                  }}
                  aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
                  className={`p-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 ${
                    camOn ? 'bg-slate-800 text-white' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                  {camOn ? 'Cam On' : 'Cam Off'}
                </button>

                <button
                  type="button"
                  onClick={toggleLocalMediaPreview}
                  className={`px-3.5 py-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 ${
                    previewActive
                      ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-sky-300'
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  {previewActive ? 'Stop Preview' : 'Test Cam/Mic'}
                </button>

                {connectionState === 'good' ? (
                  <button
                    type="button"
                    onClick={simulateDropAndReconnect}
                    className="px-3.5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Test Reconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={restoreVideo}
                    className="px-3.5 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5" /> Restore Video
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onScheduleFollowUp();
                  }}
                  className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
                >
                  Book Follow-Up
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <PhoneOff className="w-4 h-4" /> End Session
                </button>
              </div>
            </div>
          </div>

          {/* Right Panel: Session Chat & Optional Prep Checklist */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-950/60 p-4 flex flex-col justify-between gap-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setRightTab('chat')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  rightTab === 'chat' ? 'bg-[#2B6BF3] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Session Chat
              </button>
              <button
                type="button"
                onClick={() => setRightTab('prep')}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  rightTab === 'prep' ? 'bg-[#2B6BF3] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Prep Checklist
              </button>
            </div>

            {rightTab === 'chat' ? (
              <>
                <p className="text-[11px] text-slate-400">
                  Use chat anytime if speaking out loud feels difficult or bandwidth drops.
                </p>

                <div className="flex-1 space-y-2.5 overflow-y-auto max-h-64 pr-1">
                  {messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-2xl text-xs leading-relaxed ${
                        m.sender === 'patient'
                          ? 'bg-[#2B6BF3] text-white ml-6'
                          : 'bg-slate-800 text-slate-100 mr-6'
                      }`}
                    >
                      <p>{m.text}</p>
                      <span className="block text-[10px] opacity-65 mt-1">{m.time}</span>
                    </div>
                  ))}
                </div>

                <form onSubmit={sendMessage} className="flex items-center gap-2 pt-2 border-t border-slate-800">
                  <input
                    type="text"
                    aria-label="Send message in consultation room"
                    placeholder="Type a message..."
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="submit"
                    aria-label="Send session message"
                    className="p-2.5 rounded-xl bg-[#2B6BF3] text-white"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              <>
                <p className="text-[11px] text-slate-400">
                  Private talking points stored only in this room while open—helps when your mind goes blank.
                </p>
                <div className="flex-1 space-y-2 overflow-y-auto max-h-64 pr-1">
                  {prepItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        setPrepItems((prev) =>
                          prev.map((p) => (p.id === item.id ? { ...p, checked: !p.checked } : p))
                        )
                      }
                      className="w-full text-left p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 flex items-start gap-2.5 text-xs"
                    >
                      {item.checked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      )}
                      <span className={item.checked ? 'line-through text-slate-500' : 'text-slate-100'}>
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
                <form onSubmit={addPrepItem} className="flex items-center gap-2 pt-2 border-t border-slate-800">
                  <input
                    type="text"
                    aria-label="Add talking point"
                    placeholder="Add a talking point..."
                    value={newPrepText}
                    onChange={(e) => setNewPrepText(e.target.value)}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="submit"
                    aria-label="Add prep item"
                    className="p-2.5 rounded-xl bg-[#2B6BF3] text-white"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
