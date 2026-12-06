import { z } from 'zod';

const coerceBoolean = (defaultValue?: boolean) =>
  z.preprocess((val) => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
      if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === '') {
        return defaultValue !== undefined && normalized === '' ? defaultValue : false;
      }
    }
    return val;
  }, z.boolean());

const apkUrlSchema = z
  .string()
  .trim()
  .min(1, 'apkUrl is required')
  .max(2048, 'apkUrl is too long')
  .refine(
    (val) => /^https?:\/\/.+/i.test(val) || /^\/uploads\/apks\/Navo_Live_v\d+\.apk$/.test(val),
    'apkUrl must be an http(s):// URL or a valid /uploads/apks/ path'
  );

const sha256OptionalSchema = z
  .string()
  .trim()
  .refine((val) => val === '' || /^[a-fA-F0-9]{64}$/.test(val), 'sha256 must be a 64-character hex string');

export const createAppReleaseSchema = z.object({
  versionCode: z.coerce
    .number({ invalid_type_error: 'versionCode must be a number' })
    .int('versionCode must be an integer')
    .positive('versionCode must be greater than 0'),
  versionName: z
    .string()
    .trim()
    .min(1, 'versionName is required')
    .max(50, 'versionName must be 50 characters or fewer')
    .regex(/^[a-zA-Z0-9._-]+$/, 'versionName may only contain letters, numbers, dots, underscores, and hyphens'),
  changelog: z.string().trim().max(5000, 'changelog must be 5000 characters or fewer').default(''),
  forceUpdate: coerceBoolean(false).default(false),
  minSupportedVersionCode: z.coerce
    .number({ invalid_type_error: 'minSupportedVersionCode must be a number' })
    .int('minSupportedVersionCode must be an integer')
    .min(0, 'minSupportedVersionCode must be 0 or greater')
    .default(0),
  isActive: coerceBoolean(true).default(true),
  sendNotification: coerceBoolean(true).default(true),
});

export const createExternalAppReleaseSchema = createAppReleaseSchema.extend({
  apkUrl: z
    .string()
    .trim()
    .min(1, 'apkUrl is required')
    .max(2048, 'apkUrl is too long')
    .refine((val) => /^https?:\/\/.+/i.test(val), 'apkUrl must start with https:// or http://'),
  sha256: sha256OptionalSchema.optional().default(''),
  fileSize: z.coerce.number().int().min(0).optional().default(0),
});

export const updateAppReleaseSchema = z
  .object({
    apkUrl: apkUrlSchema.optional(),
    sha256: sha256OptionalSchema.optional(),
    changelog: z.string().trim().max(5000, 'changelog must be 5000 characters or fewer').optional(),
    forceUpdate: z.boolean().optional(),
    minSupportedVersionCode: z
      .number()
      .int('minSupportedVersionCode must be an integer')
      .min(0, 'minSupportedVersionCode must be 0 or greater')
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type CreateAppReleaseInput = z.infer<typeof createAppReleaseSchema>;
export type CreateExternalAppReleaseInput = z.infer<typeof createExternalAppReleaseSchema>;
export type UpdateAppReleaseInput = z.infer<typeof updateAppReleaseSchema>;
