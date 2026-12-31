export type GuardianTierKey = 'silver' | 'gold' | 'diamond';
export type GuardianDurationMonths = 1 | 3 | 6 | 12;

export interface GuardianPrivilegeConfig {
  id: string;
  title: string;
  shortDesc: string;
  roomEffect: string;
  icon: 'rank' | 'badge' | 'entry' | 'bubble' | 'gift' | 'mic' | 'nameplate' | 'vip_room' | 'shield' | 'frame';
  isTierExclusive?: boolean;
  minTier: GuardianTierKey;
}

export interface GuardianTierConfig {
  key: GuardianTierKey;
  name: string;
  rank: number;
  pricePerMonthDiamonds: number;
  tagline: string;
  privileges: GuardianPrivilegeConfig[];
}

export const GUARDIAN_DURATIONS: GuardianDurationMonths[] = [1, 3, 6, 12];

const SILVER_PRIVILEGES: GuardianPrivilegeConfig[] = [
  {
    id: 'higher_rank',
    title: 'Higher Rank',
    shortDesc: 'Boosted priority in room viewer & contributor lists',
    roomEffect: 'Appears above standard viewers in Live & Party room audience lists and gains boosted Guardian weight.',
    icon: 'rank',
    minTier: 'silver',
  },
  {
    id: 'prestige_badge',
    title: 'Prestige Badge',
    shortDesc: 'Armored Guardian crest beside your name',
    roomEffect: 'Displays your active Silver, Gold, or Diamond Guardian crest next to your profile and room chat messages.',
    icon: 'badge',
    minTier: 'silver',
  },
  {
    id: 'special_entry',
    title: 'Special Entry Effect',
    shortDesc: 'Animated Guardian banner on room entry',
    roomEffect: 'Triggers a glowing Guardian arrival banner and crest animation whenever you enter your guarded host’s Live or Party room.',
    icon: 'entry',
    minTier: 'silver',
  },
  {
    id: 'exclusive_bubbles',
    title: 'Exclusive Bubbles',
    shortDesc: 'Tier-styled chat bubbles in rooms',
    roomEffect: 'Messages sent in Live and Party rooms render with an exclusive glowing Guardian chat bubble.',
    icon: 'bubble',
    minTier: 'silver',
  },
  {
    id: 'privileged_gifts',
    title: 'Privileged Gifts',
    shortDesc: 'Unlock Guardian-only gift effects',
    roomEffect: 'Unlocks special Guardian appreciation badge highlights and priority combo popups when gifting your guarded host.',
    icon: 'gift',
    minTier: 'silver',
  },
];

const GOLD_PRIVILEGES: GuardianPrivilegeConfig[] = [
  ...SILVER_PRIVILEGES.map((p) => ({
    ...p,
    shortDesc: `Upgraded Gold ${p.title.toLowerCase()}`,
  })),
  {
    id: 'priority_mic',
    title: 'Priority Mic Access',
    shortDesc: 'Jump ahead in party voice mic queue',
    roomEffect: 'Grants priority mic request placement in Party Rooms hosted by your guarded user.',
    icon: 'mic',
    isTierExclusive: true,
    minTier: 'gold',
  },
  {
    id: 'golden_nameplate',
    title: 'Golden Nameplate',
    shortDesc: 'Radiant amber-gold nameplate glow',
    roomEffect: 'Upgrades your nameplate with a luminous Golden Guardian aura across room chats and profiles.',
    icon: 'nameplate',
    isTierExclusive: true,
    minTier: 'gold',
  },
];

const DIAMOND_PRIVILEGES: GuardianPrivilegeConfig[] = [
  ...GOLD_PRIVILEGES.map((p) => ({
    ...p,
    isTierExclusive: p.minTier === 'gold' ? false : p.isTierExclusive,
    shortDesc: p.minTier === 'silver' ? `Supreme Diamond ${p.title.toLowerCase()}` : p.shortDesc,
  })),
  {
    id: 'vip_room_entrance',
    title: 'VIP Room Entrance',
    shortDesc: 'Full-screen crystal prism entrance showcase',
    roomEffect: 'Launches the premier Diamond Guardian crystal-prism entrance animation across the entire room upon arrival.',
    icon: 'vip_room',
    isTierExclusive: true,
    minTier: 'diamond',
  },
  {
    id: 'anti_mute_kick',
    title: 'Anti-Mute / Kick Protection',
    shortDesc: 'Protected from non-host room mute or kick',
    roomEffect: 'Shields you against accidental mute or kick actions by room moderators (only the room owner can override).',
    icon: 'shield',
    isTierExclusive: true,
    minTier: 'diamond',
  },
  {
    id: 'diamond_avatar_frame',
    title: 'Diamond Avatar Frame',
    shortDesc: 'Iridescent crystal winged avatar frame',
    roomEffect: 'Equips the radiant Diamond Guardian winged crystal frame on your guarded user profile showcase and room seat.',
    icon: 'frame',
    isTierExclusive: true,
    minTier: 'diamond',
  },
];

export const GUARDIAN_TIERS: Record<GuardianTierKey, GuardianTierConfig> = {
  silver: {
    key: 'silver',
    name: 'Silver Guardian',
    rank: 1,
    pricePerMonthDiamonds: 150000,
    tagline: 'Royal Sapphire Shield & Entry Crest',
    privileges: SILVER_PRIVILEGES,
  },
  gold: {
    key: 'gold',
    name: 'Gold Guardian',
    rank: 2,
    pricePerMonthDiamonds: 400000,
    tagline: 'Imperial Amber Crest & Priority Mic',
    privileges: GOLD_PRIVILEGES,
  },
  diamond: {
    key: 'diamond',
    name: 'Diamond Guardian',
    rank: 3,
    pricePerMonthDiamonds: 1000000,
    tagline: 'Cosmic Crystal Winged Crest & VIP Protection',
    privileges: DIAMOND_PRIVILEGES,
  },
};

export const GUARDIAN_TIER_LIST: GuardianTierConfig[] = [
  GUARDIAN_TIERS.silver,
  GUARDIAN_TIERS.gold,
  GUARDIAN_TIERS.diamond,
];

export function isValidGuardianTier(tier: string): tier is GuardianTierKey {
  return tier === 'silver' || tier === 'gold' || tier === 'diamond';
}

export function isValidGuardianDuration(months: number): months is GuardianDurationMonths {
  return GUARDIAN_DURATIONS.includes(months as GuardianDurationMonths);
}

export function calculateGuardianDiamonds(
  tier: GuardianTierKey,
  durationMonths: GuardianDurationMonths
): number {
  return GUARDIAN_TIERS[tier].pricePerMonthDiamonds * durationMonths;
}
