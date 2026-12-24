import dotenv from 'dotenv';
import path from 'path';

// Load environment variables from environment or .env file across potential locations
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'packages/backend/.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

// Parse Cloudinary credentials (supports individual vars OR unified CLOUDINARY_URL)
let cloudinaryCloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
let cloudinaryApiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
let cloudinaryApiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

if (process.env.CLOUDINARY_URL && (!cloudinaryCloudName || !cloudinaryApiKey || !cloudinaryApiSecret)) {
  try {
    const parsed = new URL(process.env.CLOUDINARY_URL);
    cloudinaryCloudName = parsed.hostname || cloudinaryCloudName;
    cloudinaryApiKey = decodeURIComponent(parsed.username || '') || cloudinaryApiKey;
    cloudinaryApiSecret = decodeURIComponent(parsed.password || '') || cloudinaryApiSecret;
  } catch {
    const match = process.env.CLOUDINARY_URL.match(/^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/);
    if (match) {
      cloudinaryApiKey = match[1];
      cloudinaryApiSecret = match[2];
      cloudinaryCloudName = match[3];
    }
  }
}

const defaultFaceServiceUrl = process.env.RENDER
  ? 'https://navolive-face-service.onrender.com'
  : 'http://127.0.0.1:8001';
const rawFaceServiceUrl = (
  process.env.FACE_AI_SERVICE_URL ||
  process.env.FACE_SERVICE_URL ||
  defaultFaceServiceUrl
)
  .trim()
  .replace(/\/+$/, '');
const normalizedFaceServiceUrl = /^https?:\/\//i.test(rawFaceServiceUrl)
  ? rawFaceServiceUrl
  : `http://${rawFaceServiceUrl}`;

export const env = {
  port: parseInt(process.env.PORT || '5000', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/bogolive',
  clientUrl: process.env.CLIENT_URL || 'https://navolive-app-user-jq5o.onrender.com',
  nodeEnv: process.env.NODE_ENV || 'development',

  jwtSecret: process.env.JWT_SECRET || 'bogolive-jwt-secret-key-change-in-production',

  agora: {
    appId: process.env.AGORA_APP_ID || '',
    appCertificate: process.env.AGORA_APP_CERTIFICATE || '',
    appCertificateSecondary: process.env.AGORA_APP_CERTIFICATE_SECONDARY || '',
  },

  firebaseServiceAccount: process.env.FIREBASE_SERVICE_ACCOUNT || '',

  faceService: {
    url: normalizedFaceServiceUrl,
    similarityThreshold: parseFloat(process.env.FACE_SIMILARITY_THRESHOLD || '0.45') || 0.45,
    timeoutMs: parseInt(process.env.FACE_SERVICE_TIMEOUT_MS || '30000', 10) || 30000,
  },

  cloudinary: {
    cloudName: cloudinaryCloudName,
    apiKey: cloudinaryApiKey,
    apiSecret: cloudinaryApiSecret,
    isConfigured: Boolean(cloudinaryCloudName && cloudinaryApiKey && cloudinaryApiSecret),
  },

  apkStorage: {
    driver: (process.env.APK_STORAGE_DRIVER === 's3' ? 's3' : 'local') as 'local' | 's3',
    uploadDir: process.env.APK_UPLOAD_DIR
      ? path.resolve(process.env.APK_UPLOAD_DIR)
      : path.resolve(__dirname, '../../uploads/apks'),
    maxSizeMb: Math.max(1, parseInt(process.env.APK_MAX_SIZE_MB || '300', 10) || 300),
    publicSiteUrl: (process.env.PUBLIC_SITE_URL || 'https://www.navoapp.shop').replace(/\/+$/, ''),
    s3: {
      endpoint: (process.env.S3_ENDPOINT || '').trim(),
      bucket: (process.env.S3_BUCKET || '').trim(),
      region: (process.env.S3_REGION || 'auto').trim(),
      accessKeyId: (process.env.S3_ACCESS_KEY_ID || '').trim(),
      secretAccessKey: (process.env.S3_SECRET_ACCESS_KEY || '').trim(),
      publicBaseUrl: (process.env.S3_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, ''),
    },
  },
} as const;

const required = (key: string, value: string | undefined): string => {
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
};

export const getRequired = (key: keyof typeof env): string => {
  return required(key, process.env[key]);
};
