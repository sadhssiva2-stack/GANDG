import React, { useEffect, useMemo, useState } from 'react';
import { ActiveTab, AuthUser, ManagedUserRecord } from '../types';
import {
  ALL_WORKSPACE_TABS,
  BUILT_IN_CATEGORIES,
  changeOwnPassword,
  createManagedUser,
  deleteManagedUser,
  fetchAuthCategories,
  fetchManagedUsers,
  getDefaultTabsForCategory,
  updateManagedUser
} from '../utils/authSession';
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';

interface UserManagementViewProps {
  currentUser: AuthUser;
}

const CREATABLE_BUILT_IN_CATEGORIES = BUILT_IN_CATEGORIES.filter(c => c !== 'Super Admin');

export const UserManagementView: React.FC<UserManagementViewProps> = ({ currentUser }) => {
  const isSuperAdmin = currentUser.category.toLowerCase() === 'super admin';

  const [users, setUsers] = useState<ManagedUserRecord[]>([]);
  const [serverCategories, setServerCategories] = useState<string[]>([...BUILT_IN_CATEGORIES]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit form state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [categorySelect, setCategorySelect] = useState<string>('Admin');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [allowedTabs, setAllowedTabs] = useState<ActiveTab[]>(() => getDefaultTabsForCategory('Admin'));
  const [active, setActive] = useState(true);

  // Filters & Delete Confirmation
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<ManagedUserRecord | null>(null);

  // Own Password Change
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [isChangingPwd, setIsChangingPwd] = useState(false);

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const [list, cats] = await Promise.all([
        fetchManagedUsers(),
        fetchAuthCategories().catch(() => [...BUILT_IN_CATEGORIES])
      ]);
      setUsers(list);
      if (cats.length > 0) {
        setServerCategories(cats);
      }
    } catch (err: any) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to load user accounts.'
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const effectiveCategory = useMemo(() => {
    if (editingUserId) {
      const editingTarget = users.find(u => u.id === editingUserId);
      if (editingTarget && editingTarget.category.toLowerCase() === 'super admin') {
        return 'Super Admin';
      }
    }
    return categorySelect === '__custom__' ? customCategory.trim() : categorySelect;
  }, [categorySelect, customCategory, editingUserId, users]);

  const resetForm = () => {
    setEditingUserId(null);
    setUsername('');
    setFullName('');
    setPassword('');
    setCategorySelect('Admin');
    setCustomCategory('');
    setAllowedTabs(getDefaultTabsForCategory('Admin'));
    setActive(true);
  };

  const handleCategoryChange = (nextVal: string) => {
    setCategorySelect(nextVal);
    if (nextVal !== '__custom__') {
      setAllowedTabs(getDefaultTabsForCategory(nextVal));
    } else {
      setAllowedTabs(getDefaultTabsForCategory(customCategory || 'Custom'));
    }
  };

  const toggleTabPermission = (tabId: ActiveTab) => {
    if (tabId === 'user_management' && effectiveCategory.toLowerCase() !== 'admin' && effectiveCategory.toLowerCase() !== 'super admin') {
      return;
    }
    setAllowedTabs(prev =>
      prev.includes(tabId) ? prev.filter(t => t !== tabId) : [...prev, tabId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);

    if (!effectiveCategory) {
      setBanner({ tone: 'error', text: 'Please select or enter a user category.' });
      return;
    }

    setIsSaving(true);
    try {
      if (editingUserId) {
        const updated = await updateManagedUser(editingUserId, {
          fullName: fullName.trim() || username.trim(),
          category: effectiveCategory,
          allowedTabs,
          active,
          ...(password.trim() ? { password } : {})
        });
        setUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)));
        setBanner({
          tone: 'success',
          text: `Updated account "${updated.username}" (${updated.category}).`
        });
        resetForm();
      } else {
        if (!username.trim() || !password) {
          setBanner({ tone: 'error', text: 'Username and password are required.' });
          setIsSaving(false);
          return;
        }
        const created = await createManagedUser({
          username: username.trim(),
          fullName: fullName.trim() || username.trim(),
          password,
          category: effectiveCategory,
          allowedTabs,
          active
        });
        setUsers(prev => [created, ...prev]);
        setBanner({
          tone: 'success',
          text: `Added ${created.category} user "${created.username}".`
        });
        resetForm();
      }
    } catch (err: any) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not save user account.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEdit = (u: ManagedUserRecord) => {
    setBanner(null);
    setEditingUserId(u.id);
    setUsername(u.username);
    setFullName(u.fullName || '');
    setPassword('');
    const isBuiltIn = BUILT_IN_CATEGORIES.some(c => c.toLowerCase() === u.category.toLowerCase());
    if (isBuiltIn) {
      setCategorySelect(u.category);
      setCustomCategory('');
    } else {
      setCategorySelect('__custom__');
      setCustomCategory(u.category);
    }
    setAllowedTabs(
      Array.isArray(u.allowedTabs) && u.allowedTabs.length > 0
        ? u.allowedTabs
        : getDefaultTabsForCategory(u.category)
    );
    setActive(u.active !== false);
  };

  const handleToggleActive = async (u: ManagedUserRecord) => {
    if (!u.canEdit || u.category.toLowerCase() === 'super admin') return;
    try {
      const updated = await updateManagedUser(u.id, { active: !u.active });
      setUsers(prev => prev.map(item => (item.id === updated.id ? updated : item)));
      setBanner({
        tone: 'success',
        text: `${updated.username} is now ${updated.active ? 'Active' : 'Disabled'}.`
      });
    } catch (err: any) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to update status.'
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteUser) return;
    try {
      await deleteManagedUser(confirmDeleteUser.id);
      setUsers(prev => prev.filter(u => u.id !== confirmDeleteUser.id));
      if (editingUserId === confirmDeleteUser.id) resetForm();
      setBanner({
        tone: 'success',
        text: `Removed account "${confirmDeleteUser.username}".`
      });
    } catch (err: any) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete user.'
      });
    } finally {
      setConfirmDeleteUser(null);
    }
  };

  const handleChangeMyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 4) {
      setBanner({ tone: 'error', text: 'New password must be at least 4 characters.' });
      return;
    }
    if (newPwd !== confirmPwd) {
      setBanner({ tone: 'error', text: 'New passwords do not match.' });
      return;
    }
    setIsChangingPwd(true);
    try {
      await changeOwnPassword(currentPwd, newPwd);
      setShowPasswordModal(false);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setBanner({ tone: 'success', text: 'Your password has been updated.' });
    } catch (err: any) {
      setBanner({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not change password.'
      });
    } finally {
      setIsChangingPwd(false);
    }
  };

  const distinctCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const addCategory = (cat: string) => {
      const clean = cat.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    };
    BUILT_IN_CATEGORIES.forEach(addCategory);
    serverCategories.forEach(addCategory);
    users.forEach(u => addCategory(u.category));
    return list;
  }, [users, serverCategories]);

  const categorySummaries = useMemo(() => {
    return distinctCategories.map(cat => {
      const matchingUsers = users.filter(u => u.category.toLowerCase() === cat.toLowerCase());
      const activeUsers = matchingUsers.filter(u => u.active !== false).length;
      return {
        name: cat,
        userCount: matchingUsers.length,
        activeCount: activeUsers,
        defaultModuleCount: getDefaultTabsForCategory(cat).length,
        isBuiltIn: BUILT_IN_CATEGORIES.some(b => b.toLowerCase() === cat.toLowerCase())
      };
    });
  }, [distinctCategories, users]);

  const handleSelectCategoryCard = (cat: string) => {
    setCategoryFilter(prev => (prev.toLowerCase() === cat.toLowerCase() ? 'ALL' : cat));
    if (cat.toLowerCase() === 'super admin') return;
    const isEditingSuper = Boolean(
      editingUserId && users.find(u => u.id === editingUserId)?.category.toLowerCase() === 'super admin'
    );
    if (isEditingSuper) return;

    const builtInMatch = CREATABLE_BUILT_IN_CATEGORIES.find(
      c => c.toLowerCase() === cat.toLowerCase()
    );
    if (builtInMatch) {
      setCategorySelect(builtInMatch);
      setCustomCategory('');
      setAllowedTabs(getDefaultTabsForCategory(builtInMatch));
    } else {
      setCategorySelect('__custom__');
      setCustomCategory(cat);
      setAllowedTabs(getDefaultTabsForCategory(cat));
    }
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter(u => {
      if (categoryFilter !== 'ALL' && u.category.toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.fullName || '').toLowerCase().includes(q) ||
        u.category.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, categoryFilter]);

  const metrics = useMemo(() => {
    const activeCount = users.filter(u => u.active !== false).length;
    const adminCount = users.filter(u => {
      const c = u.category.toLowerCase();
      return c === 'admin' || c === 'super admin';
    }).length;
    const staffCount = users.length - adminCount;
    return {
      total: users.length,
      activeCount,
      adminCount,
      staffCount
    };
  }, [users]);

  const editingTargetIsSuper = Boolean(
    editingUserId && users.find(u => u.id === editingUserId)?.category.toLowerCase() === 'super admin'
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-700 flex items-center justify-center shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">User Registration</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSuperAdmin
                ? 'Signed in as Super Admin. Register Admin and category accounts and manage module access.'
                : 'Signed in as Admin. Register other Admins and departmental users across all categories.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPasswordModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 text-slate-500" />
            <span>Change My Password</span>
          </button>
          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 rounded hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Accounts</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Logins</span>
            <UserCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics.activeCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Super Admin &amp; Admins</span>
            <Shield className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics.adminCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Department Accounts</span>
            <CheckCircle2 className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{metrics.staffCount}</p>
        </div>
      </div>

      {/* Category List */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Category List</h3>
              <p className="text-xs text-slate-500">
                All access categories in the system. Select a category to filter users and pre-fill registration defaults.
              </p>
            </div>
          </div>
          {categoryFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className="text-xs font-medium text-blue-600 hover:text-blue-800 self-start sm:self-center whitespace-nowrap"
            >
              Show All Categories
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {categorySummaries.map(cat => {
            const isSelected = categoryFilter.toLowerCase() === cat.name.toLowerCase();
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => handleSelectCategoryCard(cat.name)}
                className={`text-left p-3 rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-xs font-bold truncate ${isSelected ? 'text-blue-800' : 'text-slate-900'}`}>
                    {cat.name}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>{cat.userCount} user{cat.userCount === 1 ? '' : 's'}</span>
                  <span>{cat.defaultModuleCount} tabs</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Form + Directory */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Create / Edit Account Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editingUserId ? `Edit Account · ${username}` : 'Register New User'}
              </h3>
              <p className="text-xs text-slate-500">
                Assign a category from the Category List and permitted workspace pages
              </p>
            </div>
            {editingUserId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Username *</label>
              <input
                type="text"
                required
                disabled={Boolean(editingUserId)}
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. anand.accounts"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="e.g. Anand Kumar"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {editingUserId ? 'New Password (optional)' : 'Password *'}
              </label>
              <input
                type="password"
                required={!editingUserId}
                minLength={editingUserId ? undefined : 4}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={editingUserId ? 'Leave blank to keep current' : 'Min 4 characters'}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
              {editingTargetIsSuper ? (
                <input
                  type="text"
                  disabled
                  value="Super Admin"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-600"
                />
              ) : (
                <select
                  value={categorySelect}
                  onChange={e => handleCategoryChange(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {CREATABLE_BUILT_IN_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  <option value="__custom__">Other / Custom Category</option>
                </select>
              )}
            </div>
          </div>

          {categorySelect === '__custom__' && !editingTargetIsSuper && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Custom Category Name *</label>
              <input
                type="text"
                required
                value={customCategory}
                onChange={e => setCustomCategory(e.target.value)}
                placeholder="e.g. Store Keeper / Field Auditor"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          )}

          {!editingTargetIsSuper && (
            <label className="flex items-center gap-2 text-xs text-slate-700 select-none cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={e => setActive(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Account is active (allow sign in)</span>
            </label>
          )}

          {/* Permitted Workspace Tabs */}
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Permitted Workspace Tabs ({allowedTabs.length})
              </span>
              {!editingTargetIsSuper && (
                <button
                  type="button"
                  onClick={() => setAllowedTabs(getDefaultTabsForCategory(effectiveCategory))}
                  className="text-[11px] font-medium text-blue-600 hover:text-blue-800"
                >
                  Reset to category defaults
                </button>
              )}
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50/60">
              {ALL_WORKSPACE_TABS.map(tab => {
                const isAdminTab = tab.id === 'user_management';
                const isAdminRole =
                  effectiveCategory.toLowerCase() === 'admin' ||
                  effectiveCategory.toLowerCase() === 'super admin';
                const checked = isAdminTab ? isAdminRole : allowedTabs.includes(tab.id);
                const disabled = isAdminTab || editingTargetIsSuper;
                return (
                  <label
                    key={tab.id}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs ${
                      disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleTabPermission(tab.id)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="truncate text-slate-700">{tab.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
          >
            {editingUserId ? <Plus className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            <span>
              {isSaving
                ? 'Saving account...'
                : editingUserId
                ? 'Update User Account'
                : `Create ${effectiveCategory || 'User'} Account`}
            </span>
          </button>
        </form>

        {/* Users Directory Table */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">User Directory</h3>
              <p className="text-xs text-slate-500 tabular-nums">
                {filteredUsers.length} account{filteredUsers.length === 1 ? '' : 's'} shown
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search user or category..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 w-44"
                />
              </div>

              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-blue-600"
              >
                <option value="ALL">All Categories</option>
                {distinctCategories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold sticky top-0">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Access</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-4 text-center text-slate-500">
                      Loading user accounts...
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 px-4 text-center text-slate-500">
                      No accounts match your search or category filter.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map(u => {
                    const isTargetSuper = u.category.toLowerCase() === 'super admin';
                    return (
                      <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{u.fullName || u.username}</div>
                          <div className="text-[11px] text-slate-500">
                            @{u.username}
                            {u.createdBy ? ` · Added by ${u.createdBy}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-800 whitespace-nowrap">
                          {u.category}
                        </td>
                        <td className="py-3 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                          {u.allowedTabs.length} module{u.allowedTabs.length === 1 ? '' : 's'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {u.canEdit && !isTargetSuper ? (
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(u)}
                              className={`text-xs font-semibold hover:underline ${
                                u.active ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {u.active ? 'Active' : 'Disabled'}
                            </button>
                          ) : (
                            <span className={`text-xs font-semibold ${u.active ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {u.active ? 'Active' : 'Disabled'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {u.canEdit ? (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(u)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                title="Edit user"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400 px-1.5">Protected</span>
                            )}
                            {u.canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUser(u)}
                                className="p-1.5 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                                title="Delete user"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Delete User Confirmation Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h4 className="text-base font-bold text-slate-900">Delete User Account?</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove <strong>{confirmDeleteUser.fullName || confirmDeleteUser.username}</strong>{' '}
              (@{confirmDeleteUser.username} · {confirmDeleteUser.category}) and revoke their login access.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                Delete Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change My Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleChangeMyPassword}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-slate-900">Change My Password</h4>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Current Password</label>
              <input
                type="password"
                required
                value={currentPwd}
                onChange={e => setCurrentPwd(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={4}
                value={newPwd}
                onChange={e => setNewPwd(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={4}
                value={confirmPwd}
                onChange={e => setConfirmPwd(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isChangingPwd}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold"
              >
                {isChangingPwd ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
