export type GuardianTierKey = 'silver' | 'gold' | 'diamond';
export type GuardianDurationMonths = 1 | 3 | 6 | 12;

export interface GuardianPrivilege {
  id: string;
  title: string;
  shortDesc: string;
  roomEffect: string;
  icon:
    | 'rank'
    | 'badge'
    | 'entry'
    | 'bubble'
    | 'gift'
    | 'mic'
    | 'nameplate'
    | 'vip_room'
    | 'shield'
    | 'frame';
  isTierExclusive?: boolean;
  minTier: GuardianTierKey;
}

export interface GuardianTierTheme {
  key: GuardianTierKey;
  name: string;
  shortLabel: string;
  rank: number;
  pricePerMonthDiamonds: number;
  tagline: string;
  frameImage: string;
  entryGif: string;
  bgFrom: string;
  bgVia: string;
  bgTo: string;
  accentHex: string;
  accentSoftHex: string;
  glowRgba: string;
  mistColorA: string;
  mistColorB: string;
  particleColors: string[];
  buttonGradient: string;
  buttonShadow: string;
  pillBorder: string;
  badgeGradient: string;
  cardTint: string;
  privileges: GuardianPrivilege[];
}

export const GUARDIAN_DURATIONS: GuardianDurationMonths[] = [1, 3, 6, 12];

const SILVER_PRIVILEGES: GuardianPrivilege[] = [
  {
    id: 'higher_rank',
    title: 'Higher Rank',
    shortDesc: 'Boosted priority in room viewer & contributor lists',
    roomEffect:
      'Appears above standard viewers in Live & Party room audience lists and grants elevated Guardian presence.',
    icon: 'rank',
    minTier: 'silver',
  },
  {
    id: 'prestige_badge',
    title: 'Prestige Badge',
    shortDesc: 'Armored Guardian crest beside your name',
    roomEffect:
      'Displays your active Silver, Gold, or Diamond Guardian crest next to your profile and room chat messages.',
    icon: 'badge',
    minTier: 'silver',
  },
  {
    id: 'special_entry',
    title: 'Special Entry Effect',
    shortDesc: 'Animated Guardian banner on room entry',
    roomEffect:
      'Triggers a glowing Guardian arrival banner and crest animation whenever you enter your guarded host’s Live or Party room.',
    icon: 'entry',
    minTier: 'silver',
  },
  {
    id: 'exclusive_bubbles',
    title: 'Exclusive Bubbles',
    shortDesc: 'Tier-styled chat bubbles in rooms',
    roomEffect:
      'Messages you send in Live and Party rooms render inside an exclusive glowing Guardian chat bubble.',
    icon: 'bubble',
    minTier: 'silver',
  },
  {
    id: 'privileged_gifts',
    title: 'Privileged Gifts',
    shortDesc: 'Unlock Guardian-only gift highlights',
    roomEffect:
      'Unlocks special Guardian appreciation badge highlights and priority combo popups when gifting your guarded host.',
    icon: 'gift',
    minTier: 'silver',
  },
];

const GOLD_PRIVILEGES: GuardianPrivilege[] = [
  ...SILVER_PRIVILEGES.map((p) => ({
    ...p,
    shortDesc: `Upgraded Gold ${p.title.toLowerCase()}`,
  })),
  {
    id: 'priority_mic',
    title: 'Priority Mic Access',
    shortDesc: 'Jump ahead in party voice mic queue',
    roomEffect:
      'Grants priority mic request placement in Party Rooms hosted by your guarded user so you connect faster.',
    icon: 'mic',
    isTierExclusive: true,
    minTier: 'gold',
  },
  {
    id: 'golden_nameplate',
    title: 'Golden Nameplate',
    shortDesc: 'Radiant amber-gold nameplate glow',
    roomEffect:
      'Upgrades your nameplate with a luminous imperial gold aura across room chats and profiles.',
    icon: 'nameplate',
    isTierExclusive: true,
    minTier: 'gold',
  },
];

const DIAMOND_PRIVILEGES: GuardianPrivilege[] = [
  ...GOLD_PRIVILEGES.map((p) => ({
    ...p,
    isTierExclusive: p.minTier === 'gold' ? false : p.isTierExclusive,
    shortDesc: p.minTier === 'silver' ? `Supreme Diamond ${p.title.toLowerCase()}` : p.shortDesc,
  })),
  {
    id: 'vip_room_entrance',
    title: 'VIP Room Entrance',
    shortDesc: 'Full-screen crystal prism entrance showcase',
    roomEffect:
      'Launches the premier Diamond Guardian crystal-prism entrance animation across the room upon arrival.',
    icon: 'vip_room',
    isTierExclusive: true,
    minTier: 'diamond',
  },
  {
    id: 'anti_mute_kick',
    title: 'Anti-Mute / Kick Protection',
    shortDesc: 'Protected from non-host room mute or kick',
    roomEffect:
      'Shields you against accidental mute or kick actions by room moderators (only the room owner can override).',
    icon: 'shield',
    isTierExclusive: true,
    minTier: 'diamond',
  },
  {
    id: 'diamond_avatar_frame',
    title: 'Diamond Avatar Frame',
    shortDesc: 'Iridescent crystal winged avatar frame',
    roomEffect:
      'Equips the radiant Diamond Guardian winged crystal frame on the guarded user profile and seat showcase.',
    icon: 'frame',
    isTierExclusive: true,
    minTier: 'diamond',
  },
];

export const GUARDIAN_THEMES: Record<GuardianTierKey, GuardianTierTheme> = {
  silver: {
    key: 'silver',
    name: 'Silver Guardian',
    shortLabel: 'Silver',
    rank: 1,
    pricePerMonthDiamonds: 150000,
    tagline: 'Royal Sapphire Shield & Ice-Silver Crest',
    frameImage: '/assest/gurdian_element/silver%20gurdian_avater_fram.png',
    entryGif: '/assest/gurdian_element/silver_gurdian_gif.gif',
    bgFrom: '#071739',
    bgVia: '#0a2152',
    bgTo: '#0d2b66',
    accentHex: '#60A5FA',
    accentSoftHex: '#BAE6FD',
    glowRgba: 'rgba(96, 165, 250, 0.45)',
    mistColorA: 'rgba(56, 189, 248, 0.24)',
    mistColorB: 'rgba(148, 197, 255, 0.16)',
    particleColors: ['#E0F2FE', '#7DD3FC', '#60A5FA', '#CBD5E1'],
    buttonGradient: 'linear-gradient(90deg, #60A5FA 0%, #3B82F6 50%, #2563EB 100%)',
    buttonShadow: '0 10px 30px rgba(59, 130, 246, 0.45)',
    pillBorder: '#E0F2FE',
    badgeGradient: 'from-slate-200 via-sky-200 to-blue-400',
    cardTint: 'rgba(13, 43, 102, 0.48)',
    privileges: SILVER_PRIVILEGES,
  },
  gold: {
    key: 'gold',
    name: 'Gold Guardian',
    shortLabel: 'Gold',
    rank: 2,
    pricePerMonthDiamonds: 400000,
    tagline: 'Imperial Amber Armor & Radiant Gold Wings',
    frameImage: '/assest/gurdian_element/gold_gurdian_avater_fram.png',
    entryGif: '/assest/gurdian_element/gold_gurdian_gif.gif',
    bgFrom: '#241604',
    bgVia: '#382205',
    bgTo: '#4a2c06',
    accentHex: '#FBBF24',
    accentSoftHex: '#FDE68A',
    glowRgba: 'rgba(251, 191, 36, 0.45)',
    mistColorA: 'rgba(245, 158, 11, 0.26)',
    mistColorB: 'rgba(253, 224, 71, 0.16)',
    particleColors: ['#FEF08A', '#FBBF24', '#F59E0B', '#FDBA74'],
    buttonGradient: 'linear-gradient(90deg, #FDE047 0%, #F59E0B 50%, #D97706 100%)',
    buttonShadow: '0 10px 30px rgba(245, 158, 11, 0.45)',
    pillBorder: '#FDE68A',
    badgeGradient: 'from-amber-200 via-yellow-400 to-amber-600',
    cardTint: 'rgba(74, 44, 6, 0.48)',
    privileges: GOLD_PRIVILEGES,
  },
  diamond: {
    key: 'diamond',
    name: 'Diamond Guardian',
    shortLabel: 'Diamond',
    rank: 3,
    pricePerMonthDiamonds: 1000000,
    tagline: 'Cosmic Violet & Iridescent Crystal Crest',
    frameImage: '/assest/gurdian_element/diamond_gurdian_avater_fram.png',
    entryGif: '/assest/gurdian_element/diamond_gurdian_gif.gif',
    bgFrom: '#16082c',
    bgVia: '#220c42',
    bgTo: '#2d1054',
    accentHex: '#E879F9',
    accentSoftHex: '#67E8F9',
    glowRgba: 'rgba(192, 132, 252, 0.48)',
    mistColorA: 'rgba(232, 121, 249, 0.26)',
    mistColorB: 'rgba(56, 189, 248, 0.20)',
    particleColors: ['#F0ABFC', '#C084FC', '#67E8F9', '#F472B6'],
    buttonGradient: 'linear-gradient(90deg, #38BDF8 0%, #A855F7 50%, #EC4899 100%)',
    buttonShadow: '0 10px 32px rgba(168, 85, 247, 0.48)',
    pillBorder: '#E9D5FF',
    badgeGradient: 'from-cyan-300 via-fuchsia-400 to-purple-500',
    cardTint: 'rgba(45, 16, 84, 0.48)',
    privileges: DIAMOND_PRIVILEGES,
  },
};

export const GUARDIAN_TIER_ORDER: GuardianTierKey[] = ['silver', 'gold', 'diamond'];

export function getGuardianFrameSrc(tier?: GuardianTierKey | string | null): string {
  if (tier === 'gold') return GUARDIAN_THEMES.gold.frameImage;
  if (tier === 'diamond') return GUARDIAN_THEMES.diamond.frameImage;
  return GUARDIAN_THEMES.silver.frameImage;
}

export function getGuardianGifSrc(tier?: GuardianTierKey | string | null): string {
  if (tier === 'gold') return GUARDIAN_THEMES.gold.entryGif;
  if (tier === 'diamond') return GUARDIAN_THEMES.diamond.entryGif;
  return GUARDIAN_THEMES.silver.entryGif;
}

export function getGuardianSvgaSrc(tier?: GuardianTierKey | string | null): string {
  if (tier === 'gold') return '/assest/gurdian_element/gold_guardian.svga';
  if (tier === 'diamond') return '/assest/gurdian_element/diamond_guardian.svga';
  return '/assest/gurdian_element/silver_guardian.svga';
}
