import { useRef, useState, useCallback, useEffect } from 'react';
import AgoraRTC, {
  IAgoraRTCClient,
  ILocalAudioTrack,
  ILocalVideoTrack,
  UID,
} from 'agora-rtc-sdk-ng';
import {
  DeepARBeautyPipeline,
  DEEPAR_LICENSE_KEY,
  type BeautyStateSnapshot,
} from '../services/deepArBeautyPipeline';
import { useBeautyStore, type ARStickerId } from '../stores/beautyStore';

// Suppress unneeded Agora SDK background log uploads and console spam
try {
  AgoraRTC.disableLogUpload();
  AgoraRTC.setLogLevel(2);
} catch {
  // Ignore in environments without window/RTC
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

export const userIdToAgoraUid = (userId: string): number => {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = ((hash << 5) - hash + userId.charCodeAt(i)) | 0;
  }
  return 2000000 + (Math.abs(hash) % 90000000);
};

/**
 * Selects the single primary camera device ID for the requested facing mode:
 * - 'user': Primary front selfie camera (Camera 1 / front).
 * - 'environment': Single 1x MAIN rear camera (Camera 0 / primary back).
 * Strictly excludes any secondary / auxiliary lenses (ultra-wide, macro, telephoto, depth, bokeh).
 */
export async function getOptimalCameraId(facingMode: 'user' | 'environment'): Promise<string | undefined> {
  try {
    let devices: any[] = [];
    if (typeof AgoraRTC !== 'undefined' && typeof AgoraRTC.getCameras === 'function') {
      devices = await AgoraRTC.getCameras().catch(() => []);
    }
    if ((!devices || devices.length === 0) && typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      devices = (await navigator.mediaDevices.enumerateDevices().catch(() => []))
        .filter((d) => d.kind === 'videoinput');
    }
    if (!devices || devices.length === 0) return undefined;

    const videoDevices = devices.filter((d: any) => !d.kind || d.kind === 'videoinput');
    if (videoDevices.length === 0) return undefined;

    if (facingMode === 'user') {
      // 1. Android Camera2 standard front camera is strictly camera2 1
      const cam1 = videoDevices.find((d) =>
        /camera2?\s*1\b/i.test(d.label || '') ||
        /(?:^|\D)1\s*,\s*facing\s*front/i.test(d.label || '') ||
        /front.*camera.*1\b/i.test(d.label || '')
      );
      if (cam1?.deviceId) return cam1.deviceId;

      // 2. Front / selfie / facetime label, strictly excluding back/rear and auxiliary sensors
      const frontDevices = videoDevices.filter((d) => {
        const lbl = (d.label || '').toLowerCase();
        return (
          (/front|user|facetime|selfie|forward/i.test(lbl) || /camera2?\s*1\b/i.test(lbl)) &&
          !/back|rear|environment|world/i.test(lbl) &&
          !/camera2?\s*[023456789]\b/i.test(lbl) &&
          !lbl.includes('ir') &&
          !lbl.includes('infrared') &&
          !lbl.includes('depth')
        );
      });
      if (frontDevices[0]?.deviceId) return frontDevices[0].deviceId;

      const anyFront = videoDevices.find((d) => /front|user|facetime|selfie/i.test(d.label || ''));
      if (anyFront?.deviceId) return anyFront.deviceId;

      return undefined;
    } else {
      // 1. Android Camera2 standard primary main rear camera is strictly camera2 0 (1x Main)
      const cam0 = videoDevices.find((d) =>
        /camera2?\s*0\b/i.test(d.label || '') ||
        /(?:^|\D)0\s*,\s*facing\s*back/i.test(d.label || '') ||
        /back.*camera.*0\b/i.test(d.label || '')
      );
      if (cam0?.deviceId) return cam0.deviceId;

      // 2. Strict back devices excluding ALL secondary/auxiliary lenses (tele, macro, depth, ultra-wide)
      const backDevices = videoDevices.filter((d) => {
        const lbl = (d.label || '').toLowerCase();
        const isBack = /back|rear|environment|world/i.test(lbl) || /camera2?\s*0\b/i.test(lbl);
        const isExcluded =
          /camera2?\s*[2-9]\b/i.test(lbl) ||
          /camera\s*[2-9]\b/i.test(lbl) ||
          /front|user|facetime|selfie/i.test(lbl) ||
          lbl.includes('tele') ||
          lbl.includes('macro') ||
          lbl.includes('depth') ||
          lbl.includes('ultra') ||
          lbl.includes('0.5') ||
          lbl.includes('0.6') ||
          lbl.includes('zoom') ||
          lbl.includes('wide-angle') ||
          lbl.includes('aux') ||
          lbl.includes('bokeh');
        return isBack && !isExcluded;
      });
      if (backDevices[0]?.deviceId) return backDevices[0].deviceId;

      // Fallback: any back device that does not mention secondary lens keywords
      const fallbackBack = videoDevices.find((d) => {
        const lbl = (d.label || '').toLowerCase();
        return (
          /back|rear|environment/i.test(lbl) &&
          !/camera2?\s*[2-9]\b/i.test(lbl) &&
          !lbl.includes('macro') &&
          !lbl.includes('tele') &&
          !lbl.includes('ultra') &&
          !lbl.includes('depth')
        );
      });
      if (fallbackBack?.deviceId) return fallbackBack.deviceId;

      return undefined;
    }
  } catch (err) {
    console.warn('[useAgora] getOptimalCameraId error:', err);
    return undefined;
  }
}

interface UseAgoraOptions {
  appId: string;
  channel: string;
  token: string;
  uid?: number;
  role: 'host' | 'audience';
  /** Host captures/publishes the camera only when true (false = audio-only room). */
  videoEnabled?: boolean;
  /** Whether microphone should be ON initially upon joining. Defaults to true for host, false for audience */
  initialMicOn?: boolean;
  /** Called when the RTC connection is lost (network drop). */
  onNetworkLost?: () => void;
  /** Called when the RTC connection recovers. */
  onNetworkRecover?: () => void;
  /** Socket instance to use for WebRTC fallback signaling when Agora is unavailable */
  socket?: any;
  /** Stream ID for WebRTC fallback signaling */
  streamId?: string;
}

let bgAudioKeepAliveEl: HTMLAudioElement | null = null;

const startBgAudioKeepAlive = () => {
  if (typeof window === 'undefined') return;
  try {
    if (!bgAudioKeepAliveEl) {
      bgAudioKeepAliveEl = document.createElement('audio');
      bgAudioKeepAliveEl.id = 'agora-bg-audio-keepalive';
      // Standard 1-second base64 silent WAV
      bgAudioKeepAliveEl.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      bgAudioKeepAliveEl.loop = true;
      bgAudioKeepAliveEl.volume = 0.01;
      bgAudioKeepAliveEl.setAttribute('playsinline', 'true');
      bgAudioKeepAliveEl.setAttribute('webkit-playsinline', 'true');
      bgAudioKeepAliveEl.style.position = 'fixed';
      bgAudioKeepAliveEl.style.width = '1px';
      bgAudioKeepAliveEl.style.height = '1px';
      bgAudioKeepAliveEl.style.opacity = '0.01';
      bgAudioKeepAliveEl.style.pointerEvents = 'none';
      bgAudioKeepAliveEl.style.zIndex = '-999';
      document.body.appendChild(bgAudioKeepAliveEl);
    }
    bgAudioKeepAliveEl.play().catch(() => {
      const unlock = () => {
        bgAudioKeepAliveEl?.play().catch(() => {});
        window.removeEventListener('click', unlock);
        window.removeEventListener('touchstart', unlock);
      };
      window.addEventListener('click', unlock, { once: true });
      window.addEventListener('touchstart', unlock, { once: true });
    });
  } catch (e) {
    console.warn('[useAgora] startBgAudioKeepAlive error:', e);
  }
};

const stopBgAudioKeepAlive = () => {
  if (typeof window === 'undefined') return;
  try {
    if (bgAudioKeepAliveEl) {
      bgAudioKeepAliveEl.pause();
      bgAudioKeepAliveEl.src = '';
      bgAudioKeepAliveEl.remove();
      bgAudioKeepAliveEl = null;
    }
  } catch (e) {}
};

export const useAgora = () => {
  const clientRef = useRef<IAgoraRTCClient | null>(null);
  const currentChannelRef = useRef<string | null>(null);
  const localVideoRef = useRef<ILocalVideoTrack | null>(null);
  const localAudioRef = useRef<ILocalAudioTrack | null>(null);

  // DeepAR / Face-only Beauty & AR Sticker pipeline refs
  const rawCameraStreamRef = useRef<MediaStream | null>(null);
  const beautyPipelineRef = useRef<DeepARBeautyPipeline | null>(null);
  const beautySettingsRef = useRef<BeautyStateSnapshot>({
    smoothness: 0,
    whitening: 0,
    sticker: 'none',
  });
  const attachingBeautyRef = useRef(false);

  // Fallback MediaStream and elements
  const fallbackStreamRef = useRef<MediaStream | null>(null);
  const cachedLocalStreamRef = useRef<MediaStream | null>(null);
  const fallbackVideoElRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoElRef = useRef<HTMLVideoElement | null>(null);

  // Fallback WebRTC P2P connections
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const viewerPeerRef = useRef<RTCPeerConnection | null>(null);
  const socketRef = useRef<any>(null);
  const streamIdRef = useRef<string | null>(null);
  const cleanupSignalingRef = useRef<(() => void) | null>(null);
  const cleanupVisibilityRef = useRef<(() => void) | null>(null);

  const cameraOnRef = useRef(false);
  const micOnRef = useRef(false);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const switchingCameraRef = useRef(false);
  const joiningRef = useRef(false);
  const togglingMicRef = useRef(false);
  const togglingCameraRef = useRef(false);
  const isLeavingRef = useRef(false);
  const networkLostRef = useRef(false);
  const joinedRoleRef = useRef<'host' | 'audience'>('audience');
  const videoTrackRestartCountRef = useRef(0);
  const playedLocalContainerRef = useRef<string | null>(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [remoteUsers, setRemoteUsers] = useState<UID[]>([]);
  const [remoteVideoVersion, setRemoteVideoVersion] = useState(0);
  const [localVideoVersion, setLocalVideoVersion] = useState(0);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState('');

  const stopBeautyPipeline = useCallback(async (stopRawTracks: boolean = true) => {
    if (beautyPipelineRef.current) {
      try {
        await beautyPipelineRef.current.destroy();
      } catch {}
      beautyPipelineRef.current = null;
    }
    if (stopRawTracks && rawCameraStreamRef.current) {
      rawCameraStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      rawCameraStreamRef.current = null;
    }
    useBeautyStore.getState().setEngineMode('idle');
  }, []);

  const createManagedLocalVideoTrack = useCallback(
    async (
      facing: 'user' | 'environment',
      encoderConfig: { width: number; height: number; frameRate: number }
    ): Promise<ILocalVideoTrack> => {
      const targetDeviceId = await getOptimalCameraId(facing);
      const store = useBeautyStore.getState();
      beautySettingsRef.current = {
        smoothness: store.smoothness,
        whitening: store.whitening,
        sticker: store.activeSticker,
      };
      const needsBeautyPipeline =
        store.smoothness > 0.001 || store.whitening > 0.001 || store.activeSticker !== 'none';

      if (needsBeautyPipeline && navigator.mediaDevices?.getUserMedia) {
        try {
          const rawStream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: targetDeviceId ? { ideal: targetDeviceId } : undefined,
              facingMode: facing,
              width: { ideal: encoderConfig.width },
              height: { ideal: encoderConfig.height },
              frameRate: { ideal: encoderConfig.frameRate },
            },
            audio: false,
          });
          rawCameraStreamRef.current = rawStream;

          const pipeline = new DeepARBeautyPipeline(DEEPAR_LICENSE_KEY);
          const processedTrack = await pipeline.start(rawStream, beautySettingsRef.current);
          beautyPipelineRef.current = pipeline;
          useBeautyStore.getState().setEngineMode(pipeline.getEngineMode());

          const customTrack = AgoraRTC.createCustomVideoTrack({
            mediaStreamTrack: processedTrack,
            optimizationMode: 'motion',
          });
          setLocalVideoVersion((v) => v + 1);
          return customTrack;
        } catch (pipeErr) {
          console.warn('[useAgora] DeepARBeautyPipeline startup failed, falling back to camera track:', pipeErr);
          await stopBeautyPipeline(true);
        }
      }

      const retryDelays = [250, 450, 750];
      for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        try {
          return await AgoraRTC.createCameraVideoTrack({
            facingMode: facing,
            cameraId: attempt < retryDelays.length ? targetDeviceId : undefined,
            encoderConfig,
            optimizationMode: 'motion',
          });
        } catch (camErr: any) {
          const msg = String(camErr?.message || camErr?.code || camErr || '');
          const isDeviceBusy =
            /NOT_READABLE|NotReadableError|Device in use|TrackStartError/i.test(msg);
          if (!isDeviceBusy || attempt >= retryDelays.length) {
            throw camErr;
          }
          console.warn(
            `[useAgora] Camera busy (${msg}), retrying in ${retryDelays[attempt]}ms (attempt ${attempt + 1}/${retryDelays.length})`
          );
          await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        }
      }
      throw new Error('Failed to acquire camera video track');
    },
    [stopBeautyPipeline]
  );

  const playRemoteVideoTrack = useCallback((remoteUser: any, hostContainerId: string = 'agora-video-area') => {
    if (!remoteUser?.videoTrack) return;
    const numericUid = Number(remoteUser.uid);

    // Co-speaker guest video (>= 2000000 per stream.service.ts UID partitioning) renders inside their square seat tile
    if (Number.isFinite(numericUid) && numericUid >= 2000000) {
      const tryMountSeat = (attempt: number) => {
        const seatEl = document.getElementById(`speaker-video-uid-${numericUid}`);
        if (seatEl && remoteUser.videoTrack) {
          const existingVid = seatEl.querySelector('video') as HTMLVideoElement | null;
          if (!remoteUser.videoTrack.isPlaying || !existingVid || !existingVid.isConnected) {
            try {
              remoteUser.videoTrack.play(seatEl, { fit: 'cover' });
            } catch {}
          }
          return;
        }
        if (attempt === 0) {
          setTimeout(() => tryMountSeat(1), 350);
          setTimeout(() => tryMountSeat(2), 900);
        }
      };
      tryMountSeat(0);
      return;
    }

    // Main host video renders inside the full-screen video area
    const tryMountHostVideo = (attempt: number) => {
      const videoArea = document.getElementById(hostContainerId);
      if (!videoArea) {
        if (attempt < 15) {
          setTimeout(() => tryMountHostVideo(attempt + 1), 200);
        }
        return;
      }
      let container = document.getElementById(`remote-container-${remoteUser.uid}`);
      if (!container) {
        container = document.createElement('div');
        container.id = `remote-container-${remoteUser.uid}`;
        container.className = 'absolute inset-0 w-full h-full z-0 overflow-hidden';
        videoArea.appendChild(container);
      } else if (container.parentElement !== videoArea) {
        videoArea.appendChild(container);
      }

      const existingVid = container.querySelector('video') as HTMLVideoElement | null;
      const needsPlay =
        !remoteUser.videoTrack.isPlaying ||
        !existingVid ||
        !existingVid.isConnected ||
        existingVid.readyState === 0;
      if (needsPlay) {
        try {
          remoteUser.videoTrack.play(container, { fit: 'cover' });
          setTimeout(() => {
            const vid = container?.querySelector('video') as HTMLVideoElement | null;
            if (vid) {
              vid.muted = true;
              vid.playsInline = true;
              if (vid.paused) {
                vid.play().catch(() => {});
              }
            }
          }, 250);
        } catch (err) {
          console.warn('[useAgora] playRemoteVideoTrack error:', err);
        }
      } else if (existingVid.paused) {
        existingVid.muted = true;
        existingVid.playsInline = true;
        existingVid.play().catch(() => {
          try {
            remoteUser.videoTrack.play(container, { fit: 'cover' });
          } catch {}
        });
      }
    };
    tryMountHostVideo(0);
  }, []);

  // Setup WebRTC P2P fallback for host and viewers
  const setupFallbackP2P = (role: 'host' | 'audience', socket: any, streamId: string) => {
    if (!socket || !streamId) return;
    socketRef.current = socket;
    streamIdRef.current = streamId;

    if (cleanupSignalingRef.current) {
      cleanupSignalingRef.current();
      cleanupSignalingRef.current = null;
    }

    if (role === 'host') {
      // Host side signaling handlers
      const onPeerJoined = async ({ peerSocketId }: { peerSocketId: string }) => {
        if (!peerSocketId || !fallbackStreamRef.current) return;
        try {
          // Close existing connection to this peer if any
          const existingPc = peerConnectionsRef.current.get(peerSocketId);
          if (existingPc) existingPc.close();

          const pc = new RTCPeerConnection(RTC_CONFIG);
          peerConnectionsRef.current.set(peerSocketId, pc);

          fallbackStreamRef.current.getTracks().forEach((track) => {
            pc.addTrack(track, fallbackStreamRef.current!);
          });

          pc.onicecandidate = (event) => {
            if (event.candidate && socketRef.current) {
              socketRef.current.emit('stream:signal:candidate', {
                toSocketId: peerSocketId,
                candidate: event.candidate,
              });
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit('stream:signal:offer', {
            toSocketId: peerSocketId,
            offer,
          });
        } catch (e) {
          console.warn('[useAgora] Failed to create WebRTC offer for viewer:', e);
        }
      };

      const onSignalAnswer = async ({ fromSocketId, answer }: { fromSocketId: string; answer: any }) => {
        const pc = peerConnectionsRef.current.get(fromSocketId);
        if (pc && answer) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
          } catch (e) {
            console.warn('[useAgora] Failed to set remote description from viewer:', e);
          }
        }
      };

      const onSignalCandidate = async ({ fromSocketId, candidate }: { fromSocketId: string; candidate: any }) => {
        const pc = peerConnectionsRef.current.get(fromSocketId);
        if (pc && candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (e) {
            console.warn('[useAgora] Failed to add ICE candidate from viewer:', e);
          }
        }
      };

      socket.on('stream:signal:peer-joined', onPeerJoined);
      socket.on('stream:signal:answer', onSignalAnswer);
      socket.on('stream:signal:candidate', onSignalCandidate);

      cleanupSignalingRef.current = () => {
        socket.off('stream:signal:peer-joined', onPeerJoined);
        socket.off('stream:signal:answer', onSignalAnswer);
        socket.off('stream:signal:candidate', onSignalCandidate);
      };
    } else {
      // Audience / Viewer side signaling handlers
      const onSignalOffer = async ({ fromSocketId, offer }: { fromSocketId: string; offer: any }) => {
        if (!offer) return;
        try {
          if (viewerPeerRef.current) {
            viewerPeerRef.current.close();
            viewerPeerRef.current = null;
          }

          const pc = new RTCPeerConnection(RTC_CONFIG);
          viewerPeerRef.current = pc;

          pc.ontrack = (event) => {
            const remoteStream = event.streams[0] || new MediaStream([event.track]);
            const container = document.getElementById('agora-video-area');
            if (container) {
              if (!remoteVideoElRef.current) {
                const videoEl = document.createElement('video');
                videoEl.autoplay = true;
                videoEl.playsInline = true;
                videoEl.style.width = '100%';
                videoEl.style.height = '100%';
                videoEl.style.objectFit = 'cover';
                videoEl.srcObject = remoteStream;
                container.appendChild(videoEl);
                remoteVideoElRef.current = videoEl;
              } else {
                remoteVideoElRef.current.srcObject = remoteStream;
                if (remoteVideoElRef.current.parentElement !== container) {
                  container.appendChild(remoteVideoElRef.current);
                }
              }
              remoteVideoElRef.current.play().catch(() => {
                if (remoteVideoElRef.current) {
                  remoteVideoElRef.current.muted = true;
                  remoteVideoElRef.current.play().catch(() => {});
                }
              });
            }
          };

          pc.onicecandidate = (event) => {
            if (event.candidate && socketRef.current) {
              socketRef.current.emit('stream:signal:candidate', {
                toSocketId: fromSocketId,
                candidate: event.candidate,
              });
            }
          };

          await pc.setRemoteDescription(new RTCSessionDescription(offer));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('stream:signal:answer', {
            toSocketId: fromSocketId,
            answer,
          });
        } catch (e) {
          console.warn('[useAgora] Failed to handle WebRTC offer as viewer:', e);
        }
      };

      const onSignalCandidate = async ({ candidate }: { fromSocketId: string; candidate: any }) => {
        if (viewerPeerRef.current && candidate) {
          try {
            await viewerPeerRef.current.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (e) {
            console.warn('[useAgora] Failed to add ICE candidate on viewer:', e);
          }
        }
      };

      socket.on('stream:signal:offer', onSignalOffer);
      socket.on('stream:signal:candidate', onSignalCandidate);

      // Request the stream from the host now
      socket.emit('stream:signal:request-stream', { streamId });

      cleanupSignalingRef.current = () => {
        socket.off('stream:signal:offer', onSignalOffer);
        socket.off('stream:signal:candidate', onSignalCandidate);
      };
    }
  };

  // Helper to initialize local browser camera/mic when Agora is offline or lacks credentials
  const initLocalMediaFallback = async (
    videoEnabled: boolean,
    role: 'host' | 'audience',
    socket?: any,
    streamId?: string,
    shouldMicOn: boolean = false
  ) => {
    if (role === 'host' || shouldMicOn) {
      try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          facingModeRef.current = 'user';
          setFacingMode('user');

          const targetDeviceId = await getOptimalCameraId('user');
          const stream = await navigator.mediaDevices.getUserMedia({
            video: (role === 'host' && videoEnabled) ? {
              deviceId: targetDeviceId ? { ideal: targetDeviceId } : undefined,
              facingMode: 'user',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            } : false,
            audio: shouldMicOn ? {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            } : false,
          });
          fallbackStreamRef.current = stream;
          cameraOnRef.current = (role === 'host' && videoEnabled);
          micOnRef.current = shouldMicOn;
          setCameraOn(cameraOnRef.current);
          setMicOn(shouldMicOn);
        }
      } catch (mediaErr: any) {
        console.warn('[useAgora] Fallback media capture failed or denied:', mediaErr?.message);
      }
    } else {
      cameraOnRef.current = false;
      micOnRef.current = false;
      setCameraOn(false);
      setMicOn(false);
    }

    if (socket && streamId) {
      setupFallbackP2P(role, socket, streamId);
    }

    setJoined(true);
    startBgAudioKeepAlive();
  };

  const joinChannel = useCallback(
    async ({
      appId,
      channel,
      token,
      uid,
      role,
      videoEnabled = true,
      initialMicOn,
      onNetworkLost,
      onNetworkRecover,
      socket,
      streamId,
    }: UseAgoraOptions) => {
      if (joiningRef.current) return;

      // If already connected to this channel with an active Agora client, preserve session and avoid restarting tracks/mic
      if (clientRef.current && currentChannelRef.current === channel) {
        console.log('[useAgora] Already connected to channel:', channel, '- preserving active audio/mic session');
        return clientRef.current;
      }

      const shouldMicOn = initialMicOn !== undefined ? initialMicOn : (role === 'host');

      if (clientRef.current) {
        try {
          await clientRef.current.leave();
        } catch {}
        clientRef.current = null;
      }

      // If no valid Agora App ID is provided or in dev placeholder, gracefully fallback to local WebRTC
      if (!appId || appId === '89383e4dfc4a43a4954a30fa9984b4f6' || appId.trim() === '') {
        console.warn('[useAgora] No valid Agora App ID provided. Using browser WebRTC live relay mode.');
        await initLocalMediaFallback(videoEnabled, role, socket, streamId, shouldMicOn);
        return null;
      }

      joiningRef.current = true;
      isLeavingRef.current = false;
      networkLostRef.current = false;
      joinedRoleRef.current = role;
      setError('');
      const client = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
      clientRef.current = client;

      // Set initial Agora client role: if host or shouldMicOn is true, 'host', otherwise 'audience'
      const initialClientRole = (role === 'host' || shouldMicOn) ? 'host' : 'audience';
      await client.setClientRole(initialClientRole);

      // Handle browser audio autoplay policies
      if (typeof window !== 'undefined') {
        const unlockAudio = () => {
          if (clientRef.current) {
            clientRef.current.remoteUsers.forEach((remoteUser) => {
              if (remoteUser.audioTrack && !remoteUser.audioTrack.isPlaying) {
                remoteUser.audioTrack.play();
              }
            });
          }
          window.removeEventListener('click', unlockAudio);
          window.removeEventListener('touchstart', unlockAudio);
        };
        window.addEventListener('click', unlockAudio, { once: true });
        window.addEventListener('touchstart', unlockAudio, { once: true });

        // Guard audio playback and microphone capture when screen turns off or locks
        const handleScreenVisibility = () => {
          if (clientRef.current) {
            clientRef.current.remoteUsers.forEach((remoteUser) => {
              if (remoteUser.audioTrack && !remoteUser.audioTrack.isPlaying) {
                try {
                  remoteUser.audioTrack.play();
                } catch {}
              }
            });
          }
          if (localAudioRef.current && micOnRef.current) {
            try {
              localAudioRef.current.setEnabled(true);
              if (typeof (localAudioRef.current as any).setMuted === 'function') {
                (localAudioRef.current as any).setMuted(false);
              }
            } catch {}
          }
          try {
            const audioCtx = (AgoraRTC as any)?.audioContext;
            if (audioCtx && audioCtx.state === 'suspended') {
              audioCtx.resume?.();
            }
          } catch {}
          try {
            const bridge = (window as any).NevoNativeBridge;
            if (typeof bridge?.routeAudioToSpeaker === 'function') {
              bridge.routeAudioToSpeaker();
            }
          } catch {}
        };

        let visibilityTimers: ReturnType<typeof setTimeout>[] = [];
        let wasHidden = false;
        const recoverVideoOnResume = async () => {
          if (localVideoRef.current && cameraOnRef.current) {
            try {
              const track = localVideoRef.current.getMediaStreamTrack?.();
              const isEnded = !track || track.readyState === 'ended';
              if (isEnded || wasHidden) {
                console.log('[CAM-DEBUG] recoverVideoOnResume toggling setEnabled(false->true):', {
                  ts: Date.now(),
                  isEnded,
                  wasHidden,
                });
                await localVideoRef.current.setEnabled(false).catch(() => {});
                await localVideoRef.current.setEnabled(true).catch(() => {});
                const localTarget =
                  (playedLocalContainerRef.current && document.getElementById(playedLocalContainerRef.current))
                    ? playedLocalContainerRef.current
                    : (joinedRoleRef.current === 'host'
                      ? 'agora-video-area'
                      : (playedLocalContainerRef.current || ''));
                const videoArea = localTarget ? document.getElementById(localTarget) : null;
                if (videoArea) {
                  localVideoRef.current.play(videoArea, { fit: 'cover' });
                }
              }
            } catch (camErr) {
              console.warn('[useAgora] Camera resume error:', camErr);
            }
          }
          if (clientRef.current) {
            clientRef.current.remoteUsers.forEach((remoteUser) => {
              if (remoteUser.videoTrack) {
                playRemoteVideoTrack(remoteUser, 'agora-video-area');
              }
            });
          }
          wasHidden = false;
        };

        const onVisibilityOrFocus = (evt?: Event) => {
          console.log('[CAM-DEBUG] visibility/app event:', {
            ts: Date.now(),
            type: evt?.type || 'unknown',
            visibilityState: document.visibilityState,
            cameraOn: cameraOnRef.current,
          });
          handleScreenVisibility();
          if (document.visibilityState === 'hidden') {
            wasHidden = true;
            visibilityTimers.forEach(clearTimeout);
            visibilityTimers = [
              setTimeout(handleScreenVisibility, 250),
              setTimeout(handleScreenVisibility, 800),
              setTimeout(handleScreenVisibility, 2000),
            ];
          } else if (document.visibilityState === 'visible' && wasHidden) {
            setTimeout(() => {
              recoverVideoOnResume();
            }, 200);
          }
        };

        document.addEventListener('visibilitychange', onVisibilityOrFocus);
        window.addEventListener('focus', onVisibilityOrFocus);
        window.addEventListener('pageshow', onVisibilityOrFocus);

        cleanupVisibilityRef.current = () => {
          visibilityTimers.forEach(clearTimeout);
          document.removeEventListener('visibilitychange', onVisibilityOrFocus);
          window.removeEventListener('focus', onVisibilityOrFocus);
          window.removeEventListener('pageshow', onVisibilityOrFocus);
        };
      }

      client.on('connection-state-change', (cur, prev) => {
        if (isLeavingRef.current) return;
        if (cur === 'DISCONNECTED' && prev !== 'DISCONNECTED') {
          if (!networkLostRef.current) {
            networkLostRef.current = true;
            setError('Connection lost — reconnecting…');
            onNetworkLost?.();
          }
        } else if (cur === 'CONNECTED') {
          if (networkLostRef.current) {
            networkLostRef.current = false;
            setError('');
            onNetworkRecover?.();
          }
        }
      });

      // Remote user published
      client.on('user-published', async (user, mediaType) => {
        try {
          await client.subscribe(user, mediaType);
          if (mediaType === 'video') {
            playRemoteVideoTrack(user, 'agora-video-area');
            setRemoteVideoVersion((v) => v + 1);
          }
          if (mediaType === 'audio') {
            try {
              user.audioTrack?.play();
              // Route native audio output to Speaker / Headphone (prevent Android routing to earpiece)
              try {
                const bridge = (window as any).NevoNativeBridge;
                if (typeof bridge?.routeAudioToSpeaker === 'function') {
                  bridge.routeAudioToSpeaker();
                }
              } catch {}
            } catch (playErr) {
              console.warn('[useAgora] Audio autoplay failed for remote user:', user.uid, playErr);
            }
          }
          setRemoteUsers((prev) => (prev.includes(user.uid) ? prev : [...prev, user.uid]));
        } catch (e) {
          console.warn('live subscribe/play error:', e);
        }
      });

      client.on('user-unpublished', (user, mediaType) => {
        if (!mediaType || mediaType === 'video') {
          document.getElementById(`remote-container-${user.uid}`)?.remove();
          const seatEl = document.getElementById(`speaker-video-uid-${user.uid}`);
          if (seatEl) seatEl.innerHTML = '';
          setRemoteVideoVersion((v) => v + 1);
        }
        if (!user.hasAudio && !user.hasVideo) {
          setRemoteUsers((prev) => prev.filter((id) => id !== user.uid));
        }
      });

      client.on('user-left', (user) => {
        setRemoteUsers((prev) => prev.filter((id) => id !== user.uid));
        document.getElementById(`remote-container-${user.uid}`)?.remove();
        const seatEl = document.getElementById(`speaker-video-uid-${user.uid}`);
        if (seatEl) seatEl.innerHTML = '';
        setRemoteVideoVersion((v) => v + 1);
      });

      try {
        await client.join(appId, channel, token, uid ?? 0);

        // Ensure any already-published remote users in the channel are subscribed and played immediately
        for (const ru of client.remoteUsers) {
          if (ru.hasVideo && !ru.videoTrack) {
            client
              .subscribe(ru, 'video')
              .then(() => playRemoteVideoTrack(ru, 'agora-video-area'))
              .catch(() => {});
          } else if (ru.videoTrack) {
            playRemoteVideoTrack(ru, 'agora-video-area');
          }
          if (ru.hasAudio && !ru.audioTrack) {
            client
              .subscribe(ru, 'audio')
              .then(() => {
                try {
                  ru.audioTrack?.play();
                } catch {}
              })
              .catch(() => {});
          }
        }

        if (role === 'host' && videoEnabled) {
          facingModeRef.current = 'user';
          setFacingMode('user');
          videoTrackRestartCountRef.current = 0;

          console.log('[CAM-DEBUG] createManagedLocalVideoTrack starting:', { ts: Date.now(), channel });
          const videoTrack = await createManagedLocalVideoTrack('user', { width: 640, height: 480, frameRate: 30 });
          localVideoRef.current = videoTrack;
          cameraOnRef.current = true;
          setCameraOn(true);
          console.log('[CAM-DEBUG] createManagedLocalVideoTrack created:', { ts: Date.now(), trackId: videoTrack.getTrackId?.() });

          // Handle unexpected hardware track termination cleanly with a strict max of 3 retries
          videoTrack.on('track-ended', async () => {
            console.warn('[CAM-DEBUG] local video track-ended:', {
              ts: Date.now(),
              isLeaving: isLeavingRef.current,
              cameraOn: cameraOnRef.current,
              restartCount: videoTrackRestartCountRef.current,
            });
            if (isLeavingRef.current || !cameraOnRef.current || !clientRef.current) return;
            if (videoTrackRestartCountRef.current >= 3) {
              console.error('[CAM-DEBUG] track-ended max retries (3) reached — stopping recovery');
              return;
            }
            videoTrackRestartCountRef.current += 1;
            try {
              const oldTrack = localVideoRef.current;
              if (oldTrack && clientRef.current.localTracks.includes(oldTrack)) {
                await clientRef.current.unpublish([oldTrack]).catch(() => {});
              }
              try {
                oldTrack?.stop();
                oldTrack?.close();
              } catch {}
              await stopBeautyPipeline(true);
              const recoveredTrack = await createManagedLocalVideoTrack(facingModeRef.current, {
                width: 640,
                height: 480,
                frameRate: 30,
              });
              if (isLeavingRef.current || !clientRef.current) {
                recoveredTrack.stop();
                recoveredTrack.close();
                return;
              }
              localVideoRef.current = recoveredTrack;
              await clientRef.current.publish([recoveredTrack]);
              const containerId = playedLocalContainerRef.current || 'agora-video-area';
              if (document.getElementById(containerId)) {
                recoveredTrack.play(containerId);
              }
              console.log('[CAM-DEBUG] local video track recovered:', { ts: Date.now(), attempt: videoTrackRestartCountRef.current });
            } catch (recErr) {
              console.warn('[CAM-DEBUG] local video track recovery failed:', recErr);
            }
          });
        } else {
          localVideoRef.current = null;
          cameraOnRef.current = false;
          setCameraOn(false);
        }

        if (shouldMicOn) {
          const audioTrack = await AgoraRTC.createMicrophoneAudioTrack({
            AEC: true,
            ANS: true,
            AGC: true,
          });
          localAudioRef.current = audioTrack;
          micOnRef.current = true;
          setMicOn(true);

          await audioTrack.setEnabled(true);
          const tracksToPublish: any[] = [];
          if (localVideoRef.current) tracksToPublish.push(localVideoRef.current);
          if (audioTrack) tracksToPublish.push(audioTrack);
          if (tracksToPublish.length > 0) {
            console.log('[CAM-DEBUG] client.publish initial tracks:', { ts: Date.now(), count: tracksToPublish.length });
            await client.publish(tracksToPublish);
          }
        } else {
          // Off by default
          localAudioRef.current = null;
          micOnRef.current = false;
          setMicOn(false);

          if (localVideoRef.current) {
            console.log('[CAM-DEBUG] client.publish video track:', { ts: Date.now() });
            await client.publish([localVideoRef.current]);
          }
        }

        setJoined(true);
        currentChannelRef.current = channel;
        startBgAudioKeepAlive();
        // Start native live audio mode to route audio to Speaker / Headphone
        try {
          const bridge = (window as any).NevoNativeBridge;
          if (typeof bridge?.startLiveAudio === 'function') {
            bridge.startLiveAudio();
          }
        } catch {}
        return client;
      } catch (err: any) {
        console.warn('[useAgora] Agora RTC gateway connection failed:', err?.message || err);
        try {
          await client.leave();
        } catch {}
        if (clientRef.current === client) clientRef.current = null;

        // Auto-fallback so live session stays usable with WebRTC
        await initLocalMediaFallback(videoEnabled, role, socket, streamId, shouldMicOn);
        return null;
      } finally {
        joiningRef.current = false;
      }
    },
    []
  );

  // Play local video into the container ONCE per track/container (skip if already actively playing there)
  const playLocalVideo = useCallback((containerId: string) => {
    const tryPlay = (attempt: number) => {
      // 1. If Agora native track is available
      if (localVideoRef.current) {
        const container = document.getElementById(containerId);
        const existingVid = container?.querySelector('video.agora_video_player, .agora_video_player video') as HTMLVideoElement | null;
        if (
          localVideoRef.current.isPlaying &&
          playedLocalContainerRef.current === containerId &&
          existingVid &&
          existingVid.isConnected &&
          !existingVid.paused
        ) {
          return;
        }
        try {
          console.log('[CAM-DEBUG] playLocalVideo calling track.play():', { ts: Date.now(), containerId, attempt });
          localVideoRef.current.play(containerId);
          playedLocalContainerRef.current = containerId;
          return;
        } catch (e) {
          console.warn(`[CAM-DEBUG] playLocalVideo attempt ${attempt + 1} failed:`, e);
        }
      }

      // 2. If fallback MediaStream is available (WebRTC local camera)
      if (fallbackStreamRef.current) {
        const container = document.getElementById(containerId);
        if (container) {
          if (!fallbackVideoElRef.current) {
            const videoEl = document.createElement('video');
            videoEl.autoplay = true;
            videoEl.muted = true;
            videoEl.playsInline = true;
            videoEl.style.width = '100%';
            videoEl.style.height = '100%';
            videoEl.style.objectFit = 'cover';
            videoEl.srcObject = fallbackStreamRef.current;
            container.appendChild(videoEl);
            fallbackVideoElRef.current = videoEl;
          } else if (fallbackVideoElRef.current.parentElement !== container) {
            container.appendChild(fallbackVideoElRef.current);
          }
          return;
        }
      }

      if (attempt < 5) {
        setTimeout(() => tryPlay(attempt + 1), 300 * (attempt + 1));
      }
    };
    tryPlay(0);
  }, []);

  const toggleCamera = useCallback(async (desiredState?: boolean, targetContainerId?: string, releaseOnOff: boolean = false): Promise<boolean> => {
    if (togglingCameraRef.current) return cameraOnRef.current;
    togglingCameraRef.current = true;

    try {
      const next = typeof desiredState === 'boolean' ? desiredState : !cameraOnRef.current;
      console.log('[CAM-DEBUG] toggleCamera called:', { ts: Date.now(), prev: cameraOnRef.current, next, targetContainerId });

      if (next) {
        if (clientRef.current) {
          try {
            await clientRef.current.setClientRole('host');
          } catch (roleErr) {
            console.warn('[useAgora] setClientRole error in toggleCamera:', roleErr);
          }

          const isTrackEnded =
            !localVideoRef.current ||
            (localVideoRef.current as any)._mediaStreamTrack?.readyState === 'ended' ||
            (localVideoRef.current as any).getMediaStreamTrack?.()?.readyState === 'ended';

          if (isTrackEnded) {
            if (localVideoRef.current) {
              try {
                localVideoRef.current.stop();
                localVideoRef.current.close();
              } catch {}
            }
            const videoTrack = await createManagedLocalVideoTrack(
              facingModeRef.current,
              joinedRoleRef.current === 'host'
                ? { width: 640, height: 480, frameRate: 30 }
                : { width: 320, height: 320, frameRate: 24 }
            );
            localVideoRef.current = videoTrack;
          }

          if (localVideoRef.current) {
            await localVideoRef.current.setEnabled(true);
            if (!clientRef.current.localTracks.includes(localVideoRef.current)) {
              await clientRef.current.publish([localVideoRef.current]);
            }
            const destId =
              targetContainerId ||
              (joinedRoleRef.current === 'host' ? 'agora-video-area' : playedLocalContainerRef.current);
            if (destId) {
              playedLocalContainerRef.current = destId;
              const playIntoDest = () => {
                const el = document.getElementById(destId);
                if (el && localVideoRef.current) {
                  try {
                    localVideoRef.current.play(el, { fit: 'cover' });
                  } catch {}
                }
              };
              playIntoDest();
              setTimeout(playIntoDest, 150);
              setTimeout(playIntoDest, 400);
            }
          }
        }

        if (fallbackStreamRef.current) {
          fallbackStreamRef.current.getVideoTracks().forEach((track) => {
            track.enabled = true;
          });
        }

        cameraOnRef.current = true;
        setCameraOn(true);
        return true;
      } else {
        if (localVideoRef.current) {
          try {
            await localVideoRef.current.setEnabled(false);
          } catch (e) {
            console.warn('[CAM-DEBUG] live camera disable error:', e);
          }

          if (joinedRoleRef.current !== 'host' || releaseOnOff) {
            if (clientRef.current) {
              try {
                if (clientRef.current.localTracks.includes(localVideoRef.current)) {
                  await clientRef.current.unpublish([localVideoRef.current]);
                }
              } catch {}
              if (!micOnRef.current) {
                try {
                  await clientRef.current.setClientRole('audience');
                } catch {}
              }
            }
            try {
              localVideoRef.current.stop();
              localVideoRef.current.close();
            } catch {}
            localVideoRef.current = null;
            playedLocalContainerRef.current = null;
            await stopBeautyPipeline(true);
          }
        }

        if (fallbackStreamRef.current) {
          fallbackStreamRef.current.getVideoTracks().forEach((track) => {
            track.enabled = false;
          });
        }

        cameraOnRef.current = false;
        setCameraOn(false);
        return false;
      }
    } catch (err: any) {
      console.error('[useAgora] Camera toggle failed:', err);
      cameraOnRef.current = false;
      setCameraOn(false);
      return false;
    } finally {
      togglingCameraRef.current = false;
    }
  }, []);

  const toggleMic = useCallback(async (desiredState?: boolean): Promise<boolean> => {
    if (togglingMicRef.current) return micOnRef.current;
    togglingMicRef.current = true;

    try {
      const next = typeof desiredState === 'boolean' ? desiredState : !micOnRef.current;

      if (next) {
        // Turning mic ON
        // 1. If Agora client active
        if (clientRef.current) {
          try {
            await clientRef.current.setClientRole('host');
          } catch (roleErr) {
            console.warn('[useAgora] setClientRole error:', roleErr);
          }

          const isTrackEnded =
            !localAudioRef.current ||
            (localAudioRef.current as any)._mediaStreamTrack?.readyState === 'ended' ||
            (localAudioRef.current as any).getMediaStreamTrack?.()?.readyState === 'ended';

          if (isTrackEnded) {
            if (localAudioRef.current) {
              try {
                localAudioRef.current.stop();
                localAudioRef.current.close();
              } catch {}
            }
            const audioTrack = await AgoraRTC.createMicrophoneAudioTrack({
              AEC: true,
              ANS: true,
              AGC: true,
            });
            localAudioRef.current = audioTrack;
            await audioTrack.setEnabled(true);
            if (typeof (audioTrack as any).setMuted === 'function') {
              await (audioTrack as any).setMuted(false);
            }
            await clientRef.current.publish([audioTrack]);
          } else {
            // Crucial: ALWAYS enable track BEFORE calling client.publish to prevent Agora TRACK_IS_DISABLED error!
            await localAudioRef.current.setEnabled(true);
            if (typeof (localAudioRef.current as any).setMuted === 'function') {
              await (localAudioRef.current as any).setMuted(false);
            }
            const isPublished = clientRef.current.localTracks.includes(localAudioRef.current);
            if (!isPublished) {
              try {
                await clientRef.current.publish([localAudioRef.current]);
              } catch (pubErr) {
                console.warn('[useAgora] publish existing track failed, recreating audio track:', pubErr);
                try {
                  localAudioRef.current.stop();
                  localAudioRef.current.close();
                } catch {}
                const freshTrack = await AgoraRTC.createMicrophoneAudioTrack({
                  AEC: true,
                  ANS: true,
                  AGC: true,
                });
                localAudioRef.current = freshTrack;
                await freshTrack.setEnabled(true);
                await clientRef.current.publish([freshTrack]);
              }
            }
          }
        }

        // 2. Fallback stream handling
        if (fallbackStreamRef.current) {
          const existingAudio = fallbackStreamRef.current.getAudioTracks()[0];
          if (existingAudio) {
            existingAudio.enabled = true;
          } else if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            const micStream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            });
            const newAudioTrack = micStream.getAudioTracks()[0];
            if (newAudioTrack) {
              fallbackStreamRef.current.addTrack(newAudioTrack);
              peerConnectionsRef.current.forEach((pc) => {
                pc.addTrack(newAudioTrack, fallbackStreamRef.current!);
              });
            }
          }
        } else if (!clientRef.current && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          try {
            const micStream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
            });
            fallbackStreamRef.current = micStream;
          } catch (e) {
            console.warn('[useAgora] Failed to get user media for mic:', e);
          }
        }

        micOnRef.current = true;
        setMicOn(true);
        setError('');
        return true;
      } else {
        // Turning mic OFF
        if (localAudioRef.current) {
          try {
            await localAudioRef.current.setEnabled(false);
            if (typeof (localAudioRef.current as any).setMuted === 'function') {
              await (localAudioRef.current as any).setMuted(true);
            }
          } catch (e) {
            console.warn('live mic disable error:', e);
          }
        }

        if (clientRef.current) {
          try {
            if (localAudioRef.current && clientRef.current.localTracks.includes(localAudioRef.current)) {
              await clientRef.current.unpublish([localAudioRef.current]);
            }
            if (joinedRoleRef.current !== 'host' && !cameraOnRef.current) {
              await clientRef.current.setClientRole('audience');
            }
          } catch (roleErr) {
            console.warn('[useAgora] setClientRole audience error:', roleErr);
          }
        }

        if (fallbackStreamRef.current) {
          fallbackStreamRef.current.getAudioTracks().forEach((track) => {
            track.enabled = false;
          });
        }

        micOnRef.current = false;
        setMicOn(false);
        return false;
      }
    } catch (err: any) {
      console.error('[useAgora] Mic toggle failed:', err);
      micOnRef.current = false;
      setMicOn(false);
      const isPermErr = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.code === 'PERMISSION_DENIED';
      const errMsg = isPermErr
        ? 'Microphone permission denied. Please allow microphone access in your browser settings.'
        : 'Failed to access microphone. Please check your audio device.';
      setError(errMsg);
      return false;
    } finally {
      togglingMicRef.current = false;
    }
  }, []);

  const switchCamera = useCallback(async () => {
    if (switchingCameraRef.current) return;
    switchingCameraRef.current = true;

    try {
      const currentMode = facingModeRef.current;
      const targetFacing: 'user' | 'environment' = currentMode === 'user' ? 'environment' : 'user';

      console.log(`[useAgora] switchCamera started: ${currentMode} -> ${targetFacing}`);

      const targetDeviceId = await getOptimalCameraId(targetFacing);

      // Acquire the new camera MediaStreamTrack using getUserMedia
      let newStream: MediaStream | null = null;
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        try {
          newStream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: targetDeviceId ? { exact: targetDeviceId } : undefined,
              facingMode: targetFacing,
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          try {
            newStream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: targetFacing,
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            });
          } catch (e1) {
            console.warn('[useAgora] getUserMedia with targetFacing failed, attempting sensor release:', e1);
            // Some Android devices cannot open camera 2 while camera 1 is capturing.
            // Release current media stream track if available
            try {
              const oldVt = (localVideoRef.current as any)?._mediaStreamTrack ||
                            (localVideoRef.current as any)?.getMediaStreamTrack?.();
              if (oldVt) oldVt.stop();
            } catch {}
            await new Promise((r) => setTimeout(r, 80));
            newStream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: targetFacing,
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            });
          }
        }
      }

      const newMediaTrack = newStream?.getVideoTracks()?.[0];
      if (!newMediaTrack) {
        console.warn('[useAgora] Could not acquire new video track for', targetFacing);
        return;
      }

      // 0. If DeepAR / Beauty pipeline is active, feed the new raw camera stream directly into it
      if (beautyPipelineRef.current && newStream) {
        try {
          if (rawCameraStreamRef.current) {
            rawCameraStreamRef.current.getTracks().forEach((t) => {
              try {
                t.stop();
              } catch {}
            });
          }
          rawCameraStreamRef.current = newStream;
          await beautyPipelineRef.current.updateInputStream(newStream);
          facingModeRef.current = targetFacing;
          setFacingMode(targetFacing);
          console.log(`[useAgora] Beauty pipeline switched camera cleanly: now ${targetFacing}`);
          return;
        } catch (pipeSwitchErr) {
          console.warn('[useAgora] Beauty pipeline camera switch failed, falling back:', pipeSwitchErr);
        }
      }

      // 1. Agora camera track: seamlessly replace underlying WebRTC track in-place!
      // This avoids unpublishing, re-publishing, destroying DOM video elements, and black screen / jumping!
      if (localVideoRef.current) {
        try {
          if (typeof (localVideoRef.current as any).replaceTrack === 'function') {
            await (localVideoRef.current as any).replaceTrack(newMediaTrack, true);
            facingModeRef.current = targetFacing;
            setFacingMode(targetFacing);
            console.log(`[useAgora] replaceTrack succeeded: now ${targetFacing}`);
            return;
          }
        } catch (repErr) {
          console.warn('[useAgora] replaceTrack failed, attempting fallback recreate:', repErr);
        }

        // Fallback: Recreate track cleanly if replaceTrack is unavailable
        try {
          const oldTrack = localVideoRef.current;
          if (clientRef.current && oldTrack) {
            try {
              await clientRef.current.unpublish([oldTrack]);
            } catch {}
          }
          if (oldTrack) {
            try {
              oldTrack.stop();
              oldTrack.close();
            } catch {}
          }
          localVideoRef.current = null;

          await new Promise((resolve) => setTimeout(resolve, 100));

          const newTrack = await AgoraRTC.createCameraVideoTrack({
            facingMode: targetFacing,
            cameraId: targetDeviceId,
            encoderConfig: { width: 640, height: 480, frameRate: 30 },
            optimizationMode: 'motion',
          });

          localVideoRef.current = newTrack;
          if (clientRef.current) {
            try {
              await clientRef.current.publish([newTrack]);
            } catch (pubErr) {
              console.warn('[useAgora] publish new track error:', pubErr);
            }
          }

          const videoArea = document.getElementById('agora-video-area');
          if (videoArea && localVideoRef.current) {
            try {
              localVideoRef.current.play(videoArea);
            } catch {}
          }

          facingModeRef.current = targetFacing;
          setFacingMode(targetFacing);
          return;
        } catch (recErr) {
          console.warn('[useAgora] Recreate track fallback error:', recErr);
        }
      }

      // 2. WebRTC Fallback device switch
      if (fallbackStreamRef.current) {
        const oldTrack = fallbackStreamRef.current.getVideoTracks()[0];
        if (oldTrack) {
          oldTrack.stop();
          fallbackStreamRef.current.removeTrack(oldTrack);
        }
        fallbackStreamRef.current.addTrack(newMediaTrack);
        if (fallbackVideoElRef.current) {
          fallbackVideoElRef.current.srcObject = fallbackStreamRef.current;
          try {
            fallbackVideoElRef.current.play().catch(() => {});
          } catch {}
        }
        // Update peers with new video track
        peerConnectionsRef.current.forEach((pc) => {
          const senders = pc.getSenders();
          const videoSender = senders.find((s) => s.track?.kind === 'video');
          if (videoSender) {
            videoSender.replaceTrack(newMediaTrack).catch(() => {});
          }
        });
        facingModeRef.current = targetFacing;
        setFacingMode(targetFacing);
      }
    } catch (e) {
      console.warn('[useAgora] switchCamera top-level error:', e);
    } finally {
      setTimeout(() => {
        switchingCameraRef.current = false;
      }, 350);
    }
  }, []);

  const leaveChannel = useCallback(async () => {
    isLeavingRef.current = true;
    networkLostRef.current = false;
    setError('');
    try {
      if (cleanupVisibilityRef.current) {
        cleanupVisibilityRef.current();
        cleanupVisibilityRef.current = null;
      }
      if (cleanupSignalingRef.current) {
        cleanupSignalingRef.current();
        cleanupSignalingRef.current = null;
      }
      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();

      if (viewerPeerRef.current) {
        viewerPeerRef.current.close();
        viewerPeerRef.current = null;
      }

      if (localVideoRef.current) {
        console.log('[CAM-DEBUG] leaveChannel stopping/closing localVideo:', { ts: Date.now() });
        localVideoRef.current.stop();
        localVideoRef.current.close();
        localVideoRef.current = null;
        playedLocalContainerRef.current = null;
      }
      await stopBeautyPipeline(true);
      if (localAudioRef.current) {
        localAudioRef.current.stop();
        localAudioRef.current.close();
        localAudioRef.current = null;
      }
      if (clientRef.current) {
        try {
          clientRef.current.removeAllListeners();
          await clientRef.current.leave();
        } catch {}
        clientRef.current = null;
      }
      if (fallbackStreamRef.current) {
        fallbackStreamRef.current.getTracks().forEach((t) => t.stop());
        fallbackStreamRef.current = null;
      }
      if (fallbackVideoElRef.current) {
        fallbackVideoElRef.current.remove();
        fallbackVideoElRef.current = null;
      }
      if (remoteVideoElRef.current) {
        remoteVideoElRef.current.remove();
        remoteVideoElRef.current = null;
      }
    } catch (e) {
      console.warn('leave error:', e);
    }
    setJoined(false);
    currentChannelRef.current = null;
    stopBgAudioKeepAlive();
    cameraOnRef.current = false;
    micOnRef.current = false;
    setCameraOn(false);
    setMicOn(false);
    setRemoteUsers([]);
    setError('');
    // Reset native audio routing when leaving channel
    try {
      const bridge = (window as any).NevoNativeBridge;
      if (typeof bridge?.stopLiveAudio === 'function') {
        bridge.stopLiveAudio();
      }
    } catch {}
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isLeavingRef.current = true;
      currentChannelRef.current = null;
      stopBgAudioKeepAlive();
      networkLostRef.current = false;
      setError('');
      if (cleanupSignalingRef.current) {
        cleanupSignalingRef.current();
        cleanupSignalingRef.current = null;
      }
      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();
      if (viewerPeerRef.current) viewerPeerRef.current.close();
      if (localVideoRef.current) {
        console.log('[CAM-DEBUG] unmount cleanup stopping/closing localVideo:', { ts: Date.now() });
        localVideoRef.current.stop();
        localVideoRef.current.close();
        playedLocalContainerRef.current = null;
      }
      if (beautyPipelineRef.current) {
        beautyPipelineRef.current.destroy().catch(() => {});
        beautyPipelineRef.current = null;
      }
      if (rawCameraStreamRef.current) {
        rawCameraStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
        rawCameraStreamRef.current = null;
      }
      if (localAudioRef.current) {
        localAudioRef.current.stop();
        localAudioRef.current.close();
      }
      if (clientRef.current) {
        try {
          clientRef.current.removeAllListeners();
          clientRef.current.leave();
        } catch {}
      }
      if (fallbackStreamRef.current) {
        fallbackStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (fallbackVideoElRef.current) {
        fallbackVideoElRef.current.remove();
      }
      if (remoteVideoElRef.current) {
        remoteVideoElRef.current.remove();
      }
      try {
        const bridge = (window as any).NevoNativeBridge;
        if (typeof bridge?.stopLiveAudio === 'function') {
          bridge.stopLiveAudio();
        }
      } catch {}
    };
  }, []);

  // Keep microphone stream and speaker playback active when screen turns off or app is backgrounded
  useEffect(() => {
    const handleAudioResume = () => {
      // 1. Resume silent keepalive audio element
      if (bgAudioKeepAliveEl && bgAudioKeepAliveEl.paused && clientRef.current) {
        bgAudioKeepAliveEl.play().catch(() => {});
      }

      // 2. Resume Agora RTC AudioContext if suspended by OS/Chromium during screen off
      try {
        const audioCtx = (AgoraRTC as any)?.audioContext;
        if (audioCtx && audioCtx.state === 'suspended') {
          audioCtx.resume?.().catch(() => {});
        }
      } catch {}

      // 3. Ensure local mic track remains enabled and transmitting (only poke setEnabled when actually disabled)
      if (micOnRef.current && localAudioRef.current) {
        try {
          if (localAudioRef.current.enabled === false) {
            localAudioRef.current.setEnabled(true).catch(() => {});
          }
          const mediaTrack = (localAudioRef.current as any)?._mediaStreamTrack ||
                             (localAudioRef.current as any)?.getMediaStreamTrack?.();
          if (mediaTrack && !mediaTrack.enabled) {
            mediaTrack.enabled = true;
          }
        } catch {}
      }

      // 4. Ensure all remote users' speaker audio tracks remain playing
      if (clientRef.current) {
        try {
          clientRef.current.remoteUsers.forEach((remoteUser) => {
            if (remoteUser.audioTrack && !remoteUser.audioTrack.isPlaying) {
              remoteUser.audioTrack.play();
            }
          });
        } catch {}
      }

      // 5. Ensure native Android speaker routing is active
      try {
        const bridge = (window as any).NevoNativeBridge;
        if (typeof bridge?.routeAudioToSpeaker === 'function') {
          bridge.routeAudioToSpeaker();
        }
      } catch {}
    };

    document.addEventListener('visibilitychange', handleAudioResume);
    window.addEventListener('focus', handleAudioResume);
    window.addEventListener('nativeScreenOff', handleAudioResume);

    // Heartbeat check every 2 seconds while connected to keep audio flowing when screen is off
    const interval = setInterval(() => {
      if (clientRef.current) {
        handleAudioResume();
      }
    }, 2000);

    return () => {
      document.removeEventListener('visibilitychange', handleAudioResume);
      window.removeEventListener('focus', handleAudioResume);
      window.removeEventListener('nativeScreenOff', handleAudioResume);
      clearInterval(interval);
    };
  }, []);

  // Stable callbacks so host/room effects never re-run on score, chat, or 1s elapsed updates
  const refreshVideoTracks = useCallback((containerId: string = 'agora-video-area') => {
    const localTarget =
      (playedLocalContainerRef.current && document.getElementById(playedLocalContainerRef.current))
        ? playedLocalContainerRef.current
        : (joinedRoleRef.current === 'host' ? containerId : playedLocalContainerRef.current);
    if (localVideoRef.current && cameraOnRef.current && localTarget) {
      const container = document.getElementById(localTarget);
      // Do not wake up/re-play #agora-video-area while hidden behind active PKBattleView
      if (container && container.style.visibility !== 'hidden') {
        const existingVid = container.querySelector('video.agora_video_player, .agora_video_player video') as HTMLVideoElement | null;
        const needsPlay =
          !localVideoRef.current.isPlaying ||
          playedLocalContainerRef.current !== localTarget ||
          !existingVid ||
          !existingVid.isConnected;
        if (needsPlay) {
          try {
            console.log('[CAM-DEBUG] refreshVideoTracks re-playing localVideo:', { ts: Date.now(), localTarget, isPlaying: localVideoRef.current.isPlaying });
            localVideoRef.current.play(container, { fit: 'cover' });
            playedLocalContainerRef.current = localTarget;
          } catch {}
        }
      }
    }
    if (clientRef.current) {
      clientRef.current.remoteUsers.forEach((remoteUser) => {
        if (remoteUser.videoTrack) {
          playRemoteVideoTrack(remoteUser, containerId);
        }
      });
    }
  }, [playRemoteVideoTrack]);

  const setMirror = useCallback((_mirror: boolean) => {}, []);

  const getLocalStream = useCallback(() => {
    if (fallbackStreamRef.current && fallbackStreamRef.current.getTracks().length > 0) {
      return fallbackStreamRef.current;
    }
    const tracks: MediaStreamTrack[] = [];
    try {
      const vTrack = (localVideoRef.current as any)?.getMediaStreamTrack?.();
      if (vTrack && vTrack.readyState === 'live') tracks.push(vTrack);
    } catch {}
    try {
      const aTrack = (localAudioRef.current as any)?.getMediaStreamTrack?.();
      if (aTrack && aTrack.readyState === 'live') tracks.push(aTrack);
    } catch {}
    if (tracks.length > 0) {
      if (!cachedLocalStreamRef.current) {
        cachedLocalStreamRef.current = new MediaStream(tracks);
      } else {
        const currentTracks = cachedLocalStreamRef.current.getTracks();
        const isSame =
          currentTracks.length === tracks.length &&
          currentTracks.every((t, i) => t.id === tracks[i]?.id && t.readyState === 'live');
        if (!isSame) {
          cachedLocalStreamRef.current = new MediaStream(tracks);
        }
      }
      return cachedLocalStreamRef.current;
    }
    return null;
  }, []);

  const applyBeautyOptions = useCallback(
    async (smoothness: number, whitening: number, sticker?: ARStickerId) => {
      const s = smoothness > 1 ? Math.min(1, smoothness / 100) : Math.min(1, Math.max(0, smoothness));
      const w = whitening > 1 ? Math.min(1, whitening / 100) : Math.min(1, Math.max(0, whitening));
      const st: ARStickerId = sticker ?? beautySettingsRef.current.sticker ?? 'none';

      beautySettingsRef.current = { smoothness: s, whitening: w, sticker: st };

      // 1. Fast path: pipeline already attached — update uniforms & AR sticker with zero flicker
      if (beautyPipelineRef.current) {
        beautyPipelineRef.current.setSmoothing(s);
        beautyPipelineRef.current.setWhitening(w);
        await beautyPipelineRef.current.setSticker(st);
        return;
      }

      const needsPipeline = s > 0.001 || w > 0.001 || st !== 'none';
      if (!needsPipeline || attachingBeautyRef.current) return;

      // 2. Attach DeepARBeautyPipeline to the live camera track without re-opening hardware camera
      if (localVideoRef.current) {
        attachingBeautyRef.current = true;
        try {
          const rawTrack = (localVideoRef.current as any)?.getMediaStreamTrack?.() as MediaStreamTrack | undefined;
          if (!rawTrack || rawTrack.readyState !== 'live') return;

          const rawStream = new MediaStream([rawTrack]);
          rawCameraStreamRef.current = rawStream;

          const pipeline = new DeepARBeautyPipeline(DEEPAR_LICENSE_KEY);
          const processedTrack = await pipeline.start(rawStream, beautySettingsRef.current);
          beautyPipelineRef.current = pipeline;
          useBeautyStore.getState().setEngineMode(pipeline.getEngineMode());

          let replaced = false;
          if (typeof (localVideoRef.current as any).replaceTrack === 'function') {
            try {
              // stopOldTrack = false keeps rawTrack alive as the pipeline input source
              await (localVideoRef.current as any).replaceTrack(processedTrack, false);
              replaced = true;
            } catch (repErr) {
              console.warn('[useAgora] replaceTrack to processed beauty track failed:', repErr);
            }
          }

          if (!replaced) {
            const oldTrack = localVideoRef.current;
            const customTrack = AgoraRTC.createCustomVideoTrack({
              mediaStreamTrack: processedTrack,
              optimizationMode: 'motion',
            });
            if (clientRef.current) {
              try {
                if (clientRef.current.localTracks.includes(oldTrack)) {
                  await clientRef.current.unpublish([oldTrack]);
                }
              } catch {}
              await clientRef.current.publish([customTrack]);
            }
            localVideoRef.current = customTrack;
            const destId = playedLocalContainerRef.current;
            if (destId && document.getElementById(destId)) {
              try {
                customTrack.play(destId, { fit: 'cover' });
              } catch {}
            }
          }

          setLocalVideoVersion((v) => v + 1);
        } catch (err) {
          console.warn('[useAgora] Failed to attach DeepARBeautyPipeline:', err);
          await stopBeautyPipeline(false);
        } finally {
          attachingBeautyRef.current = false;
        }
        return;
      }

      // 3. WebRTC fallback stream mode
      if (fallbackStreamRef.current) {
        attachingBeautyRef.current = true;
        try {
          const rawTrack = fallbackStreamRef.current.getVideoTracks()[0];
          if (!rawTrack || rawTrack.readyState !== 'live') return;

          const rawStream = new MediaStream([rawTrack]);
          rawCameraStreamRef.current = rawStream;
          const pipeline = new DeepARBeautyPipeline(DEEPAR_LICENSE_KEY);
          const processedTrack = await pipeline.start(rawStream, beautySettingsRef.current);
          beautyPipelineRef.current = pipeline;
          useBeautyStore.getState().setEngineMode(pipeline.getEngineMode());

          fallbackStreamRef.current.removeTrack(rawTrack);
          fallbackStreamRef.current.addTrack(processedTrack);
          if (fallbackVideoElRef.current) {
            fallbackVideoElRef.current.srcObject = fallbackStreamRef.current;
          }
          peerConnectionsRef.current.forEach((pc) => {
            const sender = pc.getSenders().find((sd) => sd.track?.kind === 'video');
            if (sender) sender.replaceTrack(processedTrack).catch(() => {});
          });
          setLocalVideoVersion((v) => v + 1);
        } catch (err) {
          console.warn('[useAgora] Fallback beauty pipeline attach failed:', err);
          await stopBeautyPipeline(false);
        } finally {
          attachingBeautyRef.current = false;
        }
      }
    },
    [stopBeautyPipeline]
  );

  return {
    clientRef,
    localVideoRef,
    localAudioRef,
    joined,
    cameraOn,
    micOn,
    micOnRef,
    remoteUsers,
    remoteVideoVersion,
    localVideoVersion,
    error,
    joinChannel,
    playLocalVideo,
    toggleCamera,
    toggleMic,
    switchCamera,
    refreshVideoTracks,
    facingMode,
    setMirror,
    getLocalStream,
    applyBeautyOptions,
    leaveChannel,
  };
};

export function getScreenCaptureResolution() {
  return {
    width: 640,
    height: 480,
    aspectRatio: 9 / 16,
    screenRatio: 16 / 9,
    isPortrait: true,
  };
}
