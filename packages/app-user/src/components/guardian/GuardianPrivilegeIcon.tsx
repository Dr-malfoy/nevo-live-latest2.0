import React from 'react';
import type { GuardianPrivilege, GuardianTierKey } from '../../lib/guardianConfig';

interface GuardianPrivilegeIconProps {
  icon: GuardianPrivilege['icon'];
  tier: GuardianTierKey;
}

const ICON_COLORS: Record<GuardianTierKey, { primary: string; secondary: string; bg: string }> = {
  silver: {
    primary: '#93C5FD',
    secondary: '#E0F2FE',
    bg: 'rgba(59, 130, 246, 0.24)',
  },
  gold: {
    primary: '#FBBF24',
    secondary: '#FEF08A',
    bg: 'rgba(245, 158, 11, 0.26)',
  },
  diamond: {
    primary: '#E879F9',
    secondary: '#67E8F9',
    bg: 'rgba(168, 85, 247, 0.28)',
  },
};

export const GuardianPrivilegeIcon: React.FC<GuardianPrivilegeIconProps> = ({ icon, tier }) => {
  const c = ICON_COLORS[tier];

  return (
    <div
      className="w-8 h-8 rounded-full flex items-center justify-center relative transition-colors duration-500"
      style={{
        background: c.bg,
        boxShadow: `0 0 12px ${c.bg}`,
      }}
    >
      <svg viewBox="0 0 28 28" className="w-4 h-4" fill="none">
        {icon === 'rank' && (
          <>
            <rect x="4" y="13" width="5" height="10" rx="1.6" fill={c.primary} />
            <rect x="11.5" y="7" width="5" height="16" rx="1.6" fill={c.secondary} />
            <rect x="19" y="10" width="5" height="13" rx="1.6" fill={c.primary} opacity="0.85" />
          </>
        )}
        {icon === 'badge' && (
          <>
            <path
              d="M6 6.5C6 5.4 6.9 4.5 8 4.5H20C21.1 4.5 22 5.4 22 6.5V16.5C22 19.6 17.5 22.8 14 24C10.5 22.8 6 19.6 6 16.5V6.5Z"
              fill={c.primary}
            />
            <path d="M10.5 13L13.2 15.8L17.8 10.6" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {icon === 'entry' && (
          <>
            <path d="M4 11H14M6 15H16M4 19H12" stroke={c.primary} strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="19" cy="14" r="5" fill={c.secondary} />
            <circle cx="19" cy="14" r="2" fill="#0F172A" />
          </>
        )}
        {icon === 'bubble' && (
          <>
            <path
              d="M5 7C5 5.3 6.3 4 8 4H20C21.7 4 23 5.3 23 7V16C23 17.7 21.7 19 20 19H11L6.5 23V19H8C6.3 19 5 17.7 5 16V7Z"
              fill={c.primary}
            />
            <circle cx="10" cy="11.5" r="1.4" fill="#0F172A" />
            <circle cx="14" cy="11.5" r="1.4" fill="#0F172A" />
            <circle cx="18" cy="11.5" r="1.4" fill="#0F172A" />
          </>
        )}
        {icon === 'gift' && (
          <>
            <rect x="5" y="11" width="18" height="12" rx="2.5" fill={c.primary} />
            <rect x="4" y="8" width="20" height="4" rx="1.5" fill={c.secondary} />
            <path d="M14 8V23" stroke="#0F172A" strokeWidth="2" />
            <path d="M14 8C11.5 8 9.5 6.8 9.5 5.2C9.5 4 10.7 3.5 11.8 4.2C13 5 14 8 14 8ZM14 8C16.5 8 18.5 6.8 18.5 5.2C18.5 4 17.3 3.5 16.2 4.2C15 5 14 8 14 8Z" fill={c.secondary} />
          </>
        )}
        {icon === 'mic' && (
          <>
            <rect x="10" y="4" width="8" height="12" rx="4" fill={c.secondary} />
            <path d="M7 13C7 16.9 10.1 20 14 20C17.9 20 21 16.9 21 13" stroke={c.primary} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M14 20V24M10 24H18" stroke={c.primary} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
        {icon === 'nameplate' && (
          <>
            <rect x="3" y="8" width="22" height="12" rx="6" fill={c.primary} />
            <polygon points="9,11 10.5,14 9,17 7.5,14" fill="#0F172A" />
            <path d="M13 14H20.5" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
        {icon === 'vip_room' && (
          <>
            <path d="M4 19L7 8L14 13L21 8L24 19H4Z" fill={c.secondary} />
            <rect x="5" y="20" width="18" height="3" rx="1.5" fill={c.primary} />
            <circle cx="14" cy="6" r="2" fill="#FFFFFF" />
          </>
        )}
        {icon === 'shield' && (
          <>
            <path
              d="M14 3.5L22 7V13.5C22 18.6 18.5 22.8 14 24.5C9.5 22.8 6 18.6 6 13.5V7L14 3.5Z"
              fill={c.primary}
            />
            <path d="M11 13.8L13.2 16L17.5 11.2" stroke="#0F172A" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {icon === 'frame' && (
          <>
            <circle cx="14" cy="14" r="8.5" stroke={c.secondary} strokeWidth="2.5" />
            <polygon points="14,3 16.5,6.5 14,9 11.5,6.5" fill={c.primary} />
            <circle cx="14" cy="14" r="4" fill={c.primary} opacity="0.6" />
          </>
        )}
      </svg>
    </div>
  );
};
