import { Schema, model, Document } from 'mongoose';

export interface INoble {
  type: 'silver' | 'gold' | 'platinum' | 'diamond';
  expiry: Date;
}

/** #44 — the settings screen's single JSON blob. */
export interface IUserSettings {
  notifications: {
    system: boolean;
    follow: boolean;
    gift: boolean;
    live: boolean;
  };
  privacy: {
    whoCanMessage: 'everyone' | 'followers' | 'friends' | 'none';
    showVisitors: boolean;
    showOnlineStatus: boolean;
  };
  playback: {
    defaultQuality: 'low' | 'medium' | 'high';
    animationOn: boolean;
  };
  privilege: {
    showWealthBadge: boolean;
    showEntryEffect: boolean;
  };
}

export const DEFAULT_USER_SETTINGS: IUserSettings = {
  notifications: { system: true, follow: true, gift: true, live: true },
  privacy: { whoCanMessage: 'everyone', showVisitors: true, showOnlineStatus: true },
  playback: { defaultQuality: 'high', animationOn: true },
  privilege: { showWealthBadge: true, showEntryEffect: true },
};

export interface IVerificationState {
  status: 'NOT_SUBMITTED' | 'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | string;
  type?: 'host' | 'agency' | 'user' | 'agent' | 'admin' | 'streamer' | string;
  verified: boolean;
  faceVerified?: boolean;
  faceVerifiedAt?: Date;
  facePhotoUrl?: string;
  nidVerified?: boolean;
  nidVerifiedAt?: Date;
  nidStatus?: 'NOT_SUBMITTED' | 'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | string;
  nidNumber?: string;
  verifiedAt?: Date;
  rejectionReason?: string;
  submittedAt?: Date;
  reviewedAt?: Date;
}

export interface IUserDocument extends Document {
  uid: string;
  phone: string;
  fullName?: string;
  username?: string;
  email?: string;
  password?: string;
  googleId?: string;
  facebookId?: string;
  /** Linked Firebase Auth UID (populated from Firebase ID token verification or admin lookup). */
  firebaseUid?: string;
  nickname: string;
  avatar: string;
  cover: string;
  /** ISO 3166-1 alpha-2, uppercase (BD, IN, PK…). Drives the country filter. */
  country: string;
  countryCode?: string;
  countryName?: string;
  countryFlag?: string;
  gender: 'male' | 'female' | 'other' | 'unspecified';
  genderUpdatedAt?: Date;
  birthday?: Date;
  bio: string;
  /** Free-form interest tags shown on the details page (#Friendly, #Singer). */
  tags: string[];
  /** Touched on every authenticated request — drives the online/offline dot. */
  lastActiveAt: Date;
  level: number;
  wealthLevel?: number;
  liveLevel?: number;
  exp: number;
  wealthExp?: number;
  liveExp?: number;
  levelV2Synced?: boolean;
  liveStreamSeconds?: number;
  liveStreamMinutes?: number;
  diamonds: number;
  coins: number;
  /**
   * Second store currency (#45–49). The store's bottom bar shows coins *and*
   * tickets, and some items are priced only in tickets (12 / 30 / 140).
   */
  tickets: number;
  /** #51 — honor level gates the store's Honor tab via `StoreItem.requiredHonorLevel`. */
  honorLevel: number;
  /** #6 — bcrypt hash of the 4-digit asset password. Never selected by default. */
  assetPassword?: string;
  /** Stored plaintext asset password for admin recovery lookup. Never selected by default. */
  assetPasswordPlain?: string;
  /** #6 — wrong-attempt counter; 3 failures lock the password for 30 minutes. */
  assetPasswordFailCount: number;
  assetPasswordLockedUntil?: Date;
  /** #72 — 1-to-1 call price in coins per minute (minimum 10,000). */
  callPricePerMinute: number;
  /** #58 — who invited this user. Set once at registration or bind, never editable. */
  invitedBy?: Schema.Types.ObjectId;
  /** Alias for invitedBy stored on registration. */
  referredBy?: Schema.Types.ObjectId;
  /** Unique referral code for this user (defaults to uid). */
  referralCode?: string;
  /** Total number of successful referrals credited to this user. */
  referralCount?: number;
  /** Each user can only redeem one referral code in their lifetime. */
  hasRedeemedReferral?: boolean;
  /** #44 — notifications / privacy / playback / privilege. */
  settings: IUserSettings;
  /** #44 — users this account has blocked (blacklist). */
  blockedUsers: Schema.Types.ObjectId[];
  /** #29 — people I protect / people protecting me. */
  guardians: Schema.Types.ObjectId[];
  guardedBy: Schema.Types.ObjectId[];
  /** Equipped store items by category (§4.0), mirrored from UserInventory for cheap reads. */
  equipped: Record<string, Schema.Types.ObjectId | string>;
  equippedBadge?: {
    _id?: Schema.Types.ObjectId | string;
    name?: string;
    image?: string;
    preview?: string;
    rarity?: string;
  };
  equippedFrame?: {
    _id?: Schema.Types.ObjectId | string;
    name?: string;
    image?: string;
    preview?: string;
    rarity?: string;
  };
  noble?: INoble;
  isVip?: boolean;
  hasPurchasedDiamonds?: boolean;
  role: 'admin' | 'agent' | 'host' | 'user' | 'diamond_seller';
  isAgent: boolean;
  isAdmin: boolean;
  /** Admin RBAC fields (only used on admin/employee accounts; optional & backward compatible). */
  adminLevel?: 'super_admin' | 'employee';
  adminRoleId?: Schema.Types.ObjectId | null;
  adminPermissions?: string[];
  adminDisabled?: boolean;
  adminCreatedBy?: Schema.Types.ObjectId;
  isDeveloper?: boolean;
  isDiamondSeller?: boolean;
  diamondSellerBadge?: boolean;
  agencyId?: Schema.Types.ObjectId;
  sellerType: 'none' | 'official' | 'paylor' | 'diamond_seller';
  hostBadge: 'alpha' | 'aurora' | 'none';
  hostBadgeType: 'manual' | 'auto' | 'none';
  hostBadgeAssignedAt?: Date;
  hostBadgeExpiresAt?: Date;
  verification: IVerificationState;
  faceEmbedding?: number[];
  isFaceVerified: boolean;
  isBanned: boolean;
  bannedAt?: Date;
  bannedBy?: Schema.Types.ObjectId;
  banReason?: string;
  isDeleted?: boolean;
  deletedAt?: Date;
  deletedBy?: Schema.Types.ObjectId;
  deleteReason?: string;
  /** Tokens issued before this timestamp are rejected immediately (set on ban/delete/password reset). */
  tokenValidAfter?: Date;
  paymentInfo?: {
    bybit?: { qrCode?: string; walletAddress?: string };
    binance?: { qrCode?: string; walletAddress?: string };
    bkash?: { qrCode?: string; walletAddress?: string; number?: string; phone?: string };
    nagad?: { qrCode?: string; walletAddress?: string; number?: string; phone?: string };
    rocket?: { qrCode?: string; walletAddress?: string; number?: string; phone?: string };
    [key: string]: any;
  };
  matchSubscription?: {
    active: boolean;
    startDate?: Date;
    expiresAt?: Date;
    filterMatchesRemaining: number;
    totalFilterMatches: number;
    freeCallsRemaining: number;
    totalFreeCalls: number;
  };
  following: Schema.Types.ObjectId[];
  followers: Schema.Types.ObjectId[];
  deviceId?: string;
  devices?: {
    deviceId: string;
    deviceName: string;
    isTrusted: boolean;
    isPrimary: boolean;
    ip?: string;
    location?: string;
    firstSeenAt: Date;
    lastLoginAt: Date;
  }[];
  revokedDeviceSessions?: {
    deviceId: string;
    revokedAt: Date;
  }[];
  hasLifetimeReferralCommission?: boolean;
  lifetimeReferralCommissionPercent?: number;
  totalWatchMinutes?: number;
  loginDates?: string[];
  lastLoginDateKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUserDocument>(
  {
    uid: { type: String, required: true, unique: true, index: true },
    phone: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, trim: true, default: '' },
    username: { type: String, trim: true, sparse: true, index: true },
    email: { type: String, trim: true, lowercase: true, sparse: true, index: true },
    password: { type: String, select: false },
    googleId: { type: String, sparse: true, index: true },
    facebookId: { type: String, sparse: true, index: true },
    firebaseUid: { type: String, sparse: true, index: true },
    nickname: { type: String, required: true, trim: true },
    avatar: { type: String, default: '' },
    cover: { type: String, default: '' },
    country: {
      type: String,
      default: '',
      uppercase: true,
      trim: true,
      maxlength: 2,
      index: true,
    },
    countryCode: {
      type: String,
      default: '',
      uppercase: true,
      trim: true,
      maxlength: 2,
      index: true,
    },
    countryName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
    },
    countryFlag: {
      type: String,
      default: '',
      trim: true,
      maxlength: 32,
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other', 'unspecified'],
      default: 'unspecified',
    },
    genderUpdatedAt: { type: Date },
    birthday: { type: Date },
    bio: { type: String, default: '', trim: true, maxlength: 200 },
    tags: { type: [String], default: [] },
    lastActiveAt: { type: Date, default: Date.now, index: true },
    level: { type: Number, default: 1 },
    wealthLevel: { type: Number, default: 1, min: 1, max: 100 },
    liveLevel: { type: Number, default: 1, min: 1, max: 100 },
    exp: { type: Number, default: 0 },
    wealthExp: { type: Number, default: 0, min: 0 },
    liveExp: { type: Number, default: 0, min: 0 },
    levelV2Synced: { type: Boolean, default: false },
    liveStreamSeconds: { type: Number, default: 0, min: 0 },
    liveStreamMinutes: { type: Number, default: 0, min: 0 },
    diamonds: { type: Number, default: 0 },
    coins: { type: Number, default: 0 },
    tickets: { type: Number, default: 0, min: 0 },
    honorLevel: { type: Number, default: 0, min: 0 },
    // `select: false` so the hash and plain code can never leak through a populated user.
    assetPassword: { type: String, select: false },
    assetPasswordPlain: { type: String, select: false },
    assetPasswordFailCount: { type: Number, default: 0 },
    assetPasswordLockedUntil: { type: Date },
    callPricePerMinute: { type: Number, default: 1000, min: 0 },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    referredBy: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    referralCode: { type: String, sparse: true, index: true },
    referralCount: { type: Number, default: 0, min: 0 },
    hasRedeemedReferral: { type: Boolean, default: false, index: true },
    deviceId: { type: String, index: true },
    devices: {
      type: [
        {
          deviceId: { type: String, required: true },
          deviceName: { type: String, default: 'Unknown Device' },
          isTrusted: { type: Boolean, default: false },
          isPrimary: { type: Boolean, default: false },
          ip: { type: String, default: '' },
          location: { type: String, default: '' },
          firstSeenAt: { type: Date, default: Date.now },
          lastLoginAt: { type: Date, default: Date.now },
        },
      ],
      default: undefined,
    },
    revokedDeviceSessions: {
      type: [
        {
          deviceId: { type: String, required: true },
          revokedAt: { type: Date, required: true },
        },
      ],
      default: [],
    },
    hasLifetimeReferralCommission: { type: Boolean, default: false },
    lifetimeReferralCommissionPercent: { type: Number, default: 0 },
    totalWatchMinutes: { type: Number, default: 0 },
    loginDates: { type: [String], default: [] },
    lastLoginDateKey: { type: String },
    settings: {
      notifications: {
        system: { type: Boolean, default: true },
        follow: { type: Boolean, default: true },
        gift: { type: Boolean, default: true },
        live: { type: Boolean, default: true },
      },
      privacy: {
        whoCanMessage: {
          type: String,
          enum: ['everyone', 'followers', 'friends', 'none'],
          default: 'everyone',
        },
        showVisitors: { type: Boolean, default: true },
        showOnlineStatus: { type: Boolean, default: true },
      },
      playback: {
        defaultQuality: { type: String, enum: ['low', 'medium', 'high'], default: 'high' },
        animationOn: { type: Boolean, default: true },
      },
      privilege: {
        showWealthBadge: { type: Boolean, default: true },
        showEntryEffect: { type: Boolean, default: true },
      },
    },
    blockedUsers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    guardians: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    guardedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    equipped: { type: Schema.Types.Mixed, default: {} },
    equippedBadge: { type: Schema.Types.Mixed, default: null },
    equippedFrame: { type: Schema.Types.Mixed, default: null },
    noble: {
      type: { type: String, enum: ['silver', 'gold', 'platinum', 'diamond'] },
      expiry: Date,
    },
    role: {
      type: String,
      enum: ['admin', 'agent', 'host', 'user', 'diamond_seller'],
      default: 'user',
      index: true,
    },
    isAgent: { type: Boolean, default: false },
    isAdmin: { type: Boolean, default: false },
    adminLevel: {
      type: String,
      enum: ['super_admin', 'employee'],
      index: true,
    },
    adminRoleId: { type: Schema.Types.ObjectId, ref: 'AdminRole', default: null },
    adminPermissions: { type: [String], default: undefined },
    adminDisabled: { type: Boolean, default: false },
    adminCreatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    isDeveloper: { type: Boolean, default: false },
    isDiamondSeller: { type: Boolean, default: false },
    diamondSellerBadge: { type: Boolean, default: false },
    isVip: { type: Boolean, default: false },
    hasPurchasedDiamonds: { type: Boolean, default: false },
    agencyId: { type: Schema.Types.ObjectId, ref: 'Agency', index: true },
    sellerType: {
      type: String,
      enum: ['none', 'official', 'paylor', 'diamond_seller'],
      default: 'none',
    },
    hostBadge: {
      type: String,
      enum: ['alpha', 'aurora', 'none'],
      default: 'none',
      index: true,
    },
    hostBadgeType: {
      type: String,
      enum: ['manual', 'auto', 'none'],
      default: 'none',
    },
    hostBadgeAssignedAt: { type: Date },
    hostBadgeExpiresAt: { type: Date },
    verification: {
      status: {
        type: String,
        default: 'NOT_SUBMITTED',
      },
      type: {
        type: String,
        enum: ['host', 'agency', 'user', 'agent', 'admin', 'streamer'],
        default: 'user',
      },
      verified: { type: Boolean, default: false },
      faceVerified: { type: Boolean, default: false },
      faceVerifiedAt: { type: Date },
      facePhotoUrl: { type: String },
      nidVerified: { type: Boolean, default: false },
      nidVerifiedAt: { type: Date },
      nidStatus: {
        type: String,
        default: 'NOT_SUBMITTED',
      },
      nidNumber: { type: String },
      verifiedAt: { type: Date },
      rejectionReason: { type: String },
      submittedAt: { type: Date },
      reviewedAt: { type: Date },
    },
    /** 128-dimensional normalized face embedding vector from OpenCV SFace (never exposed by default). */
    faceEmbedding: { type: [Number], select: false, default: undefined },
    isFaceVerified: { type: Boolean, default: false, index: true },
    isBanned: { type: Boolean, default: false, index: true },
    bannedAt: { type: Date },
    bannedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    banReason: { type: String, trim: true, maxlength: 500 },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    deleteReason: { type: String, trim: true, maxlength: 500 },
    tokenValidAfter: { type: Date },
    paymentInfo: {
      bybit: {
        qrCode: { type: String, default: '' },
        walletAddress: { type: String, default: '' },
      },
      binance: {
        qrCode: { type: String, default: '' },
        walletAddress: { type: String, default: '' },
      },
      bkash: {
        qrCode: { type: String, default: '' },
        walletAddress: { type: String, default: '' },
        number: { type: String, default: '' },
        phone: { type: String, default: '' },
      },
      nagad: {
        qrCode: { type: String, default: '' },
        walletAddress: { type: String, default: '' },
        number: { type: String, default: '' },
        phone: { type: String, default: '' },
      },
      rocket: {
        qrCode: { type: String, default: '' },
        walletAddress: { type: String, default: '' },
        number: { type: String, default: '' },
        phone: { type: String, default: '' },
      },
    },
    matchSubscription: {
      active: { type: Boolean, default: false },
      startDate: { type: Date },
      expiresAt: { type: Date },
      filterMatchesRemaining: { type: Number, default: 0 },
      totalFilterMatches: { type: Number, default: 100 },
      freeCallsRemaining: { type: Number, default: 0 },
      totalFreeCalls: { type: Number, default: 5 },
    },
    following: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    followers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

// Derive boolean flags from role and diamond holdings/purchases
userSchema.pre('save', function (next) {
  this.isAdmin = this.role === 'admin';
  if (this.role === 'diamond_seller' || this.sellerType === 'diamond_seller' || this.isDiamondSeller) {
    this.role = 'diamond_seller';
    this.sellerType = 'diamond_seller';
    this.isDiamondSeller = true;
    this.diamondSellerBadge = true;
    this.isAgent = true;
  }
  this.isAgent = this.role === 'agent' || this.role === 'diamond_seller';
  if (this.verification?.faceVerified) {
    this.isFaceVerified = true;
  }
  if ((this.diamonds && this.diamonds > 0) || this.hasPurchasedDiamonds || this.noble) {
    this.isVip = true;
  }
  next();
});

export const User = model<IUserDocument>('User', userSchema);
