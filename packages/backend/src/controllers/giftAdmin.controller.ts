import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Gift, GiftCategory, GiftEconomyConfig, LuckyGiftConfig } from '../models';
import { AppError } from '../middleware/errorHandler';
import { sendSuccess } from '../utils/response';
import { validateSplitConfig } from '../services/revenueSplit.service';
import { ensureGiftEconomySeeded } from '../services/giftMigration.service';
import { luckyGiftService } from '../services/luckyGift.service';

export const giftAdminController = {
  // ── Gift Categories ────────────────────────────────────────────────
  async getCategories(_req: Request, res: Response, next: NextFunction) {
    try {
      await ensureGiftEconomySeeded();
      const categories = await GiftCategory.find().sort({ sortOrder: 1, createdAt: 1 });
      sendSuccess(res, categories);
    } catch (error) {
      next(error);
    }
  },

  async createCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const { name, slug, icon, bannerText, isLuckyCategory, sortOrder, isActive } = req.body;
      if (!name || !String(name).trim()) {
        throw new AppError('Category name is required', 400);
      }
      const normalizedSlug = String(slug || name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!normalizedSlug) {
        throw new AppError('Valid category slug is required', 400);
      }
      const existing = await GiftCategory.findOne({ slug: normalizedSlug });
      if (existing) {
        throw new AppError('Category slug already exists', 409);
      }
      const category = await GiftCategory.create({
        slug: normalizedSlug,
        name: String(name).trim(),
        icon: icon ? String(icon).trim() : '',
        bannerText: bannerText ? String(bannerText).trim() : '',
        isLuckyCategory: Boolean(isLuckyCategory),
        isSystem: false,
        sortOrder: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 10,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
      });
      res.locals.auditTargetId = category._id.toString();
      res.locals.auditAfter = category.toObject();
      sendSuccess(res, category, 'Category created', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const existing = await GiftCategory.findById(req.params.id);
      if (!existing) throw new AppError('Category not found', 404);
      res.locals.auditBefore = existing.toObject();

      const { name, icon, bannerText, isLuckyCategory, sortOrder, isActive } = req.body;
      if (name !== undefined) existing.name = String(name).trim();
      if (icon !== undefined) existing.icon = String(icon).trim();
      if (bannerText !== undefined) existing.bannerText = String(bannerText).trim();
      if (sortOrder !== undefined && Number.isFinite(Number(sortOrder))) existing.sortOrder = Number(sortOrder);
      if (isActive !== undefined) existing.isActive = Boolean(isActive);
      if (isLuckyCategory !== undefined && !existing.isSystem) {
        existing.isLuckyCategory = Boolean(isLuckyCategory);
      }
      await existing.save();

      // Keep gifts in this category aligned with isLuckyCategory
      await Gift.updateMany(
        { categoryId: existing._id },
        { $set: { isLucky: existing.isLuckyCategory } }
      );

      res.locals.auditTargetId = existing._id.toString();
      res.locals.auditAfter = existing.toObject();
      sendSuccess(res, existing, 'Category updated');
    } catch (error) {
      next(error);
    }
  },

  async reorderCategories(req: Request, res: Response, next: NextFunction) {
    try {
      const { orderedIds } = req.body as { orderedIds?: string[] };
      if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
        throw new AppError('orderedIds array is required', 400);
      }
      await Promise.all(
        orderedIds.map((id, idx) =>
          mongoose.Types.ObjectId.isValid(id)
            ? GiftCategory.updateOne({ _id: id }, { $set: { sortOrder: idx + 1 } })
            : Promise.resolve()
        )
      );
      const updated = await GiftCategory.find().sort({ sortOrder: 1, createdAt: 1 });
      sendSuccess(res, updated, 'Categories reordered');
    } catch (error) {
      next(error);
    }
  },

  async toggleCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const cat = await GiftCategory.findById(req.params.id);
      if (!cat) throw new AppError('Category not found', 404);
      res.locals.auditBefore = { isActive: cat.isActive };
      cat.isActive = !cat.isActive;
      await cat.save();
      res.locals.auditTargetId = cat._id.toString();
      res.locals.auditAfter = { isActive: cat.isActive };
      sendSuccess(res, cat, `Category ${cat.isActive ? 'enabled' : 'disabled'}`);
    } catch (error) {
      next(error);
    }
  },

  // ── Gifts (Upgraded with category + soft-disable) ──────────────────
  async getGifts(req: Request, res: Response, next: NextFunction) {
    try {
      await ensureGiftEconomySeeded();
      const filter: Record<string, any> = {};
      if (req.query.categoryId && mongoose.Types.ObjectId.isValid(String(req.query.categoryId))) {
        filter.categoryId = req.query.categoryId;
      }
      if (req.query.includeDeleted !== 'true') {
        filter.deletedAt = null;
      }
      const gifts = await Gift.find(filter)
        .populate('categoryId', 'slug name isLuckyCategory isActive')
        .sort({ priceDiamonds: -1, order: 1, createdAt: -1 })
        .lean();
      sendSuccess(res, gifts.map((g: any) => ({ ...g, isNew: Boolean(g.isNewGift) })));
    } catch (error) {
      next(error);
    }
  },

  async createGift(req: Request, res: Response, next: NextFunction) {
    try {
      await ensureGiftEconomySeeded();
      const body = { ...req.body };

      let category = body.categoryId && mongoose.Types.ObjectId.isValid(String(body.categoryId))
        ? await GiftCategory.findById(body.categoryId)
        : null;

      if (!category) {
        category = await GiftCategory.findOne({ slug: body.isLucky ? 'lucky' : 'gift' });
      }
      if (!category) throw new AppError('Gift category not found', 404);

      body.categoryId = category._id;
      // Enforce invariant: Lucky gifts belong ONLY to Lucky category, normal gifts never marked isLucky
      body.isLucky = Boolean(category.isLuckyCategory);
      if (body.isNew !== undefined) {
        body.isNewGift = Boolean(body.isNew);
        delete body.isNew;
      }
      if (body.newUntil === '') body.newUntil = null;
      body.deletedAt = null;

      const gift = await Gift.create(body);
      const populated: any = await Gift.findById(gift._id).populate('categoryId', 'slug name isLuckyCategory isActive').lean();
      res.locals.auditTargetId = gift._id.toString();
      res.locals.auditAfter = gift.toObject();
      sendSuccess(res, populated ? { ...populated, isNew: Boolean(populated.isNewGift) } : gift, 'Gift created', 201);
    } catch (error) {
      next(error);
    }
  },

  async updateGift(req: Request, res: Response, next: NextFunction) {
    try {
      const existing = await Gift.findById(req.params.id);
      if (!existing) throw new AppError('Gift not found', 404);
      res.locals.auditBefore = existing.toObject();

      const updates: Record<string, any> = { ...req.body };
      if (updates.isNew !== undefined) {
        updates.isNewGift = Boolean(updates.isNew);
        delete updates.isNew;
      }
      if (updates.newUntil === '') updates.newUntil = null;

      if (updates.categoryId && mongoose.Types.ObjectId.isValid(String(updates.categoryId))) {
        const category = await GiftCategory.findById(updates.categoryId);
        if (!category) throw new AppError('Gift category not found', 404);
        updates.isLucky = Boolean(category.isLuckyCategory);
      } else if (existing.categoryId) {
        const currentCategory = await GiftCategory.findById(existing.categoryId);
        if (currentCategory) {
          updates.isLucky = Boolean(currentCategory.isLuckyCategory);
        }
      }

      const gift: any = await Gift.findByIdAndUpdate(
        req.params.id,
        { $set: updates },
        { new: true }
      ).populate('categoryId', 'slug name isLuckyCategory isActive').lean();

      res.locals.auditTargetId = req.params.id;
      res.locals.auditAfter = gift;
      sendSuccess(res, gift ? { ...gift, isNew: Boolean(gift.isNewGift) } : gift, 'Gift updated');
    } catch (error) {
      next(error);
    }
  },

  async softDeleteGift(req: Request, res: Response, next: NextFunction) {
    try {
      const existing = await Gift.findById(req.params.id);
      if (!existing) throw new AppError('Gift not found', 404);
      res.locals.auditBefore = { isActive: existing.isActive, deletedAt: existing.deletedAt };

      existing.isActive = false;
      existing.deletedAt = new Date();
      await existing.save();

      res.locals.auditTargetId = existing._id.toString();
      res.locals.auditAfter = { isActive: false, deletedAt: existing.deletedAt };
      sendSuccess(res, existing, 'Gift soft-disabled');
    } catch (error) {
      next(error);
    }
  },

  // ── Economy Config (Revenue Split, Presets, Levels, Global Feed) ───
  async getEconomyConfig(_req: Request, res: Response, next: NextFunction) {
    try {
      const config = await GiftEconomyConfig.getConfig();
      sendSuccess(res, config);
    } catch (error) {
      next(error);
    }
  },

  async updateEconomyConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const config = await GiftEconomyConfig.getConfig();
      res.locals.auditBefore = config.toObject();

      const { revenueSplit, quantityPresets, maxComboBurst, roomLevel, globalFeed } = req.body;

      if (revenueSplit) {
        config.revenueSplit = validateSplitConfig(revenueSplit);
      }

      if (Array.isArray(quantityPresets) && quantityPresets.length > 0) {
        const cleaned = quantityPresets
          .map((n: any) => Math.floor(Number(n)))
          .filter((n: number) => Number.isFinite(n) && n >= 1 && n <= 999);
        if (cleaned.length === 0) throw new AppError('Invalid quantity presets', 400);
        config.quantityPresets = Array.from(new Set(cleaned)).sort((a, b) => a - b);
      }

      if (maxComboBurst !== undefined) {
        const max = Math.floor(Number(maxComboBurst));
        if (!Number.isFinite(max) || max < 1 || max > 200) {
          throw new AppError('maxComboBurst must be between 1 and 200', 400);
        }
        config.maxComboBurst = max;
      }

      if (roomLevel) {
        if (roomLevel.resetMode && ['never', 'daily', 'per_session'].includes(roomLevel.resetMode)) {
          config.roomLevel.resetMode = roomLevel.resetMode;
        }
        if (Array.isArray(roomLevel.thresholds) && roomLevel.thresholds.length > 0) {
          config.roomLevel.thresholds = roomLevel.thresholds
            .map((t: any) => ({
              level: Math.max(1, Math.floor(Number(t.level))),
              xpRequired: Math.max(0, Math.floor(Number(t.xpRequired))),
            }))
            .sort((a: any, b: any) => a.level - b.level);
        }
      }

      if (globalFeed) {
        config.globalFeed = {
          enabled: globalFeed.enabled !== undefined ? Boolean(globalFeed.enabled) : config.globalFeed.enabled,
          luckyGiftWinThreshold:
            globalFeed.luckyGiftWinThreshold !== undefined
              ? Math.max(0, Number(globalFeed.luckyGiftWinThreshold))
              : config.globalFeed.luckyGiftWinThreshold,
          luckySpinWinThreshold:
            globalFeed.luckySpinWinThreshold !== undefined
              ? Math.max(0, Number(globalFeed.luckySpinWinThreshold))
              : config.globalFeed.luckySpinWinThreshold,
          gameWinThreshold:
            globalFeed.gameWinThreshold !== undefined
              ? Math.max(0, Number(globalFeed.gameWinThreshold))
              : config.globalFeed.gameWinThreshold,
          hostOnFireEnabled:
            globalFeed.hostOnFireEnabled !== undefined
              ? Boolean(globalFeed.hostOnFireEnabled)
              : config.globalFeed.hostOnFireEnabled,
          throttleMs:
            globalFeed.throttleMs !== undefined
              ? Math.max(0, Math.min(10000, Number(globalFeed.throttleMs)))
              : config.globalFeed.throttleMs,
        };
      }

      await config.save();
      res.locals.auditTargetId = config._id.toString();
      res.locals.auditAfter = config.toObject();
      sendSuccess(res, config, 'Economy configuration updated');
    } catch (error) {
      next(error);
    }
  },

  // ── Lucky Gift Config, Kill Switch, Per-Gift Rules & RTP Report ────
  async getLuckyConfig(_req: Request, res: Response, next: NextFunction) {
    try {
      const globalConfig = await luckyGiftService.getGlobalConfig();
      const giftOverrides = await LuckyGiftConfig.find({ scope: 'gift' })
        .populate('giftId', 'name icon priceDiamonds isActive')
        .lean();
      sendSuccess(res, { global: globalConfig, giftConfigs: giftOverrides });
    } catch (error) {
      next(error);
    }
  },

  async updateLuckyConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const globalConfig = await luckyGiftService.getGlobalConfig();
      res.locals.auditBefore = globalConfig.toObject();

      const {
        enabled,
        killSwitch,
        rtpPercent,
        minMultiplier,
        maxMultiplier,
        dropCountMin,
        dropCountMax,
        bigWinThreshold,
        prizeTiers,
        streakBoostEnabled,
      } = req.body;

      if (enabled !== undefined) globalConfig.enabled = Boolean(enabled);
      if (killSwitch !== undefined) globalConfig.killSwitch = Boolean(killSwitch);
      if (rtpPercent !== undefined) {
        const rtp = Number(rtpPercent);
        if (!Number.isFinite(rtp) || rtp < 1 || rtp > 99) {
          throw new AppError('rtpPercent must be between 1 and 99', 400);
        }
        globalConfig.rtpPercent = rtp;
      }
      if (minMultiplier !== undefined) globalConfig.minMultiplier = Math.min(1, Math.max(0, Number(minMultiplier)));
      if (maxMultiplier !== undefined) globalConfig.maxMultiplier = Math.min(1, Math.max(globalConfig.minMultiplier, Number(maxMultiplier)));
      if (dropCountMin !== undefined) globalConfig.dropCountMin = Math.min(5, Math.max(1, Math.floor(Number(dropCountMin))));
      if (dropCountMax !== undefined) globalConfig.dropCountMax = Math.min(5, Math.max(globalConfig.dropCountMin, Math.floor(Number(dropCountMax))));
      if (bigWinThreshold !== undefined) globalConfig.bigWinThreshold = Math.max(0, Number(bigWinThreshold));
      if (streakBoostEnabled !== undefined) globalConfig.streakBoostEnabled = Boolean(streakBoostEnabled);
      if (Array.isArray(prizeTiers) && prizeTiers.length > 0) {
        globalConfig.prizeTiers = prizeTiers.map((t: any) => ({
          multiplier: Math.min(1, Math.max(0, Number(t.multiplier))),
          weight: Math.max(0, Number(t.weight)),
        }));
      }

      await globalConfig.save();
      res.locals.auditTargetId = globalConfig._id.toString();
      res.locals.auditAfter = globalConfig.toObject();
      sendSuccess(res, globalConfig, 'Lucky gift config updated');
    } catch (error) {
      next(error);
    }
  },

  async toggleLuckyKillSwitch(req: Request, res: Response, next: NextFunction) {
    try {
      const globalConfig = await luckyGiftService.getGlobalConfig();
      res.locals.auditBefore = { killSwitch: globalConfig.killSwitch };
      globalConfig.killSwitch = req.body.killSwitch !== undefined ? Boolean(req.body.killSwitch) : !globalConfig.killSwitch;
      await globalConfig.save();
      res.locals.auditTargetId = globalConfig._id.toString();
      res.locals.auditAfter = { killSwitch: globalConfig.killSwitch };
      sendSuccess(
        res,
        { killSwitch: globalConfig.killSwitch },
        globalConfig.killSwitch ? 'Emergency Lucky Gift Kill Switch ACTIVATED' : 'Lucky Gifts re-enabled'
      );
    } catch (error) {
      next(error);
    }
  },

  async upsertGiftLuckyConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const { giftId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(giftId)) throw new AppError('Invalid giftId', 400);
      const gift = await Gift.findById(giftId);
      if (!gift) throw new AppError('Gift not found', 404);

      const existing = await LuckyGiftConfig.findOne({ scope: 'gift', giftId });
      res.locals.auditBefore = existing ? existing.toObject() : null;

      const payload: Record<string, any> = { scope: 'gift', giftId: gift._id };
      if (req.body.enabled !== undefined) payload.enabled = Boolean(req.body.enabled);
      if (req.body.rtpPercent !== undefined) {
        const rtp = Number(req.body.rtpPercent);
        if (!Number.isFinite(rtp) || rtp < 1 || rtp > 99) throw new AppError('rtpPercent must be 1..99', 400);
        payload.rtpPercent = rtp;
      }
      if (req.body.minMultiplier !== undefined) payload.minMultiplier = Math.min(1, Math.max(0, Number(req.body.minMultiplier)));
      if (req.body.maxMultiplier !== undefined) payload.maxMultiplier = Math.min(1, Math.max(0, Number(req.body.maxMultiplier)));
      if (req.body.dropCountMin !== undefined) payload.dropCountMin = Math.min(5, Math.max(1, Math.floor(Number(req.body.dropCountMin))));
      if (req.body.dropCountMax !== undefined) payload.dropCountMax = Math.min(5, Math.max(1, Math.floor(Number(req.body.dropCountMax))));
      if (req.body.bigWinThreshold !== undefined) payload.bigWinThreshold = Math.max(0, Number(req.body.bigWinThreshold));
      if (req.body.streakBoostEnabled !== undefined) payload.streakBoostEnabled = Boolean(req.body.streakBoostEnabled);
      if (Array.isArray(req.body.prizeTiers) && req.body.prizeTiers.length > 0) {
        payload.prizeTiers = req.body.prizeTiers.map((t: any) => ({
          multiplier: Math.min(1, Math.max(0, Number(t.multiplier))),
          weight: Math.max(0, Number(t.weight)),
        }));
      }

      const updated = await LuckyGiftConfig.findOneAndUpdate(
        { scope: 'gift', giftId: gift._id },
        { $set: payload },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      res.locals.auditTargetId = updated._id.toString();
      res.locals.auditAfter = updated.toObject();
      sendSuccess(res, updated, 'Per-gift lucky config saved');
    } catch (error) {
      next(error);
    }
  },

  async simulateLuckyRtp(req: Request, res: Response, next: NextFunction) {
    try {
      const globalConfig = await luckyGiftService.getGlobalConfig();
      const result = luckyGiftService.simulateRtp({
        totalCost: Number(req.body.totalCost) || 1000,
        rtpPercent: Number(req.body.rtpPercent) || globalConfig.rtpPercent,
        minMultiplier: Number(req.body.minMultiplier ?? globalConfig.minMultiplier),
        maxMultiplier: Number(req.body.maxMultiplier ?? globalConfig.maxMultiplier),
        dropCountMin: Number(req.body.dropCountMin || globalConfig.dropCountMin),
        dropCountMax: Number(req.body.dropCountMax || globalConfig.dropCountMax),
        prizeTiers: Array.isArray(req.body.prizeTiers) && req.body.prizeTiers.length > 0 ? req.body.prizeTiers : globalConfig.prizeTiers,
        iterations: Number(req.body.iterations) || 5000,
      });
      sendSuccess(res, result);
    } catch (error) {
      next(error);
    }
  },

  async getLuckyReport(req: Request, res: Response, next: NextFunction) {
    try {
      const report = await luckyGiftService.getReport({
        from: req.query.from ? String(req.query.from) : undefined,
        to: req.query.to ? String(req.query.to) : undefined,
        giftId: req.query.giftId ? String(req.query.giftId) : undefined,
      });
      sendSuccess(res, report);
    } catch (error) {
      next(error);
    }
  },
};
