export const SPECIAL_DEV_UID = '168025';
export const DEV_AVATAR_FRAME_SVGA = '/assest/profile_avater/dev_frame.svga';
export const DEV_NAMEPLATE_SVGA = '/assest/nameplate/system_developer_nameplate.svga';

export function isSpecialDevAccount(userOrId: unknown): boolean {
  if (userOrId == null) return false;
  if (typeof userOrId === 'string' || typeof userOrId === 'number') {
    return String(userOrId).trim() === SPECIAL_DEV_UID;
  }
  if (typeof userOrId === 'object') {
    const obj = userOrId as Record<string, unknown>;
    return (
      String(obj.uid ?? '').trim() === SPECIAL_DEV_UID ||
      String(obj._id ?? '').trim() === SPECIAL_DEV_UID ||
      String(obj.id ?? '').trim() === SPECIAL_DEV_UID
    );
  }
  return false;
}
