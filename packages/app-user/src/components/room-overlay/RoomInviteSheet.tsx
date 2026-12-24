import React, { useEffect, useMemo, useState } from 'react';
import { PiCheckBold, PiMagnifyingGlassBold, PiPaperPlaneTiltFill, PiXBold } from 'react-icons/pi';
import { chatApi, usersApi } from '../../api';
import { getMediaUrl } from '../../lib/media';
import { useUIStore } from '../../stores';

type RoomType = 'live' | 'party' | 'pk';
export interface RoomInvitePayload {
  roomType: RoomType;
  roomId: string;
  title: string;
  coverImage?: string;
  hostName: string;
  joinUrl: string;
  inviteType?: 'player' | 'audience';
  pkId?: string;
  pkMode?: 'single' | 'team_3' | 'team_4';
}

interface InviteUser {
  _id: string;
  uid?: string;
  nickname: string;
  avatar?: string;
}

export interface RoomInviteSheetProps {
  isOpen: boolean;
  onClose: () => void;
  payload: RoomInvitePayload;
}

export const RoomInviteSheet = ({ isOpen, onClose, payload }: RoomInviteSheetProps) => {
  const showToast = useUIStore((state) => state.showToast);
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<InviteUser[]>([]);
  const [invited, setInvited] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setInvited({});
    Promise.all([
      chatApi.getChats({ limit: 30 }).then(({ data }) => (data.success ? data.data || [] : [])),
      usersApi.getFriends(undefined, 1).then(({ data }) => (data.success ? data.data || [] : [])),
    ]).then(([chats, friends]) => {
      const merged = new Map<string, InviteUser>();
      [...friends, ...chats.map((chat: any) => chat.other)].forEach((item: any) => {
        if (item?._id && !item.isOfficial) merged.set(String(item._id), item);
      });
      setUsers(Array.from(merged.values()));
    }).catch(() => setUsers([]));
  }, [isOpen]);

  useEffect(() => {
    const value = query.trim();
    if (!value) return;
    const timer = setTimeout(() => {
      usersApi.searchUsers(value).then(({ data }) => {
        if (data.success) setUsers((current) => {
          const merged = new Map(current.map((item) => [String(item._id), item]));
          (data.data || []).forEach((item: InviteUser) => merged.set(String(item._id), item));
          return Array.from(merged.values());
        });
      }).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const filteredUsers = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return users;
    return users.filter((item) => `${item.nickname} ${item.uid || ''}`.toLowerCase().includes(value));
  }, [query, users]);

  const invite = async (target: InviteUser) => {
    if (sending || invited[target._id]) return;
    setSending(target._id);
    try {
      const { data: chatResponse } = await chatApi.getOrCreateChat(target._id);
      const chatId = chatResponse.data?._id || chatResponse.data?.id;
      if (!chatId) throw new Error('Chat unavailable');
      const isPkAudience = payload.inviteType === 'audience' || payload.roomType === 'pk';
      await chatApi.sendMessage(chatId, `${payload.hostName} invited you to ${payload.title}`, {
        kind: isPkAudience ? 'pk_audience_invite' : 'room_invite',
        roomInvite: payload,
        ...(isPkAudience
          ? {
              pkInvite: {
                inviteType: 'audience',
                pkId: payload.pkId || payload.roomId,
                roomId: payload.roomId,
                roomType: payload.roomType === 'party' ? 'party' : 'live',
                pkMode: payload.pkMode || 'single',
                hostName: payload.hostName,
                title: payload.title,
                thumbnail: payload.coverImage,
              },
            }
          : {}),
      });
      setInvited((current) => ({ ...current, [target._id]: true }));
      showToast(`Invited ${target.nickname}`, 'success');
    } catch {
      showToast('Could not send invitation', 'error');
    } finally {
      setSending(null);
    }
  };

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm">
      <button type="button" aria-label="Close invite sheet" className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md max-h-[86vh] overflow-hidden rounded-t-[30px] bg-[#17132b] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div><h2 className="text-lg font-extrabold">Invite to {payload.roomType.toUpperCase()}</h2><p className="mt-0.5 text-xs text-white/55 truncate">{payload.title}</p></div>
          <button type="button" onClick={onClose} className="rounded-full bg-white/10 p-2 text-white/70"><PiXBold /></button>
        </div>
        <div className="px-4 pt-4"><div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[.07] px-3 h-11"><PiMagnifyingGlassBold className="text-white/45" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by username or User ID" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40" /></div></div>
        <div className="max-h-[62vh] overflow-y-auto px-4 py-3">
          {filteredUsers.length === 0 ? <p className="py-10 text-center text-sm text-white/45">No contacts found</p> : filteredUsers.map((target) => (
            <div key={target._id} className="flex items-center gap-3 border-b border-white/[.06] py-3">
              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-fuchsia-500 to-indigo-500 flex items-center justify-center font-bold">{target.avatar ? <img src={getMediaUrl(target.avatar)} alt="" className="h-full w-full object-cover" /> : target.nickname?.charAt(0)}</div>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{target.nickname}</p><p className="truncate text-[11px] text-white/45">ID: {target.uid || target._id}</p></div>
              <button type="button" disabled={Boolean(sending) || invited[target._id]} onClick={() => invite(target)} className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold ${invited[target._id] ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gradient-to-r from-fuchsia-500 to-indigo-500 text-white'} disabled:opacity-70`}>{invited[target._id] ? <><PiCheckBold /> Invited</> : <><PiPaperPlaneTiltFill /> Invite</>}</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
