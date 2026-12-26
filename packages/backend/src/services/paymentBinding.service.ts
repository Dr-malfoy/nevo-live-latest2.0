import mongoose from 'mongoose';
import { PaymentMethodTemplate, BoundPaymentMethod, User } from '../models';
import { AppError } from '../middleware/errorHandler';

async function resolveOwnerTypeForUser(userId: string): Promise<'agent' | 'user'> {
  const user = await User.findById(userId).select('role isAgent sellerType isDiamondSeller').lean();
  if (!user) throw new AppError('User not found', 404);
  if (
    user.role === 'agent' ||
    user.role === 'diamond_seller' ||
    user.isAgent === true ||
    user.sellerType === 'diamond_seller' ||
    (user as any).isDiamondSeller === true
  ) {
    return 'agent';
  }
  return 'user';
}

export const paymentBindingService = {
  // ─── Master Payment Method Templates (Admin) ─────────────────────────

  async getAllTemplates() {
    return PaymentMethodTemplate.find().sort({ createdAt: 1 }).lean();
  },

  async getActiveTemplates() {
    return PaymentMethodTemplate.find({ isActive: true }).sort({ createdAt: 1 }).lean();
  },

  async createTemplate(data: { name: string; logoUrl?: string; isActive?: boolean }) {
    const name = (data.name || '').trim();
    if (!name) throw new AppError('Payment method name is required', 400);

    const existing = await PaymentMethodTemplate.findOne({
      name: { $regex: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });
    if (existing) {
      throw new AppError('A payment method template with this name already exists', 400);
    }

    return PaymentMethodTemplate.create({
      name,
      logoUrl: data.logoUrl || '',
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
    });
  },

  async updateTemplate(
    id: string,
    data: { name?: string; logoUrl?: string; isActive?: boolean }
  ) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid template ID', 400);
    }
    const template = await PaymentMethodTemplate.findById(id);
    if (!template) throw new AppError('Payment method template not found', 404);

    if (data.name !== undefined) {
      const trimmed = data.name.trim();
      if (!trimmed) throw new AppError('Payment method name cannot be empty', 400);
      template.name = trimmed;
    }
    if (data.logoUrl !== undefined) {
      template.logoUrl = data.logoUrl;
    }
    if (data.isActive !== undefined) {
      template.isActive = Boolean(data.isActive);
    }

    await template.save();
    return template;
  },

  async deleteTemplate(id: string) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid template ID', 400);
    }
    const template = await PaymentMethodTemplate.findByIdAndDelete(id);
    if (!template) throw new AppError('Payment method template not found', 404);

    // Cascade delete any bound methods referencing this template
    await BoundPaymentMethod.deleteMany({ templateId: id });
    return { deleted: true };
  },

  // ─── NevoLive Official Bindings (Admin) ──────────────────────────────

  async getOfficialBindings() {
    return BoundPaymentMethod.find({ ownerType: 'official', ownerId: null })
      .populate('templateId', 'name logoUrl isActive')
      .sort({ createdAt: 1 })
      .lean();
  },

  async createOfficialBinding(data: {
    templateId: string;
    accountNumber: string;
    accountType?: string;
    instructions?: string;
    isActive?: boolean;
  }) {
    if (!mongoose.Types.ObjectId.isValid(data.templateId)) {
      throw new AppError('Invalid payment method template ID', 400);
    }
    const template = await PaymentMethodTemplate.findById(data.templateId);
    if (!template) throw new AppError('Payment method template not found', 404);

    const accountNumber = (data.accountNumber || '').trim();
    if (!accountNumber) throw new AppError('Account number / wallet address is required', 400);

    return BoundPaymentMethod.create({
      templateId: template._id,
      ownerType: 'official',
      ownerId: null,
      accountNumber,
      accountType: (data.accountType || '').trim(),
      instructions: (data.instructions || '').trim(),
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
    });
  },

  async updateOfficialBinding(
    id: string,
    data: {
      templateId?: string;
      accountNumber?: string;
      accountType?: string;
      instructions?: string;
      isActive?: boolean;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid binding ID', 400);
    }
    const binding = await BoundPaymentMethod.findOne({
      _id: id,
      ownerType: 'official',
      ownerId: null,
    });
    if (!binding) throw new AppError('Official payment binding not found', 404);

    if (data.templateId && mongoose.Types.ObjectId.isValid(data.templateId)) {
      const tpl = await PaymentMethodTemplate.findById(data.templateId);
      if (!tpl) throw new AppError('Payment method template not found', 404);
      binding.templateId = tpl._id as any;
    }
    if (data.accountNumber !== undefined) {
      const trimmed = data.accountNumber.trim();
      if (!trimmed) throw new AppError('Account number cannot be empty', 400);
      binding.accountNumber = trimmed;
    }
    if (data.accountType !== undefined) binding.accountType = data.accountType.trim();
    if (data.instructions !== undefined) binding.instructions = data.instructions.trim();
    if (data.isActive !== undefined) binding.isActive = Boolean(data.isActive);

    await binding.save();
    return binding.populate('templateId', 'name logoUrl isActive');
  },

  async deleteOfficialBinding(id: string) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid binding ID', 400);
    }
    const deleted = await BoundPaymentMethod.findOneAndDelete({
      _id: id,
      ownerType: 'official',
      ownerId: null,
    });
    if (!deleted) throw new AppError('Official payment binding not found', 404);
    return { deleted: true };
  },

  // ─── Agent Bindings (Agent Dashboard / Settings) ──────────────────────

  async getAgentBindings(agentId: string) {
    return BoundPaymentMethod.find({ ownerType: 'agent', ownerId: agentId })
      .populate('templateId', 'name logoUrl isActive')
      .sort({ createdAt: 1 })
      .lean();
  },

  async createAgentBinding(
    agentId: string,
    data: {
      templateId: string;
      accountNumber: string;
      accountType?: string;
      instructions?: string;
      isActive?: boolean;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(data.templateId)) {
      throw new AppError('Invalid payment method template ID', 400);
    }
    const template = await PaymentMethodTemplate.findById(data.templateId);
    if (!template || !template.isActive) {
      throw new AppError('Selected payment method template is not available', 400);
    }

    const accountNumber = (data.accountNumber || '').trim();
    if (!accountNumber) throw new AppError('Account number / wallet address is required', 400);

    // Check if agent already bound this template; if so, update or allow multiple?
    // Usually one per template or multiple is fine; let's create a new binding.
    const binding = await BoundPaymentMethod.create({
      templateId: template._id,
      ownerType: 'agent',
      ownerId: agentId,
      accountNumber,
      accountType: (data.accountType || '').trim(),
      instructions: (data.instructions || '').trim(),
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
    });

    return binding.populate('templateId', 'name logoUrl isActive');
  },

  async updateAgentBinding(
    agentId: string,
    id: string,
    data: {
      accountNumber?: string;
      accountType?: string;
      instructions?: string;
      isActive?: boolean;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid binding ID', 400);
    }
    const binding = await BoundPaymentMethod.findOne({
      _id: id,
      ownerType: 'agent',
      ownerId: agentId,
    });
    if (!binding) throw new AppError('Payment binding not found', 404);

    if (data.accountNumber !== undefined) {
      const trimmed = data.accountNumber.trim();
      if (!trimmed) throw new AppError('Account number cannot be empty', 400);
      binding.accountNumber = trimmed;
    }
    if (data.accountType !== undefined) binding.accountType = data.accountType.trim();
    if (data.instructions !== undefined) binding.instructions = data.instructions.trim();
    if (data.isActive !== undefined) binding.isActive = Boolean(data.isActive);

    await binding.save();
    return binding.populate('templateId', 'name logoUrl isActive');
  },

  async deleteAgentBinding(agentId: string, id: string) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid binding ID', 400);
    }
    const deleted = await BoundPaymentMethod.findOneAndDelete({
      _id: id,
      ownerType: 'agent',
      ownerId: agentId,
    });
    if (!deleted) throw new AppError('Payment binding not found', 404);
    return { deleted: true };
  },

  // ─── Role-Aware Unified Bindings (User vs Agent on /withdraw-methods) ──

  async getMyBindings(userId: string) {
    const ownerType = await resolveOwnerTypeForUser(userId);
    const bindings = await BoundPaymentMethod.find({ ownerType, ownerId: userId })
      .populate('templateId', 'name logoUrl isActive')
      .sort({ createdAt: 1 })
      .lean();
    return { ownerType, bindings };
  },

  async createMyBinding(
    userId: string,
    data: {
      templateId: string;
      accountNumber: string;
      accountHolderName?: string;
      accountType?: string;
      instructions?: string;
      isActive?: boolean;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(data.templateId)) {
      throw new AppError('Invalid payment method template ID', 400);
    }
    const template = await PaymentMethodTemplate.findById(data.templateId);
    if (!template || !template.isActive) {
      throw new AppError('Selected payment method is not available', 400);
    }

    const accountNumber = (data.accountNumber || '').trim();
    if (!accountNumber) throw new AppError('Account number / wallet address is required', 400);

    const ownerType = await resolveOwnerTypeForUser(userId);
    const binding = await BoundPaymentMethod.create({
      templateId: template._id,
      ownerType,
      ownerId: userId,
      accountNumber,
      accountHolderName: (data.accountHolderName || '').trim(),
      accountType: (data.accountType || '').trim(),
      instructions: (data.instructions || '').trim(),
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
    });

    return binding.populate('templateId', 'name logoUrl isActive');
  },

  async updateMyBinding(
    userId: string,
    id: string,
    data: {
      accountNumber?: string;
      accountHolderName?: string;
      accountType?: string;
      instructions?: string;
      isActive?: boolean;
    }
  ) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid binding ID', 400);
    }
    const ownerType = await resolveOwnerTypeForUser(userId);
    const binding = await BoundPaymentMethod.findOne({
      _id: id,
      ownerType,
      ownerId: userId,
    });
    if (!binding) throw new AppError('Bound payment method not found', 404);

    if (data.accountNumber !== undefined) {
      const trimmed = data.accountNumber.trim();
      if (!trimmed) throw new AppError('Account number cannot be empty', 400);
      binding.accountNumber = trimmed;
    }
    if (data.accountHolderName !== undefined) binding.accountHolderName = data.accountHolderName.trim();
    if (data.accountType !== undefined) binding.accountType = data.accountType.trim();
    if (data.instructions !== undefined) binding.instructions = data.instructions.trim();
    if (data.isActive !== undefined) binding.isActive = Boolean(data.isActive);

    await binding.save();
    return binding.populate('templateId', 'name logoUrl isActive');
  },

  async deleteMyBinding(userId: string, id: string) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid binding ID', 400);
    }
    const ownerType = await resolveOwnerTypeForUser(userId);
    const deleted = await BoundPaymentMethod.findOneAndDelete({
      _id: id,
      ownerType,
      ownerId: userId,
    });
    if (!deleted) throw new AppError('Bound payment method not found', 404);
    return { deleted: true };
  },

  // ─── Public / Recharge Dynamic Query (with Global Master Cascade) ───

  async getActiveBoundMethodsForOwner(ownerType: 'official' | 'agent', ownerId?: string) {
    const query: any = {
      ownerType,
      ownerId: ownerType === 'official' ? null : ownerId,
      isActive: true,
    };

    if (ownerType === 'agent' && (!ownerId || !mongoose.Types.ObjectId.isValid(ownerId))) {
      return [];
    }

    const bindings = await BoundPaymentMethod.find(query)
      .populate('templateId', 'name logoUrl isActive')
      .sort({ createdAt: 1 })
      .lean();

    // Global Master Cascade: only include if template exists and template.isActive === true
    return bindings
      .filter((b: any) => b.templateId && b.templateId.isActive === true)
      .map((b: any) => ({
        _id: b._id,
        templateId: b.templateId._id,
        name: b.templateId.name,
        logoUrl: b.templateId.logoUrl || '',
        accountNumber: b.accountNumber,
        accountType: b.accountType || '',
        instructions: b.instructions || '',
        ownerType: b.ownerType,
        ownerId: b.ownerId || null,
      }));
  },
};
