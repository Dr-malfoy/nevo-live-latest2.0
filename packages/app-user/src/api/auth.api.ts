import client, { getDeviceId, getDeviceName } from './client';
import type { ApiResponse } from '../types';

export const PENDING_REFERRAL_KEY = 'pending_referral_code';

export function getPendingReferralCode(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = localStorage.getItem(PENDING_REFERRAL_KEY);
  const clean = raw ? raw.trim().toUpperCase() : '';
  return clean || undefined;
}

export function setPendingReferralCode(code?: string) {
  if (typeof window === 'undefined') return;
  const clean = code ? code.trim().toUpperCase() : '';
  if (clean) {
    localStorage.setItem(PENDING_REFERRAL_KEY, clean);
  }
}

export function clearPendingReferralCode() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(PENDING_REFERRAL_KEY);
}

export interface SendOtpResponseData {
  phone: string;
  channel: 'sms' | 'whatsapp';
  cooldownSeconds: number;
  expiresInSeconds: number;
  devOtp?: string;
}

export interface VerifyOtpOnlyResponseData {
  phone: string;
  verificationToken: string;
}

export interface SearchAccountResponseData {
  uid: string;
  nickname: string;
  username?: string;
  avatar?: string;
  phone: string;
  rawPhone: string;
  email?: string;
}

export const authApi = {
  searchAccount: (query: string) =>
    client.post<ApiResponse<SearchAccountResponseData>>('/auth/search-account', { query }),

  sendOtp: (phone: string, channel: 'sms' | 'whatsapp' = 'sms', purpose: 'signup' | 'login' | 'reset_password' = 'signup') =>
    client.post<ApiResponse<SendOtpResponseData>>('/auth/send-otp', { phone, channel, purpose }),

  resendOtp: (phone: string, channel: 'sms' | 'whatsapp' = 'sms', purpose: 'signup' | 'login' | 'reset_password' = 'signup') =>
    client.post<ApiResponse<SendOtpResponseData>>('/auth/resend-otp', { phone, channel, purpose }),

  verifyOtpOnly: (phone: string, code: string, purpose: 'signup' | 'login' | 'reset_password' = 'signup') =>
    client.post<ApiResponse<VerifyOtpOnlyResponseData>>('/auth/verify-otp', { phone, code, purpose }),

  verifyOtp: (phone: string, code?: string, idToken?: string, purpose: 'signup' | 'login' | 'reset_password' = 'login') =>
    client.post<ApiResponse<{ token: string; user: any }>>('/auth/verify-otp', {
      phone,
      code,
      idToken,
      purpose,
      deviceId: getDeviceId(),
      deviceName: getDeviceName(),
    }),

  verifyFace: (formData: FormData) =>
    client.post<
      ApiResponse<{
        status: 'unique';
        verified: boolean;
        faceVerificationToken: string;
        faceEmbedding: number[];
        facePhotoUrl: string;
      }>
    >('/auth/verify-face', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),

  passwordLogin: (identifier: string, password: string) =>
    client.post<ApiResponse<{ token: string; user: any }>>('/auth/login', {
      phone: identifier,
      identifier,
      password,
      deviceId: getDeviceId(),
      deviceName: getDeviceName(),
    }),

  googleLogin: (idToken: string, country?: string, referralCode?: string) =>
    client.post<ApiResponse<{ token: string; user: any }>>('/auth/google', {
      idToken,
      country,
      referralCode: (referralCode || getPendingReferralCode() || undefined),
      deviceId: getDeviceId(),
      deviceName: getDeviceName(),
    }),

  facebookLogin: (idToken?: string, accessToken?: string, country?: string, referralCode?: string) =>
    client.post<ApiResponse<{ token: string; user: any }>>('/auth/facebook', {
      idToken,
      accessToken,
      country,
      referralCode: (referralCode || getPendingReferralCode() || undefined),
      deviceId: getDeviceId(),
      deviceName: getDeviceName(),
    }),

  register: (
    payload:
      | FormData
      | {
          fullName: string;
          username?: string;
          phone?: string;
          email?: string;
          country?: string;
          nickname?: string;
          password?: string;
          confirmPassword?: string;
          dob?: string;
          birthday?: string;
          gender?: 'male' | 'female' | 'other' | 'unspecified';
          inviteCode?: string;
          inviter?: string;
          verificationToken?: string;
          idToken?: string;
          code?: string;
          deviceId?: string;
          deviceName?: string;
          faceVerificationToken?: string;
          faceEmbedding?: number[];
        }
  ) =>
    payload instanceof FormData
      ? client.post<ApiResponse<{ token: string; user: any }>>('/auth/register', payload, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      : client.post<ApiResponse<{ token: string; user: any }>>('/auth/register', {
          ...payload,
          deviceId: payload.deviceId || getDeviceId(),
          deviceName: payload.deviceName || getDeviceName(),
        }),

  devLogin: (phone: string, nickname?: string) =>
    client.post<ApiResponse<{ token: string; user: any }>>('/auth/dev', {
      phone,
      nickname,
      deviceId: getDeviceId(),
      deviceName: getDeviceName(),
    }),

  resetPassword: (payload: {
    phone: string;
    newPassword: string;
    code?: string;
    idToken?: string;
    verificationToken?: string;
  }) =>
    client.post<ApiResponse>('/auth/reset-password', payload),
};

