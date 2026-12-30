import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { PiCaretLeftBold as ArrowLeft } from 'react-icons/pi';
import { useAuthStore, useSocketStore, useUIStore } from '../../stores';
import { gamesApi } from '../../api/economy.api';

interface IframeGamePageProps {
  gameKey: string;
  title: string;
  src: string;
}

export const IframeGamePage = ({ gameKey, title, src }: IframeGamePageProps) => {
  const navigate = useNavigate();
  const { user, fetchProfile, updateUser } = useAuthStore();
  const socket = useSocketStore((s) => s.socket);
  const showToast = useUIStore((s) => s.showToast);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const balance = Math.floor(user?.diamonds ?? 0);

  useEffect(() => {
    fetchProfile().catch(() => {});
  }, [fetchProfile]);

  const postToGame = (payload: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(payload, '*');
  };

  useEffect(() => {
    postToGame({ type: 'WALLET_UPDATE', balance });
  }, [balance]);

  useEffect(() => {
    if (!socket) return;
    const onGameFeed = (data: any) => {
      if (!data || data.gameKey !== gameKey) return;
      postToGame({
        type: 'GAME_FEED',
        item: {
          ...data,
          isMine: Boolean(user?._id && String(data.userId) === String(user._id)),
        },
      });
    };
    const onLucky99Result = (data: any) => {
      if (gameKey !== 'lucky-99' || !data) return;
      postToGame({ type: 'LUCKY99_ROUND_RESULT', item: data });
    };
    const onPlinkoGlobalDrop = (data: any) => {
      if (gameKey !== 'plinko' || !data) return;
      postToGame({
        type: 'PLINKO_GLOBAL_DROP',
        item: {
          ...data,
          isMine: Boolean(user?._id && String(data.userId) === String(user._id)),
        },
      });
    };
    socket.on('game:feed', onGameFeed);
    socket.on('lucky99:round_result', onLucky99Result);
    socket.on('plinko:global_drop', onPlinkoGlobalDrop);
    return () => {
      socket.off('game:feed', onGameFeed);
      socket.off('lucky99:round_result', onLucky99Result);
      socket.off('plinko:global_drop', onPlinkoGlobalDrop);
    };
  }, [socket, gameKey, user?._id]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'GAME_READY') {
        postToGame({ type: 'WALLET_INIT', balance: Math.floor(useAuthStore.getState().user?.diamonds ?? 0) });
        return;
      }

      if (data.type === 'GAME_BACK') {
        navigate(-1);
        return;
      }

      if (data.type === 'GAME_RECHARGE') {
        navigate('/recharge');
        return;
      }

      if (data.type === 'GAME_BET') {
        const { roundId, betAmount, requestId } = data;
        try {
          const res = await gamesApi.placeBet(gameKey, Number(betAmount), String(roundId));
          const fallback = Math.floor(useAuthStore.getState().user?.diamonds ?? 0);
          const newBalance = res.data?.data?.balance ?? fallback;
          updateUser({ diamonds: newBalance });
          postToGame({ type: 'GAME_BET_RESULT', requestId, ok: true, balance: newBalance });
        } catch (err: any) {
          const msg = err?.response?.data?.message || err?.message || 'Insufficient diamond balance';
          showToast(msg, 'error');
          postToGame({ type: 'GAME_BET_RESULT', requestId, ok: false, error: msg });
        }
        return;
      }

      if (data.type === 'GAME_SETTLE') {
        const { roundId, winAmount, requestId } = data;
        try {
          const res = await gamesApi.settleRound(gameKey, Number(winAmount), String(roundId));
          const fallback = Math.floor(useAuthStore.getState().user?.diamonds ?? 0);
          const newBalance = res.data?.data?.balance ?? fallback;
          updateUser({ diamonds: newBalance });
          postToGame({ type: 'GAME_SETTLE_RESULT', requestId, ok: true, balance: newBalance });
        } catch (err: any) {
          const msg = err?.response?.data?.message || err?.message || 'Failed to settle round';
          showToast(msg, 'error');
          postToGame({ type: 'GAME_SETTLE_RESULT', requestId, ok: false, error: msg });
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [gameKey, navigate, showToast, updateUser]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <button
        onClick={() => navigate(-1)}
        aria-label={`Close ${title}`}
        className="fixed top-3 left-3 z-50 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 border border-white/20 text-white flex items-center justify-center backdrop-blur-md active:scale-95 transition"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
      <iframe
        ref={iframeRef}
        src={src}
        title={title}
        allow="autoplay; fullscreen"
        className="w-full h-full border-0 flex-1"
      />
    </div>
  );
};
