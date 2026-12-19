'use client';

import { useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CategorySchema,
  MerchantSchema,
  type CategoryInput,
  type MerchantInput,
} from '@/lib/validations';
import {
  createCategory,
  updateCategory,
  deleteCategory,
} from '@/actions/accounts-categories';
import { createMerchant, updateMerchant, deleteMerchant } from '@/actions/merchants';
import { CATEGORY_COLORS, CATEGORY_TYPES } from '@/lib/constants';
import { toast } from 'sonner';
import { Plus, Pencil, Trash2, Tag, X, Store } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { FancySelect } from '@/components/ui/select';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { useBackClose } from '@/hooks/useBackClose';
import {
  removeCategory,
  removeMerchant,
  syncDirtyFinanceData,
  upsertCategory,
  upsertMerchant,
  type CategoryRecord,
  type MerchantRecord,
} from '@/store/financeSlice';

type CategoryData = CategoryRecord;
type MerchantData = MerchantRecord;

const DEFAULT_CAT_COLOR = '#00b386';
const DEFAULT_CAT_ICON = 'Utensils';

export default function CategoriesClient() {
  const dispatch = useAppDispatch();
  const reduxCategories = useAppSelector((s) => s.finance.categories);
  const reduxMerchants = useAppSelector((s) => s.finance.merchants);
  const categories = reduxCategories ?? [];
  const merchants = reduxMerchants ?? [];
  const [catOpen, setCatOpen] = useState(false);
  const [merchantOpen, setMerchantOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryData | null>(null);
  const [editingMerchant, setEditingMerchant] = useState<MerchantData | null>(null);
  const [newAlias, setNewAlias] = useState('');
  const [aliases, setAliases] = useState<string[]>([]);
  const [selectedCatColor, setSelectedCatColor] = useState(DEFAULT_CAT_COLOR);
  const [isPending, startTransition] = useTransition();
  const [deleteConfirm, setDeleteConfirm] = useState<{
    kind: 'category' | 'merchant';
    id: string;
    name: string;
  } | null>(null);

  useBackClose(catOpen, () => setCatOpen(false));
  useBackClose(merchantOpen, () => setMerchantOpen(false));
  useBackClose(!!deleteConfirm, () => setDeleteConfirm(null));
  const [activeTab, setActiveTab] = useState<'expense' | 'income'>('expense');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    () =>
      categories.find((c) => c.type === 'expense')?._id ??
      categories[0]?._id ??
      '',
  );

  const {
    register: catRegister,
    handleSubmit: catHandleSubmit,
    reset: catReset,
    setValue: catSetValue,
    control: catControl,
    formState: { errors: catErrors },
  } = useForm<CategoryInput>({
    resolver: zodResolver(CategorySchema),
    defaultValues: {
      name: '',
      type: 'expense',
      color: DEFAULT_CAT_COLOR,
      icon: DEFAULT_CAT_ICON,
    },
  });

  const watchedCatType = useWatch({ control: catControl, name: 'type' });

  const {
    register: merchantRegister,
    handleSubmit: merchantHandleSubmit,
    reset: merchantReset,
    setValue: merchantSetValue,
    control: merchantControl,
    formState: { errors: merchantErrors },
  } = useForm<MerchantInput>({
    resolver: zodResolver(MerchantSchema),
    defaultValues: { canonicalName: '', aliases: [], categoryId: '' },
  });

  const watchedMerchantCategoryId = useWatch({
    control: merchantControl,
    name: 'categoryId',
  });

  function openCreateCat() {
    setSelectedCatColor(DEFAULT_CAT_COLOR);
    catReset({
      name: '',
      type: activeTab,
      color: DEFAULT_CAT_COLOR,
      icon: DEFAULT_CAT_ICON,
    });
    setEditingCat(null);
    setCatOpen(true);
  }

  function openEditCat(cat: CategoryData) {
    setSelectedCatColor(cat.color);
    catReset({ name: cat.name, type: cat.type, color: cat.color, icon: cat.icon });
    setEditingCat(cat);
    setCatOpen(true);
  }

  function openCreateMerchant(defaultCatId?: string) {
    merchantReset({
      canonicalName: '',
      aliases: [],
      categoryId: defaultCatId ?? selectedCategoryId ?? '',
    });
    setAliases([]);
    setEditingMerchant(null);
    setMerchantOpen(true);
  }

  function openEditMerchant(m: MerchantData) {
    const catId = typeof m.categoryId === 'object' ? m.categoryId._id : m.categoryId;
    merchantReset({
      canonicalName: m.canonicalName,
      aliases: m.aliases,
      categoryId: catId,
    });
    setAliases(m.aliases ?? []);
    setEditingMerchant(m);
    setMerchantOpen(true);
  }

  function onSubmitCat(values: CategoryInput) {
    startTransition(async () => {
      try {
        if (editingCat) {
          const updated = await updateCategory(editingCat._id, values);
          dispatch(
            upsertCategory({
              category: { ...editingCat, ...(updated as CategoryData) },
              isEdit: true,
            }),
          );
          void dispatch(syncDirtyFinanceData());
          toast.success('Category updated!');
        } else {
          const created = (await createCategory(values)) as CategoryData;
          dispatch(upsertCategory({ category: created }));
          setSelectedCategoryId(created._id);
          setActiveTab(created.type);
          toast.success('Category created!');
        }
        setCatOpen(false);
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : 'Something went wrong');
      }
    });
  }

  function confirmDeleteItem() {
    if (!deleteConfirm) return;
    const target = deleteConfirm;
    startTransition(async () => {
      if (target.kind === 'category') {
        await deleteCategory(target.id);
        const next = categories.filter((c) => c._id !== target.id);
        dispatch(removeCategory(target.id));
        void dispatch(syncDirtyFinanceData());
        if (selectedCategoryId === target.id) {
          setSelectedCategoryId(next.find((c) => c.type === activeTab)?._id ?? '');
        }
      } else {
        await deleteMerchant(target.id);
        dispatch(removeMerchant(target.id));
        void dispatch(syncDirtyFinanceData());
      }
      setDeleteConfirm(null);
      toast.success('Deleted');
    });
  }

  function onSubmitMerchant(values: MerchantInput) {
    startTransition(async () => {
      try {
        const data = { ...values, aliases };
        if (editingMerchant) {
          const updated = await updateMerchant(editingMerchant._id, data);
          dispatch(
            upsertMerchant({
              merchant: { ...editingMerchant, ...(updated as MerchantData) },
              isEdit: true,
            }),
          );
          void dispatch(syncDirtyFinanceData());
          toast.success('Merchant updated!');
        } else {
          const created = await createMerchant(data);
          dispatch(upsertMerchant({ merchant: created as MerchantData }));
          toast.success('Merchant added!');
        }
        setMerchantOpen(false);
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : 'Something went wrong');
      }
    });
  }

  function pickCatColor(c: string) {
    setSelectedCatColor(c);
    catSetValue('color', c);
  }

  const expenseCategories = categories.filter((c) => c.type === 'expense');
  const incomeCategories = categories.filter((c) => c.type === 'income');
  const visibleCategories =
    activeTab === 'expense' ? expenseCategories : incomeCategories;

  const activeCategory =
    visibleCategories.find((c) => c._id === selectedCategoryId) ?? visibleCategories[0];

  const activeMerchants = activeCategory
    ? merchants.filter((m) => {
      const catId = typeof m.categoryId === 'object' ? m.categoryId._id : m.categoryId;
      return catId === activeCategory._id;
    })
    : [];

  if (reduxCategories === null || reduxMerchants === null) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Skeleton className="lg:col-span-5 h-72 rounded-2xl" />
          <Skeleton className="lg:col-span-7 h-72 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#181a20]">
            Categories & Payees
          </h1>
          <p className="text-[#6b7280] text-xs mt-0.5">
            Organize spending categories and map merchant aliases
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            onClick={() => openCreateMerchant(activeCategory?._id)}
            variant="outline"
            className="h-9 px-4 rounded-full text-xs font-medium bg-white border-[#e5e7eb] text-[#374151] hover:bg-[#f3f4f6] gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> Add Merchant
          </Button>
          <Button
            onClick={openCreateCat}
            className="h-9 px-4 rounded-full text-xs font-semibold bg-[#00b386] hover:bg-[#009e76] text-white gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> New Category
          </Button>
        </div>
      </div>

      {/* Underline Tabs */}
      <div className="flex items-center gap-6 border-b border-[#e5e7eb]">
        <button
          type="button"
          onClick={() => {
            setActiveTab('expense');
            if (expenseCategories[0]) setSelectedCategoryId(expenseCategories[0]._id);
          }}
          className={cn(
            'pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px',
            activeTab === 'expense'
              ? 'border-[#00b386] text-[#181a20]'
              : 'border-transparent text-[#6b7280] hover:text-[#181a20]',
          )}
        >
          Expense ({expenseCategories.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('income');
            if (incomeCategories[0]) setSelectedCategoryId(incomeCategories[0]._id);
          }}
          className={cn(
            'pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px',
            activeTab === 'income'
              ? 'border-[#00b386] text-[#181a20]'
              : 'border-transparent text-[#6b7280] hover:text-[#181a20]',
          )}
        >
          Income ({incomeCategories.length})
        </button>
      </div>

      {/* 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Categories */}
        <div className="lg:col-span-5 rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] divide-y divide-[#f0f2f5] overflow-hidden">
          {visibleCategories.length === 0 ? (
            <div className="py-12 text-center text-[#8b92a0] text-xs">
              No {activeTab} categories yet
            </div>
          ) : (
            visibleCategories.map((cat) => {
              const count = merchants.filter((m) => {
                const catId =
                  typeof m.categoryId === 'object' ? m.categoryId._id : m.categoryId;
                return catId === cat._id;
              }).length;
              const selected = activeCategory?._id === cat._id;

              return (
                <div
                  key={cat._id}
                  onClick={() => setSelectedCategoryId(cat._id)}
                  className={cn(
                    'flex items-center justify-between gap-3 px-4 py-3.5 cursor-pointer transition-colors group',
                    selected ? 'bg-[#00b386]/6' : 'hover:bg-[#f9fafb]',
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-9 rounded-full flex items-center justify-center bg-[#f7f8fa] border border-[#e5e7eb] shrink-0"
                      style={{ color: cat.color }}
                    >
                      <Tag size={14} />
                    </span>
                    <div className="min-w-0">
                      <p
                        className={cn(
                          'text-sm font-medium truncate',
                          selected ? 'text-[#008f6b]' : 'text-[#181a20]',
                        )}
                      >
                        {cat.name}
                      </p>
                      <p className="text-[11px] text-[#8b92a0] tabular-nums">
                        {count} merchant{count !== 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => openEditCat(cat)}
                      aria-label="Edit category"
                      className="w-7 h-7 rounded-full hover:bg-[#eef0f4] text-[#6b7280] hover:text-[#181a20] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      onClick={() =>
                        setDeleteConfirm({
                          kind: 'category',
                          id: cat._id,
                          name: cat.name,
                        })
                      }
                      aria-label="Delete category"
                      className="w-7 h-7 rounded-full hover:bg-[#eef0f4] text-[#6b7280] hover:text-[#df473c] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Merchants for Selected Category */}
        <div className="lg:col-span-7 rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-hidden">
          {activeCategory ? (
            <>
              <div className="px-5 py-4 border-b border-[#f0f2f5] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ background: activeCategory.color }}
                  />
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#181a20] truncate">
                      {activeCategory.name} Payees
                    </h2>
                    <p className="text-[11px] text-[#8b92a0] tabular-nums">
                      {activeMerchants.length} registered merchant
                      {activeMerchants.length !== 1 ? 's' : ''}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => openCreateMerchant(activeCategory._id)}
                  className="h-8 px-3.5 rounded-full text-xs font-semibold bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#008f6b] gap-1 cursor-pointer"
                >
                  <Plus size={13} /> Add Payee
                </Button>
              </div>

              {activeMerchants.length === 0 ? (
                <div className="py-16 text-center space-y-2.5 px-4">
                  <Store size={28} className="mx-auto text-[#8b92a0]" />
                  <p className="text-[#6b7280] text-xs">
                    No merchants mapped to {activeCategory.name} yet.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#f0f2f5]">
                  {activeMerchants.map((m) => (
                    <div
                      key={m._id}
                      className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#f9fafb] transition-colors group"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#181a20]">
                          {m.canonicalName}
                        </p>
                        {m.aliases?.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {m.aliases.map((alias) => (
                              <span
                                key={alias}
                                className="text-[10px] text-[#5e6472] bg-[#f3f4f6] px-2 py-0.5 rounded-full"
                              >
                                {alias}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEditMerchant(m)}
                          aria-label="Edit merchant"
                          className="w-7 h-7 rounded-full hover:bg-[#eef0f4] text-[#6b7280] hover:text-[#181a20] flex items-center justify-center cursor-pointer"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          onClick={() =>
                            setDeleteConfirm({
                              kind: 'merchant',
                              id: m._id,
                              name: m.canonicalName,
                            })
                          }
                          aria-label="Delete merchant"
                          className="w-7 h-7 rounded-full hover:bg-[#eef0f4] text-[#6b7280] hover:text-[#df473c] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center text-[#8b92a0] text-xs">
              Select a category to view its merchants
            </div>
          )}
        </div>
      </div>

      {/* Slide-Over Category Sheet */}
      <Sheet open={catOpen} onOpenChange={setCatOpen} disablePointerDismissal>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              {editingCat ? 'Edit Category' : 'New Category'}
            </SheetTitle>
            <SheetDescription>
              Create or customize an income or expense category
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={catHandleSubmit(onSubmitCat)}
            className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
          >
            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Category Name
              </label>
              <Input
                className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                placeholder="e.g. Food & Dining"
                {...catRegister('name')}
              />
              {catErrors.name && (
                <p className="text-xs text-[#df473c] mt-1">{catErrors.name.message}</p>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-2 block">
                Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                {CATEGORY_TYPES.map((t) => {
                  const isActive = watchedCatType === t.value;
                  return (
                    <button
                      type="button"
                      key={t.value}
                      onClick={() =>
                        catSetValue('type', t.value as CategoryInput['type'], {
                          shouldDirty: true,
                          shouldValidate: true,
                        })
                      }
                      className={cn(
                        'py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
                        isActive
                          ? t.value === 'expense'
                            ? 'bg-[#df473c]/10 border-[#df473c] text-[#df473c]'
                            : 'bg-[#00b386]/10 border-[#00b386] text-[#008f6b]'
                          : 'bg-white border-[#e5e7eb] text-[#5e6472]',
                      )}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-2 block">
                Color
              </label>
              <input type="hidden" {...catRegister('color')} />
              <div className="flex flex-wrap gap-2.5">
                {CATEGORY_COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => pickCatColor(c)}
                    className={cn(
                      'w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 cursor-pointer',
                      selectedCatColor === c
                        ? 'border-[#181a20] scale-110'
                        : 'border-transparent',
                    )}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                disabled={isPending}
                className="w-full h-11 rounded-full bg-[#00b386] hover:bg-[#009e76] text-white font-semibold cursor-pointer"
              >
                {isPending
                  ? 'Saving...'
                  : editingCat
                    ? 'Save Category'
                    : 'Create Category'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Slide-Over Merchant Sheet */}
      <Sheet open={merchantOpen} onOpenChange={setMerchantOpen} disablePointerDismissal>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              {editingMerchant ? 'Edit Payee' : 'New Payee'}
            </SheetTitle>
            <SheetDescription>
              Map merchant names and aliases for instant auto-categorization
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={merchantHandleSubmit(onSubmitMerchant)}
            className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
          >
            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Merchant Name
              </label>
              <Input
                className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                placeholder="e.g. Zomato"
                {...merchantRegister('canonicalName')}
              />
              {merchantErrors.canonicalName && (
                <p className="text-xs text-[#df473c] mt-1">
                  {merchantErrors.canonicalName.message}
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Category
              </label>
              <input type="hidden" {...merchantRegister('categoryId')} />
              <FancySelect
                ariaLabel="Merchant Category"
                value={watchedMerchantCategoryId ?? ''}
                onValueChange={(val) =>
                  merchantSetValue('categoryId', val, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
                placeholder="Select category"
                options={[
                  { value: '', label: 'Select category' },
                  ...categories.map((c) => ({
                    value: c._id,
                    label: c.name,
                    color: c.color,
                  })),
                ]}
              />
              {merchantErrors.categoryId && (
                <p className="text-xs text-[#df473c] mt-1">
                  {merchantErrors.categoryId.message}
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Aliases (optional)
              </label>
              <div className="flex gap-2 mb-2.5">
                <Input
                  className="h-9 bg-white border-[#d1d5db] rounded-full text-[#181a20] text-xs px-3.5"
                  placeholder="e.g. Zomato Gold"
                  value={newAlias}
                  onChange={(e) => setNewAlias(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (newAlias.trim()) {
                        setAliases((prev) => [...prev, newAlias.trim()]);
                        setNewAlias('');
                      }
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 px-4 rounded-full bg-[#f3f4f6] border-[#e5e7eb] text-[#181a20] text-xs cursor-pointer"
                  onClick={() => {
                    if (newAlias.trim()) {
                      setAliases((prev) => [...prev, newAlias.trim()]);
                      setNewAlias('');
                    }
                  }}
                >
                  Add
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {aliases.map((a) => (
                  <span
                    key={a}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#f3f4f6] border border-[#e5e7eb] rounded-full text-xs text-[#374151]"
                  >
                    {a}
                    <button
                      type="button"
                      onClick={() => setAliases((prev) => prev.filter((x) => x !== a))}
                      className="text-[#8b92a0] hover:text-[#df473c] cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                disabled={isPending}
                className="w-full h-11 rounded-full bg-[#00b386] hover:bg-[#009e76] text-white font-semibold cursor-pointer"
              >
                {isPending
                  ? 'Saving...'
                  : editingMerchant
                    ? 'Save Payee'
                    : 'Add Payee'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!deleteConfirm}
        onOpenChange={(next) => {
          if (!next) setDeleteConfirm(null);
        }}
        title={
          deleteConfirm?.kind === 'category' ? 'Delete Category?' : 'Delete Merchant?'
        }
        description={
          deleteConfirm
            ? `Are you sure you want to delete "${deleteConfirm.name}"? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        isPending={isPending}
        onConfirm={confirmDeleteItem}
      />
    </div>
  );
}
