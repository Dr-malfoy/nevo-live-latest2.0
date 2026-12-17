import { Gift, GiftCategory, GiftEconomyConfig, LuckyGiftConfig } from '../models';

let seededOnce = false;

/**
 * Idempotent bootstrap/migration:
 * 1. Ensures default categories (`gift`, `lucky`, `fan-club`) exist.
 * 2. Backfills any existing Gift documents lacking `categoryId` into `gift` with `isLucky: false`.
 * 3. Ensures singleton `GiftEconomyConfig` and global `LuckyGiftConfig` exist.
 */
export async function ensureGiftEconomySeeded(force = false): Promise<{
  categoriesEnsured: number;
  giftsBackfilled: number;
}> {
  if (seededOnce && !force) {
    return { categoriesEnsured: 0, giftsBackfilled: 0 };
  }

  const defaults = [
    {
      slug: 'gift',
      name: 'Gift',
      icon: '🎁',
      bannerText: 'Send gifts to support your favorite host',
      isLuckyCategory: false,
      isSystem: true,
      sortOrder: 1,
      isActive: true,
    },
    {
      slug: 'lucky',
      name: 'Lucky',
      icon: '🍀',
      bannerText: 'RTP: 96% · Random coin payback on every send!',
      isLuckyCategory: true,
      isSystem: true,
      sortOrder: 2,
      isActive: true,
    },
    {
      slug: 'fan-club',
      name: 'Fan Club',
      icon: '💎',
      bannerText: 'Exclusive gifts for Fan Club supporters',
      isLuckyCategory: false,
      isSystem: true,
      sortOrder: 3,
      isActive: true,
    },
  ];

  let categoriesEnsured = 0;
  for (const cat of defaults) {
    const existing = await GiftCategory.findOne({ slug: cat.slug });
    if (!existing) {
      await GiftCategory.create(cat);
      categoriesEnsured++;
    }
  }

  const defaultGiftCategory = await GiftCategory.findOne({ slug: 'gift' });
  let giftsBackfilled = 0;

  if (defaultGiftCategory) {
    const res = await Gift.updateMany(
      { $or: [{ categoryId: { $exists: false } }, { categoryId: null }] },
      { $set: { categoryId: defaultGiftCategory._id, isLucky: false } }
    );
    giftsBackfilled = res.modifiedCount || 0;
  }

  // Ensure singleton configs exist
  await GiftEconomyConfig.getConfig();
  const globalLucky = await LuckyGiftConfig.findOne({ scope: 'global' });
  if (!globalLucky) {
    await LuckyGiftConfig.create({ scope: 'global' });
  }

  seededOnce = true;
  return { categoriesEnsured, giftsBackfilled };
}
