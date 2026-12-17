import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PiXBold as CloseIcon,
  PiCheckCircleFill as CheckCircleIcon,
  PiUserPlusFill as UserPlusIcon,
  PiTrashSimpleBold as TrashIcon,
  PiArrowsLeftRightFill as SwitchIcon,
} from 'react-icons/pi';
import { useAuthStore, type SavedAccount } from '../../stores/authStore';
import { useUIStore } from '../../stores';
import { Avatar } from './Avatar';

interface AccountSwitcherSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AccountSwitcherSheet: React.FC<AccountSwitcherSheetProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const {
    user,
    savedAccounts,
    isSwitchingAccount,
    switchAccount,
    removeSavedAccount,
  } = useAuthStore();

  const [switchingId, setSwitchingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSwitch = async (acc: SavedAccount) => {
    if (acc.user._id === user?._id || isSwitchingAccount) return;
    setSwitchingId(acc.user._id);
    try {
      const result = await switchAccount(acc.user._id);
      if (result.ok) {
        showToast(`Switched to ${acc.user.nickname}`, 'success');
        onClose();
        navigate('/profile');
      } else {
        showToast(result.error || 'Could not switch account', 'error');
      }
    } finally {
      setSwitchingId(null);
    }
  };

  const handleRemove = (e: React.MouseEvent, acc: SavedAccount) => {
    e.stopPropagation();
    removeSavedAccount(acc.user._id);
    showToast('Account removed from device', 'info');
  };

  const handleAddAccount = () => {
    onClose();
    navigate('/login?addAccount=1');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs animate-fade-in">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative w-full max-w-md bg-white rounded-t-3xl shadow-2xl border-t border-line overflow-hidden z-10 animate-slide-up pb-6">
        {/* Drag handle */}
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-gray-200" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <SwitchIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-ink">Switch Account</h2>
              <p className="text-[11px] text-ink-muted">Tap an account to switch or add a new one</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-surface-soft text-ink-muted hover:text-ink flex items-center justify-center active:scale-95 transition-transform"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Saved Accounts List */}
        <div className="p-4 space-y-2.5 max-h-[55vh] overflow-y-auto no-scrollbar">
          {savedAccounts.length === 0 ? (
            <div className="py-6 text-center text-xs text-ink-muted">
              No saved accounts yet. Add an account below to switch quickly.
            </div>
          ) : (
            savedAccounts.map((acc) => {
              const isActive = acc.user._id === user?._id;
              const isRowSwitching = switchingId === acc.user._id;
              const lvl = acc.user.wealthLevel || acc.user.level || 1;

              return (
                <div
                  key={acc.user._id}
                  onClick={() => !isActive && handleSwitch(acc)}
                  className={`w-full p-3 rounded-2xl border flex items-center gap-3 transition-all ${
                    isActive
                      ? 'border-emerald-500/40 bg-emerald-50/60 cursor-default'
                      : 'border-line bg-white hover:bg-surface-soft active:scale-[0.99] cursor-pointer'
                  }`}
                >
                  <Avatar
                    src={acc.user.avatar}
                    nickname={acc.user.nickname}
                    size="md"
                    online={isActive}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-extrabold text-ink truncate">
                        {acc.user.nickname}
                      </p>
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold shrink-0">
                        Lv.{lvl}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-muted font-medium mt-0.5 truncate">
                      ID: {acc.user.uid}
                    </p>
                  </div>

                  {isActive ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold shrink-0">
                      <CheckCircleIcon className="w-3.5 h-3.5" />
                      Active
                    </span>
                  ) : isRowSwitching ? (
                    <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0 mr-1" />
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => handleRemove(e, acc)}
                      aria-label={`Remove ${acc.user.nickname}`}
                      title="Remove account from device"
                      className="w-8 h-8 rounded-full text-ink-muted hover:text-red-500 hover:bg-red-50 flex items-center justify-center transition-colors shrink-0"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Add Another Account Button */}
        <div className="px-4 pt-1">
          <button
            type="button"
            onClick={handleAddAccount}
            disabled={isSwitchingAccount}
            className="w-full h-12 rounded-2xl bg-ink text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-transform disabled:opacity-50"
          >
            <UserPlusIcon className="w-4 h-4" />
            <span>Add Another Account</span>
          </button>
        </div>
      </div>
    </div>
  );
};
