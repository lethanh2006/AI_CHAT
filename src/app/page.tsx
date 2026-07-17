"use client";

import React, { useState, useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import axios from "axios";
import {
  Button,
  Input,
  Select,
  Card,
  Tag,
  Badge,
  Space,
  Divider,
  Tooltip,
  Tabs,
  Typography,
  message,
  Alert,
} from "antd";
import {
  AudioOutlined,
  AudioMutedOutlined,
  TranslationOutlined,
  GlobalOutlined,
  SettingOutlined,
  CommentOutlined,
  VideoCameraOutlined,
  PoweroffOutlined,
  ReloadOutlined,
  SendOutlined,
  UserOutlined,
  InfoCircleOutlined,
} from "@ant-design/icons";
import { AudioStreamer } from "@/utils/audioStreamer";

// Import LiveKit components and styles
import {
  LiveKitRoom,
  VideoConference,
  RoomAudioRenderer,
} from "@livekit/components-react";
import "@livekit/components-styles";

const { Title, Text, Paragraph } = Typography;

interface Utterance {
  id: string;
  speaker: "vi" | "en";
  sourceText: string;
  translatedText: string;
  isFinalSource: boolean;
  isFinalTranslation: boolean;
  timestamp: number;
}

export default function Home() {
  const [isMounted, setIsMounted] = useState(false);

  // Session configs
  const [sessionId, setSessionId] = useState("");
  const [clientId, setClientId] = useState("");
  const [domain, setDomain] = useState("business");
  const [languagePair, setLanguagePair] = useState("vi-en");

  // Connection states
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<"disconnected" | "connecting" | "connected" | "error">("disconnected");
  const [errorMessage, setErrorMessage] = useState("");

  // Live streaming states
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speaker, setSpeaker] = useState<"vi" | "en">("vi");
  const [volume, setVolume] = useState(0);

  // Transcripts
  const [utterances, setUtterances] = useState<Utterance[]>([]);

  // LiveKit states
  const [livekitRoom, setLivekitRoom] = useState("translation-room-1");
  const [livekitUser, setLivekitUser] = useState("participant-1");
  const [livekitToken, setLivekitToken] = useState("");
  const [livekitUrl, setLivekitUrl] = useState("");
  const [isLivekitConnected, setIsLivekitConnected] = useState(false);

  // Refs for tracking socket and streamer
  const socketRef = useRef<Socket | null>(null);
  const streamerRef = useRef<AudioStreamer | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  // Hydration fix & Initial random sessionId/clientId
  useEffect(() => {
    setIsMounted(true);
    setSessionId(`sess-${Math.random().toString(36).substring(2, 9)}`);
    setClientId(`cli-${Math.random().toString(36).substring(2, 9)}`);
    setLivekitUser(`user-${Math.random().toString(36).substring(2, 6)}`);
  }, []);

  // Auto scroll transcript feed to bottom
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [utterances]);

  // Cleanup connections on unmount
  useEffect(() => {
    return () => {
      disconnectSocket();
      stopSpeaking();
    };
  }, []);

  const getBackendUrls = () => {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || "https://api-hackathon.dangpham.id.vn";
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "https://api-hackathon.dangpham.id.vn";
    return { socketUrl, apiUrl };
  };

  const connectSocket = () => {
    if (!sessionId || !clientId) {
      message.error("Vui lòng điền Session ID và Client ID");
      return;
    }

    const { socketUrl } = getBackendUrls();
    setConnectionStatus("connecting");
    setErrorMessage("");

    try {
      // Connect to backend websocket namespace /audio
      const socket = io(`${socketUrl}/audio`, {
        query: {
          sessionId,
          clientId,
          domain,
          languagePair,
        },
        transports: ["websocket"],
        reconnection: false,
      });

      socketRef.current = socket;

      socket.on("connect", () => {
        setIsConnected(true);
        setConnectionStatus("connected");
        message.success("Đã kết nối Socket.io thành công!");
      });

      socket.on("session.ready", (data) => {
        message.info(`Session Ready: ${data.sessionId}`);
      });

      socket.on("stt.partial", (data: { text: string; speaker: "vi" | "en"; utteranceId: string }) => {
        updateUtterance(data.utteranceId, {
          id: data.utteranceId,
          speaker: data.speaker,
          sourceText: data.text,
          isFinalSource: false,
        });
      });

      socket.on("stt.final", (data: { text: string; speaker: "vi" | "en"; utteranceId: string }) => {
        updateUtterance(data.utteranceId, {
          id: data.utteranceId,
          speaker: data.speaker,
          sourceText: data.text,
          isFinalSource: true,
        });
      });

      socket.on("translate.token", (data: { token: string; utteranceId: string }) => {
        appendTranslationToken(data.utteranceId, data.token);
      });

      socket.on("translate.done", (data: { fullText: string; sourceText: string; speaker: "vi" | "en"; utteranceId: string }) => {
        updateUtterance(data.utteranceId, {
          id: data.utteranceId,
          speaker: data.speaker,
          sourceText: data.sourceText,
          translatedText: data.fullText,
          isFinalSource: true,
          isFinalTranslation: true,
        });
      });

      socket.on("session.ended", () => {
        message.warning("Phiên dịch đã kết thúc bởi server.");
        disconnectSocket();
      });

      socket.on("error", (err: { code?: string; message: string }) => {
        setErrorMessage(err.message);
        setConnectionStatus("error");
        message.error(`Lỗi từ Server: ${err.message}`);
      });

      socket.on("disconnect", () => {
        setIsConnected(false);
        setConnectionStatus("disconnected");
        stopSpeaking();
      });
    } catch (err: any) {
      setConnectionStatus("error");
      setErrorMessage(err.message || "Failed to initialize connection");
      message.error("Lỗi khởi tạo kết nối");
    }
  };

  const disconnectSocket = () => {
    stopSpeaking();
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setIsConnected(false);
    setConnectionStatus("disconnected");
  };

  const updateUtterance = (id: string, partial: Partial<Utterance>) => {
    setUtterances((prev) => {
      const idx = prev.findIndex((u) => u.id === id);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], ...partial };
        return updated;
      } else {
        return [
          ...prev,
          {
            id,
            speaker: partial.speaker || "vi",
            sourceText: partial.sourceText || "",
            translatedText: partial.translatedText || "",
            isFinalSource: partial.isFinalSource || false,
            isFinalTranslation: partial.isFinalTranslation || false,
            timestamp: Date.now(),
          },
        ];
      }
    });
  };

  const appendTranslationToken = (id: string, token: string) => {
    setUtterances((prev) => {
      const idx = prev.findIndex((u) => u.id === id);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          translatedText: updated[idx].translatedText + token,
        };
        return updated;
      } else {
        return [
          ...prev,
          {
            id,
            speaker: "vi",
            sourceText: "",
            translatedText: token,
            isFinalSource: false,
            isFinalTranslation: false,
            timestamp: Date.now(),
          },
        ];
      }
    });
  };

  // Start capturing audio from mic and sending via socket
  const startSpeaking = async () => {
    if (!socketRef.current || !isConnected) {
      message.error("Vui lòng kết nối Socket trước!");
      return;
    }

    try {
      // Sync speaker state with server first
      socketRef.current.emit("speaker.switch", { speaker });

      const streamer = new AudioStreamer({
        sampleRate: 16000,
        chunkSize: 4096,
        onAudioChunk: (chunk) => {
          if (socketRef.current && socketRef.current.connected) {
            socketRef.current.emit("audio.chunk", chunk);
          }
        },
        onVolume: (vol) => {
          setVolume(vol);
        },
      });

      await streamer.start();
      streamerRef.current = streamer;
      setIsSpeaking(true);
      message.success("Hệ thống đang nghe... Hãy nói!");
    } catch (err: any) {
      message.error(`Không thể truy cập Microphone: ${err.message || err}`);
      console.error(err);
    }
  };

  const stopSpeaking = () => {
    if (streamerRef.current) {
      streamerRef.current.stop();
      streamerRef.current = null;
    }
    setIsSpeaking(false);
    setVolume(0);
  };

  // Speaker configuration change during session
  const handleSpeakerChange = (val: "vi" | "en") => {
    setSpeaker(val);
    if (socketRef.current && isConnected) {
      socketRef.current.emit("speaker.switch", { speaker: val });
      message.info(`Đã đổi người nói sang: ${val === "vi" ? "Tiếng Việt" : "Tiếng Anh"}`);
    }
  };

  // Close session
  const handleEndSession = () => {
    if (socketRef.current && isConnected) {
      socketRef.current.emit("session.end");
      message.info("Đã gửi lệnh kết thúc phiên.");
    }
  };

  // LiveKit Connection handler
  const handleConnectLivekit = async () => {
    if (!livekitRoom || !livekitUser) {
      message.error("Vui lòng nhập tên phòng và tên người tham gia");
      return;
    }

    const { apiUrl } = getBackendUrls();
    try {
      message.loading({ content: "Đang tạo token LiveKit...", key: "lk-conn" });
      const res = await axios.post(`${apiUrl}/livekit/token`, {
        roomName: livekitRoom,
        participantName: livekitUser,
      });

      setLivekitToken(res.data.token);
      setLivekitUrl(res.data.url || "wss://livekit-hackathon.dangpham.id.vn");
      setIsLivekitConnected(true);
      message.success({ content: "Đã tạo token LiveKit thành công!", key: "lk-conn" });
    } catch (err: any) {
      message.error({ content: `Lỗi kết nối LiveKit: ${err.message}`, key: "lk-conn" });
    }
  };

  const handleDisconnectLivekit = () => {
    setIsLivekitConnected(false);
    setLivekitToken("");
    setLivekitUrl("");
    message.info("Đã đóng kết nối LiveKit.");
  };

  // Generate random IDs
  const regenerateIds = () => {
    setSessionId(`sess-${Math.random().toString(36).substring(2, 9)}`);
    setClientId(`cli-${Math.random().toString(36).substring(2, 9)}`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-screen">
      {/* Navbar header */}
      <header className="bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-6 py-4 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <TranslationOutlined className="text-xl text-slate-950 font-bold" />
            </div>
            <div>
              <Title level={4} className="!m-0 !text-slate-100 font-bold tracking-tight">
                VWA Translation AI
              </Title>
              <Text className="text-xs text-slate-400">Hệ thống dịch thuật âm thanh thời gian thực</Text>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            {connectionStatus === "connected" && (
              <Badge status="processing" text={<span className="text-emerald-400 font-medium">Socket Active</span>} />
            )}
            {connectionStatus === "connecting" && (
              <Badge status="warning" text={<span className="text-amber-400">Connecting...</span>} />
            )}
            {connectionStatus === "disconnected" && (
              <Badge status="default" text={<span className="text-slate-400">Offline</span>} />
            )}
            {connectionStatus === "error" && (
              <Badge status="error" text={<span className="text-rose-400">Connection Error</span>} />
            )}
          </div>
        </div>
      </header>

      {/* Main dashboard content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Settings and controls */}
        <section className={`${isLivekitConnected ? "lg:col-span-3" : "lg:col-span-4"} flex flex-col gap-6 transition-all duration-300`}>
          
          <Tabs
            defaultActiveKey="socket"
            className="w-full bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-md"
            items={[
              {
                key: "socket",
                label: (
                  <span className="text-sm font-medium px-2 py-1">
                    <CommentOutlined className="mr-1" /> Speech Stream
                  </span>
                ),
                children: (
                  <div className="flex flex-col gap-4 mt-2">
                    <div className="flex justify-between items-center">
                      <Title level={5} className="!m-0 !text-slate-200">
                        Cấu hình phiên dịch
                      </Title>
                      <Tooltip title="Tạo mới ID ngẫu nhiên">
                        <Button
                          type="text"
                          icon={<ReloadOutlined className="text-slate-400" />}
                          onClick={regenerateIds}
                          disabled={isConnected}
                        />
                      </Tooltip>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">Session ID</label>
                        <Input
                          placeholder="Nhập Session ID"
                          value={sessionId}
                          onChange={(e) => setSessionId(e.target.value)}
                          disabled={isConnected}
                          className="bg-slate-950/60 border-slate-800 text-slate-200 hover:border-slate-700 focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">Client ID</label>
                        <Input
                          placeholder="Nhập Client ID"
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          disabled={isConnected}
                          className="bg-slate-950/60 border-slate-800 text-slate-200 hover:border-slate-700 focus:border-emerald-500"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs text-slate-400 block mb-1">Lĩnh vực (Domain)</label>
                          <Select
                            value={domain}
                            onChange={setDomain}
                            disabled={isConnected}
                            className="w-full"
                            options={[
                              { value: "business", label: "Business" },
                              { value: "medical", label: "Medical" },
                              { value: "education", label: "Education" },
                              { value: "general", label: "General" },
                            ]}
                          />
                        </div>
                        <div>
                          <label className="text-xs text-slate-400 block mb-1">Cặp ngôn ngữ</label>
                          <Select
                            value={languagePair}
                            onChange={setLanguagePair}
                            disabled={isConnected}
                            className="w-full"
                            options={[
                              { value: "vi-en", label: "Việt - Anh" },
                              { value: "en-vi", label: "Anh - Việt" },
                            ]}
                          />
                        </div>
                      </div>
                    </div>

                    <Divider className="border-slate-800/80 my-2" />

                    {errorMessage && (
                      <Alert message={errorMessage} type="error" showIcon className="bg-rose-950/20 border-rose-900/50 text-rose-200" />
                    )}

                    <div className="flex gap-3">
                      {!isConnected ? (
                        <Button
                          type="primary"
                          className="flex-1 bg-gradient-to-r from-emerald-500 to-teal-500 border-none font-bold text-slate-950 h-11 hover:scale-[1.02] transition-transform"
                          onClick={connectSocket}
                        >
                          Kết nối Server
                        </Button>
                      ) : (
                        <Button
                          danger
                          type="primary"
                          className="flex-1 font-bold h-11"
                          onClick={disconnectSocket}
                        >
                          Ngắt kết nối
                        </Button>
                      )}
                    </div>

                    {/* Microphone Controls when connected */}
                    {isConnected && (
                      <Card className="bg-slate-950/40 border-slate-800/80 rounded-xl mt-2">
                        <div className="flex flex-col gap-4">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-300 font-medium">Người nói hiện tại:</span>
                            <Select
                              value={speaker}
                              onChange={handleSpeakerChange}
                              className="w-36"
                              options={[
                                { value: "vi", label: "Tiếng Việt 🇻🇳" },
                                { value: "en", label: "Tiếng Anh 🇬🇧" },
                              ]}
                            />
                          </div>

                          <div className="flex flex-col items-center gap-3 py-2">
                            {/* Volume Wave Visualization */}
                            <div className="w-full h-16 bg-slate-900 rounded-lg flex items-center justify-center gap-1.5 px-6 overflow-hidden border border-slate-800/50 relative">
                              {isSpeaking ? (
                                <>
                                  <span className="absolute top-2 left-2 text-[9px] text-emerald-400 animate-pulse uppercase font-mono tracking-wider">
                                    Mic Streaming Active
                                  </span>
                                  {Array.from({ length: 18 }).map((_, i) => {
                                    const scale = Math.random() * 0.4 + 0.6;
                                    const computedHeight = Math.max(
                                      6,
                                      (volume / 100) * 48 * scale
                                    );
                                    return (
                                      <div
                                        key={i}
                                        className="w-1.5 bg-gradient-to-t from-emerald-500 to-teal-400 rounded-full transition-all duration-75"
                                        style={{ height: `${computedHeight}px` }}
                                      />
                                    );
                                  })}
                                </>
                              ) : (
                                <span className="text-slate-500 text-sm">Microphone đang tắt</span>
                              )}
                            </div>

                            <div className="w-full flex gap-3">
                              {!isSpeaking ? (
                                <Button
                                  type="primary"
                                  icon={<AudioOutlined />}
                                  className="flex-1 bg-emerald-600 border-none font-semibold h-10 hover:bg-emerald-500"
                                  onClick={startSpeaking}
                                >
                                  Bắt đầu nói
                                </Button>
                              ) : (
                                <Button
                                  danger
                                  icon={<AudioMutedOutlined />}
                                  className="flex-1 font-semibold h-10"
                                  onClick={stopSpeaking}
                                >
                                  Dừng nói
                                </Button>
                              )}
                              <Button
                                danger
                                type="text"
                                icon={<PoweroffOutlined />}
                                className="hover:bg-rose-950/20 text-rose-400 font-semibold"
                                onClick={handleEndSession}
                              >
                                Đóng phiên
                              </Button>
                            </div>
                          </div>
                        </div>
                      </Card>
                    )}
                  </div>
                ),
              },
              {
                key: "livekit",
                label: (
                  <span className="text-sm font-medium px-2 py-1">
                    <VideoCameraOutlined className="mr-1" /> LiveKit Room
                  </span>
                ),
                children: (
                  <div className="flex flex-col gap-4 mt-2">
                    <Title level={5} className="!m-0 !text-slate-200">
                      Tham gia LiveKit Room
                    </Title>
                    <Paragraph className="text-xs text-slate-400">
                      Tạo phòng họp trực tuyến và chia sẻ luồng dịch thuật đa ngôn ngữ trực tiếp.
                    </Paragraph>

                    <div className="space-y-3">
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">Room Name</label>
                        <Input
                          placeholder="Tên phòng họp"
                          value={livekitRoom}
                          onChange={(e) => setLivekitRoom(e.target.value)}
                          disabled={isLivekitConnected}
                          className="bg-slate-950/60 border-slate-800 text-slate-200"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-400 block mb-1">Participant Name</label>
                        <Input
                          placeholder="Tên hiển thị"
                          value={livekitUser}
                          onChange={(e) => setLivekitUser(e.target.value)}
                          disabled={isLivekitConnected}
                          className="bg-slate-950/60 border-slate-800 text-slate-200"
                        />
                      </div>
                    </div>

                    {!isLivekitConnected ? (
                      <Button
                        type="primary"
                        icon={<GlobalOutlined />}
                        className="bg-gradient-to-r from-violet-600 to-indigo-600 border-none font-bold text-slate-100 h-11 hover:scale-[1.02] transition-transform"
                        onClick={handleConnectLivekit}
                      >
                        Tạo Token & Kết nối Room
                      </Button>
                    ) : (
                      <div className="space-y-3">
                        <Alert
                          message="Đã kết nối LiveKit!"
                          description={
                            <div className="text-xs break-all">
                              <div><strong>Room:</strong> {livekitRoom}</div>
                              <div><strong>URL:</strong> {livekitUrl}</div>
                            </div>
                          }
                          type="success"
                          showIcon
                          className="bg-emerald-950/20 border-emerald-900/50 text-emerald-200"
                        />
                        <Button
                          danger
                          type="primary"
                          className="w-full font-bold h-10"
                          onClick={handleDisconnectLivekit}
                        >
                          Rời khỏi Room
                        </Button>
                      </div>
                    )}
                  </div>
                ),
              },
            ]}
          />

          {/* Quick guide card */}
          <Card className="bg-slate-900/40 border-slate-800/80 rounded-2xl shadow-lg backdrop-blur-md">
            <div className="flex gap-2.5 items-start">
              <InfoCircleOutlined className="text-emerald-400 mt-0.5 text-base" />
              <div>
                <span className="text-slate-200 font-semibold block text-sm">Hướng dẫn nhanh</span>
                <span className="text-slate-400 text-xs mt-1 block leading-relaxed">
                  Hệ thống kết nối trực tiếp đến cụm dịch vụ đã deploy:<br />
                  - <strong>Gateway BE</strong>: api-hackathon.dangpham.id.vn<br />
                  - <strong>LiveKit Server</strong>: livekit-hackathon.dangpham.id.vn<br />
                  <br />
                  Chọn tab <strong>LiveKit Room</strong> để tham gia cuộc gọi hội nghị truyền hình trực tiếp kết hợp bảng dịch.
                </span>
              </div>
            </div>
          </Card>
        </section>

        {/* Middle Column: LiveKit WebRTC Video Conference (Dynamic Width) */}
        {isLivekitConnected && livekitToken && livekitUrl && isMounted && (
          <section className="lg:col-span-5 flex flex-col bg-slate-900/30 border border-slate-800/80 rounded-2xl shadow-xl overflow-hidden backdrop-blur-md min-h-[500px] max-h-[780px] transition-all duration-300">
            <div className="bg-slate-900/60 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <VideoCameraOutlined className="text-violet-400 text-lg" />
                <span className="font-semibold text-slate-200">LiveKit Conference: {livekitRoom}</span>
              </div>
              <Tag color="violet" className="!m-0 bg-violet-950/30 text-violet-300 border-violet-900/50 animate-pulse">
                WebRTC Active
              </Tag>
            </div>
            
            <div className="flex-1 bg-slate-950 relative overflow-hidden flex flex-col min-h-0">
              <LiveKitRoom
                video={true}
                audio={true}
                token={livekitToken}
                serverUrl={livekitUrl}
                connectOptions={{ autoSubscribe: true }}
                data-lk-theme="default"
                onDisconnected={handleDisconnectLivekit}
                style={{ height: "100%", display: "flex", flexDirection: "column" }}
              >
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <VideoConference />
                </div>
                <RoomAudioRenderer />
              </LiveKitRoom>
            </div>
          </section>
        )}

        {/* Right Column: Real-time Dialog Feed (Dynamic Width) */}
        <section className={`${isLivekitConnected ? "lg:col-span-4" : "lg:col-span-8"} flex flex-col bg-slate-900/30 border border-slate-800/80 rounded-2xl shadow-xl overflow-hidden backdrop-blur-md min-h-[500px] max-h-[780px] transition-all duration-300`}>
          
          {/* Section header */}
          <div className="bg-slate-900/60 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CommentOutlined className="text-emerald-400 text-lg" />
              <span className="font-semibold text-slate-200">Bảng hội thoại dịch thuật</span>
            </div>
            <div className="flex gap-2">
              <Tag color="blue" className="!m-0 bg-blue-950/30 text-blue-300 border-blue-900/50">
                Live Feed
              </Tag>
              {utterances.length > 0 && (
                <Button
                  size="small"
                  type="text"
                  className="text-xs text-slate-400 hover:text-slate-200"
                  onClick={() => setUtterances([])}
                >
                  Xóa
                </Button>
              )}
            </div>
          </div>

          {/* Dialogue display container */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6 min-h-[300px]">
            {utterances.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-20">
                <div className="w-16 h-16 rounded-full bg-slate-900/60 flex items-center justify-center border border-slate-800 mb-4 animate-pulse">
                  <AudioOutlined className="text-2xl text-slate-600" />
                </div>
                <h3 className="text-slate-300 font-semibold text-base">Chưa có hội thoại nào</h3>
                <p className="text-slate-500 text-xs max-w-sm mt-1">
                  Kết nối với Server, kích hoạt microphone và bắt đầu nói để thấy bản dịch hiển thị tức thời tại đây.
                </p>
              </div>
            ) : (
              utterances.map((utt) => {
                const isVN = utt.speaker === "vi";
                return (
                  <div
                    key={utt.id}
                    className={`flex flex-col max-w-[95%] gap-2 transition-all duration-300 ${
                      isVN ? "mr-auto items-start" : "ml-auto items-end"
                    }`}
                  >
                    {/* User header tag */}
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-500">
                        {new Date(utt.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                      <Tag
                        className={`!m-0 text-[10px] font-semibold flex items-center gap-1 border-none ${
                          isVN
                            ? "bg-emerald-950/40 text-emerald-300"
                            : "bg-blue-950/40 text-blue-300"
                        }`}
                      >
                        {isVN ? (
                          <>
                            <span>🇻🇳</span> Tiếng Việt
                          </>
                        ) : (
                          <>
                            <span>🇬🇧</span> Tiếng Anh
                          </>
                        )}
                      </Tag>
                    </div>

                    {/* Speech content box */}
                    <div
                      className={`rounded-2xl px-4 py-3 shadow-md border ${
                        isVN
                          ? "bg-slate-900/60 border-slate-800 rounded-tl-none"
                          : "bg-slate-900/60 border-slate-800 rounded-tr-none"
                      }`}
                    >
                      {/* Original spoken text */}
                      <div className="mb-2">
                        <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mb-0.5">
                          Nguyên văn (Gốc)
                        </div>
                        <Paragraph
                          className={`!m-0 text-sm leading-relaxed ${
                            utt.isFinalSource ? "text-slate-200" : "text-slate-400 italic"
                          }`}
                        >
                          {utt.sourceText || (
                            <span className="text-slate-600 flex items-center gap-1.5">
                              Đang thu âm
                              <span className="w-1 h-1 bg-slate-500 rounded-full animate-ping" />
                            </span>
                          )}
                        </Paragraph>
                      </div>

                      <Divider className="border-slate-800/80 my-2" />

                      {/* Translated text */}
                      <div>
                        <div className="text-[10px] text-emerald-400 uppercase tracking-wider font-semibold mb-0.5 flex items-center gap-1">
                          <TranslationOutlined /> Bản dịch AI
                        </div>
                        <Paragraph
                          className={`!m-0 text-sm leading-relaxed font-medium ${
                            utt.isFinalTranslation
                              ? "text-emerald-400"
                              : "text-emerald-500/80 italic"
                          }`}
                        >
                          {utt.translatedText || (
                            <span className="text-slate-600 flex items-center gap-1.5 text-xs">
                              Đang chờ dịch
                              <span className="inline-flex gap-0.5">
                                <span className="w-1 h-1 bg-slate-600 rounded-full animate-bounce [animation-delay:-0.3s]" />
                                <span className="w-1 h-1 bg-slate-600 rounded-full animate-bounce [animation-delay:-0.15s]" />
                                <span className="w-1 h-1 bg-slate-600 rounded-full animate-bounce" />
                              </span>
                            </span>
                          )}
                        </Paragraph>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Section footer / status indicator */}
          <div className="bg-slate-900/40 px-6 py-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-500">
            <span>
              {isSpeaking ? (
                <span className="text-emerald-500 flex items-center gap-1.5 font-medium animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Đang ghi âm và truyền dữ liệu...
                </span>
              ) : isConnected ? (
                "Sẵn sàng nhận dữ liệu"
              ) : (
                "Chưa kết nối với máy chủ"
              )}
            </span>
            <span>Powered by VWA Translate Engine</span>
          </div>

        </section>
      </main>
    </div>
  );
}
