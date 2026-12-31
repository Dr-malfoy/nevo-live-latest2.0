import React, { useEffect, useState } from 'react';

export interface PkDebugCollector {
  buildHash: string;
  role: 'host' | 'audience';
  clientType: 'sub' | 'team' | 'none';
  client: any | null;
  channelJoined: string;
  uidUsed: number | string;
  tokenBuiltForUid: number | string;
  subscribeResults: Record<string, string>;
  frameGateWaitStart: Record<number, number>;
  publishCount: number;
  unpublishCount: number;
  closeCount: number;
  stopCount: number;
  localPublishedTracks: Array<{ kind: string; enabled: boolean; muted: boolean; readyState: string }>;
  connChanges: string[];
  events: string[];
}

interface PKDebugOverlayProps {
  visible: boolean;
  onClose: () => void;
  collectorRef: React.MutableRefObject<PkDebugCollector>;
  orderedSlots: any[];
  maxParticipants: number;
  remoteVideoMapRef: React.MutableRefObject<Map<number, any>>;
  isCurrentHost: boolean;
  localMediaStream?: MediaStream | null;
}

export const PKDebugOverlay: React.FC<PKDebugOverlayProps> = ({
  visible,
  onClose,
  collectorRef,
  orderedSlots,
  maxParticipants,
  remoteVideoMapRef,
  isCurrentHost,
  localMediaStream,
}) => {
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!visible) return;

    const buildSnapshot = () => {
      const c = collectorRef.current;
      const client = c.client;
      const lines: string[] = [];
      lines.push(`BUILD: ${c.buildHash} | ROLE: ${isCurrentHost ? 'host' : 'audience'} | TYPE: ${c.clientType}`);
      lines.push(`CONN: ${client?.connectionState || 'none'} | CH: ${c.channelJoined || '-'}`);
      lines.push(`UID_USED: ${c.uidUsed || '-'} | TOKEN_UID: ${c.tokenBuiltForUid ?? '-'}`);
      lines.push(
        `PUB_COUNTERS: pub=${c.publishCount} unpub=${c.unpublishCount} close=${c.closeCount} stop=${c.stopCount}`
      );

      if (isCurrentHost) {
        const localTracks = c.localPublishedTracks.length
          ? c.localPublishedTracks
              .map((t) => `${t.kind}(en=${t.enabled},mut=${t.muted},st=${t.readyState})`)
              .join(', ')
          : (localMediaStream?.getTracks() || [])
              .map((t) => `${t.kind}(en=${t.enabled},mut=${t.muted},st=${t.readyState})`)
              .join(', ');
        lines.push(`LOCAL_PUB: ${c.localPublishedTracks.length > 0 ? 'yes' : 'no'} [${localTracks || 'none'}]`);
      }

      const rUsers = Array.isArray(client?.remoteUsers) ? client.remoteUsers : [];
      lines.push(`REMOTE_USERS (${rUsers.length}):`);
      rUsers.forEach((u: any) => {
        const subStatus = c.subscribeResults[String(u.uid)] || 'pending';
        lines.push(`  uid=${u.uid} hasV=${Boolean(u.hasVideo)} hasA=${Boolean(u.hasAudio)} sub=${subStatus}`);
      });

      let remoteStats: Record<string, any> = {};
      try {
        if (typeof client?.getRemoteVideoStats === 'function') {
          remoteStats = client.getRemoteVideoStats() || {};
        }
      } catch {}

      lines.push(`SLOTS (max=${maxParticipants}):`);
      for (let i = 0; i < maxParticipants; i++) {
        const slot = orderedSlots[i];
        const expectedUid = Number(slot?.rtcUid || slot?.agoraUid || 0);
        const track = expectedUid ? remoteVideoMapRef.current.get(expectedUid) : undefined;
        const cid = i === 0 ? 'pk-video-left' : i === 1 ? 'pk-video-right' : `pk-video-slot-${i}`;
        const container = document.getElementById(cid);
        const vid = container?.querySelector('video') as HTMLVideoElement | null;
        const cs = vid ? window.getComputedStyle(vid) : null;
        const mst = typeof track?.getMediaStreamTrack === 'function' ? track.getMediaStreamTrack() : null;
        const stats = remoteStats[String(expectedUid)] || remoteStats[expectedUid] || {};
        const gateStart = c.frameGateWaitStart[i];
        const gateSec = gateStart ? ((Date.now() - gateStart) / 1000).toFixed(1) : '0.0';

        lines.push(
          `  S${i}[${slot?.nickname || 'empty'}] uid=${expectedUid || '-'} map=${track ? 'yes' : 'no'} play=${Boolean(
            track?.isPlaying
          )} mst=${mst ? `${mst.readyState}/m=${mst.muted}/e=${mst.enabled}` : '-'}`
        );
        lines.push(
          `    vid=${vid ? `${vid.videoWidth}x${vid.videoHeight} r=${vid.readyState} p=${vid.paused} box=${vid.offsetWidth}x${vid.offsetHeight} d=${cs?.display} v=${cs?.visibility} o=${cs?.opacity}` : `NO_VIDEO_EL(ch=${container?.children.length ?? -1},ready=${Boolean(container)})`} gate=${gateSec}s`
        );
        lines.push(
          `    stats: br=${stats.receiveBitrate ?? '-'} w=${stats.receiveResolutionWidth ?? '-'} loss=${stats.packetLossRate ?? '-'}`
        );
      }

      lines.push(`CONN_HIST: ${c.connChanges.slice(-5).join(' -> ') || '-'}`);
      lines.push(`EVENTS: ${c.events.slice(-8).join(' | ') || '-'}`);

      const output = lines.join('\n');
      setText(output);
      console.log('[PK-DEBUG] SNAPSHOT:\n' + output);
    };

    buildSnapshot();
    const timer = setInterval(buildSnapshot, 1000);
    return () => clearInterval(timer);
  }, [visible, collectorRef, orderedSlots, maxParticipants, remoteVideoMapRef, isCurrentHost, localMediaStream]);

  if (!visible) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {}
    }
  };

  return (
    <div className="fixed inset-x-2 top-14 z-[120] max-h-[45vh] rounded-xl bg-black/85 border border-emerald-400/50 text-[10px] font-mono text-emerald-100 shadow-2xl backdrop-blur-md flex flex-col overflow-hidden pointer-events-auto">
      <div className="flex items-center justify-between px-2.5 py-1.5 bg-emerald-950/80 border-b border-emerald-400/30 shrink-0">
        <span className="font-bold text-emerald-300">PK DEBUG OVERLAY</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
          >
            {copied ? 'Copied!' : 'Copy debug'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white font-bold"
          >
            ×
          </button>
        </div>
      </div>
      <pre className="flex-1 overflow-y-auto p-2 whitespace-pre-wrap break-all leading-snug select-text">
        {text}
      </pre>
    </div>
  );
};
