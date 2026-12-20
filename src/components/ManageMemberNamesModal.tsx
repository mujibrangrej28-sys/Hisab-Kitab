import React, { useEffect, useState } from 'react';
import { X, Plus, Pencil, Trash2, Check, Users, Target, Star } from 'lucide-react';
import type { Language } from '../types';
import {
  addMemberProfile,
  updateMemberProfile,
  deleteMemberProfile,
  addBoughtForExtra,
  updateBoughtForExtra,
  deleteBoughtForExtra,
  type MemberProfile,
} from '../utils/memberOptions';

interface ManageMemberNamesModalProps {
  isOpen: boolean;
  initialTab?: 'people' | 'boughtFor';
  lang: Language;
  memberProfiles: MemberProfile[];
  boughtForExtras: string[];
  defaultPaidByMemberId?: string;
  onClose: () => void;
  onChangeProfiles: (next: MemberProfile[], meta?: { addedName?: string; deletedName?: string }) => void;
  onChangeExtras: (next: string[], meta?: { addedName?: string; deletedName?: string }) => void;
  onChangeDefaultPaidByMemberId?: (id: string) => void;
}

export const ManageMemberNamesModal: React.FC<ManageMemberNamesModalProps> = ({
  isOpen,
  initialTab = 'people',
  lang,
  memberProfiles,
  boughtForExtras,
  defaultPaidByMemberId,
  onClose,
  onChangeProfiles,
  onChangeExtras,
  onChangeDefaultPaidByMemberId,
}) => {
  const isHi = lang === 'hi';
  const [activeTab, setActiveTab] = useState<'people' | 'boughtFor'>(initialTab);
  const [newName, setNewName] = useState('');
  const [newAliases, setNewAliases] = useState('');
  const [newExtra, setNewExtra] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberAliases, setEditMemberAliases] = useState('');

  const [editingExtra, setEditingExtra] = useState<string | null>(null);
  const [editExtraValue, setEditExtraValue] = useState('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setFormError(null);
      setNewName('');
      setNewAliases('');
      setNewExtra('');
      setEditingMemberId(null);
      setEditingExtra(null);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const res = addMemberProfile(memberProfiles, newName, newAliases);
    if (!res.ok) {
      setFormError(res.error || (isHi ? 'अमान्य नाम' : 'Invalid name'));
      return;
    }
    const added = res.profiles[res.profiles.length - 1]?.name;
    setFormError(null);
    setNewName('');
    setNewAliases('');
    onChangeProfiles(res.profiles, { addedName: added });
  };

  const handleSaveMemberEdit = (id: string) => {
    const res = updateMemberProfile(memberProfiles, id, editMemberName, editMemberAliases);
    if (!res.ok) {
      setFormError(res.error || (isHi ? 'अपडेट नहीं हो सका' : 'Could not update'));
      return;
    }
    setFormError(null);
    setEditingMemberId(null);
    onChangeProfiles(res.profiles);
  };

  const effectiveDefaultId =
    defaultPaidByMemberId && memberProfiles.some((p) => p.id === defaultPaidByMemberId)
      ? defaultPaidByMemberId
      : memberProfiles[0]?.id;

  const handleDeleteMember = (id: string, name: string) => {
    const res = deleteMemberProfile(memberProfiles, id);
    if (!res.ok) {
      setFormError(
        isHi ? 'कम से कम 1 नाम ज़रूरी है' : res.error || 'At least 1 name is required.'
      );
      return;
    }
    setFormError(null);
    if (editingMemberId === id) setEditingMemberId(null);
    onChangeProfiles(res.profiles, { deletedName: name });
    if (id === effectiveDefaultId && res.profiles[0]?.id) {
      onChangeDefaultPaidByMemberId?.(res.profiles[0].id);
    }
  };

  const handleAddExtra = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const res = addBoughtForExtra(boughtForExtras, newExtra);
    if (!res.ok) {
      setFormError(res.error || (isHi ? 'अमान्य नाम' : 'Invalid name'));
      return;
    }
    const added = res.extras[res.extras.length - 1];
    setFormError(null);
    setNewExtra('');
    onChangeExtras(res.extras, { addedName: added });
  };

  const handleSaveExtraEdit = (oldName: string) => {
    const res = updateBoughtForExtra(boughtForExtras, oldName, editExtraValue);
    if (!res.ok) {
      setFormError(res.error || (isHi ? 'अपडेट नहीं हो सका' : 'Could not update'));
      return;
    }
    setFormError(null);
    setEditingExtra(null);
    onChangeExtras(res.extras);
  };

  const handleDeleteExtra = (targetName: string) => {
    const res = deleteBoughtForExtra(boughtForExtras, targetName);
    if (!res.ok) {
      setFormError(
        isHi ? 'कम से कम 1 विकल्प ज़रूरी है' : res.error || 'At least 1 target is required.'
      );
      return;
    }
    setFormError(null);
    if (editingExtra === targetName) setEditingExtra(null);
    onChangeExtras(res.extras, { deletedName: targetName });
  };

  return (
    <div
      data-testid="manage-names-modal"
      role="dialog"
      aria-modal="true"
      aria-label={isHi ? 'नाम एडिट करें' : 'Manage Names'}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 sm:p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-md max-h-[85vh] overflow-y-auto shadow-2xl border border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900">
            {isHi ? 'नाम और शॉर्ट फॉर्म बदलें' : 'Manage Names & Short Forms'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={isHi ? 'बंद करें' : 'Close'}
            className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Tab Switcher */}
          <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('people');
                setFormError(null);
              }}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'people'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{isHi ? 'सदस्य / People' : 'People / सदस्य'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('boughtFor');
                setFormError(null);
              }}
              className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'boughtFor'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>{isHi ? 'किसके लिए / For' : 'Bought For / किसके लिए'}</span>
            </button>
          </div>

          {formError && (
            <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {formError}
            </div>
          )}

          {activeTab === 'people' ? (
            <>
              {/* Add Member Form */}
              <form onSubmit={handleAddMember} className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <p className="text-[11px] font-bold text-slate-600">
                  {isHi
                    ? 'नया सदस्य जोड़ें (Paid By और Bought For दोनों में दिखेगा)'
                    : 'Add member (appears in both Paid By & Bought For)'}
                </p>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={
                    isHi
                      ? 'पूरा नाम (जैसे: मुजीबुर रहमान रंगरेज)'
                      : 'Full name (e.g. Mujibur Rahman)'
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newAliases}
                    onChange={(e) => setNewAliases(e.target.value)}
                    placeholder={
                      isHi
                        ? 'शॉर्ट फॉर्म (जैसे: MRR, पापा)'
                        : 'Short form (e.g. MRR, Dad)'
                    }
                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    data-testid="manage-names-add-member-btn"
                    className="shrink-0 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHi ? 'जोड़ें' : 'Add'}</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-500">
                  {isHi
                    ? 'टिप: "MRR" डालने पर हिंदी माइक में "एम आर आर" या "एम.आर.आर." भी अपने आप पहचान लेगा।'
                    : 'Tip: Adding "MRR" also matches spoken Hindi "एम आर आर" automatically.'}
                </p>
              </form>

              {/* Existing Member List */}
              <div className="space-y-2">
                {memberProfiles.map((profile) => {
                  const isEditing = editingMemberId === profile.id;
                  const isLast = memberProfiles.length <= 1;

                  if (isEditing) {
                    return (
                      <div
                        key={profile.id}
                        className="p-3 rounded-xl border border-emerald-300 bg-emerald-50/40 space-y-2"
                      >
                        <input
                          type="text"
                          value={editMemberName}
                          onChange={(e) => setEditMemberName(e.target.value)}
                          placeholder={isHi ? 'पूरा नाम' : 'Full name'}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                        />
                        <input
                          type="text"
                          value={editMemberAliases}
                          onChange={(e) => setEditMemberAliases(e.target.value)}
                          placeholder={isHi ? 'शॉर्ट फॉर्म (कॉमा से अलग)' : 'Short forms (comma separated)'}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemberId(null);
                              setFormError(null);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
                          >
                            {isHi ? 'रद्द करें' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveMemberEdit(profile.id)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isHi ? 'सेव' : 'Save'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  const isDefault = profile.id === effectiveDefaultId;

                  return (
                    <div
                      key={profile.id}
                      data-testid={`member-row-${profile.id}`}
                      className={`p-2.5 rounded-xl border bg-white flex items-center justify-between gap-2 ${
                        isDefault ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="text-xs font-bold text-slate-900 break-words">
                            {profile.name}
                          </span>
                          {isDefault && (
                            <span
                              data-testid="default-member-badge"
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black shrink-0"
                            >
                              <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-600" />
                              <span>{isHi ? 'डिफ़ॉल्ट' : 'Default'}</span>
                            </span>
                          )}
                        </div>
                        {profile.aliases.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {profile.aliases.map((alias) => (
                              <span
                                key={alias}
                                className="inline-block px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold"
                              >
                                {alias}
                              </span>
                            ))}
                          </div>
                        )}
                        {!isDefault && onChangeDefaultPaidByMemberId && (
                          <button
                            type="button"
                            data-testid={`set-default-member-${profile.id}`}
                            onClick={() => onChangeDefaultPaidByMemberId(profile.id)}
                            className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-[10px] font-bold text-slate-600 hover:text-amber-800 transition-colors cursor-pointer"
                          >
                            <Star className="w-2.5 h-2.5" />
                            <span>
                              {isHi ? 'डिफ़ॉल्ट करें' : 'Set Default (डिफ़ॉल्ट करें)'}
                            </span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMemberId(profile.id);
                            setEditMemberName(profile.name);
                            setEditMemberAliases(profile.aliases.join(', '));
                            setFormError(null);
                          }}
                          aria-label={`Edit ${profile.name}`}
                          className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isLast}
                          onClick={() => handleDeleteMember(profile.id, profile.name)}
                          aria-label={`Delete ${profile.name}`}
                          title={isLast ? (isHi ? 'कम से कम 1 नाम ज़रूरी है' : 'At least 1 name is required') : undefined}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            isLast
                              ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {memberProfiles.length === 1 && (
                  <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    {isHi ? 'कम से कम 1 नाम ज़रूरी है' : 'At least 1 name is required.'}
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Add Bought For Extra Form */}
              <form onSubmit={handleAddExtra} className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <p className="text-[11px] font-bold text-slate-600">
                  {isHi
                    ? 'अतिरिक्त लक्ष्य जोड़ें (जैसे: Entire Household, दुकान, बाइक)'
                    : 'Add extra targets (e.g. Entire Household, Shop, Bike)'}
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newExtra}
                    onChange={(e) => setNewExtra(e.target.value)}
                    placeholder={isHi ? 'नाम (जैसे: दुकान, बाइक)' : 'Target (e.g. Shop, Bike)'}
                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    data-testid="manage-names-add-extra-btn"
                    className="shrink-0 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHi ? 'जोड़ें' : 'Add'}</span>
                  </button>
                </div>
              </form>

              {/* Existing Bought For Extras */}
              <div className="space-y-2">
                {boughtForExtras.map((extra) => {
                  const isEditing = editingExtra === extra;
                  const isLast = boughtForExtras.length <= 1;

                  if (isEditing) {
                    return (
                      <div
                        key={extra}
                        className="p-3 rounded-xl border border-emerald-300 bg-emerald-50/40 space-y-2"
                      >
                        <input
                          type="text"
                          value={editExtraValue}
                          onChange={(e) => setEditExtraValue(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white text-slate-900"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExtra(null);
                              setFormError(null);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
                          >
                            {isHi ? 'रद्द करें' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveExtraEdit(extra)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isHi ? 'सेव' : 'Save'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={extra}
                      className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-bold text-slate-900 truncate">{extra}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExtra(extra);
                            setEditExtraValue(extra);
                            setFormError(null);
                          }}
                          aria-label={`Edit ${extra}`}
                          className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isLast}
                          onClick={() => handleDeleteExtra(extra)}
                          aria-label={`Delete ${extra}`}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            isLast
                              ? 'bg-slate-100 text-slate-300 cursor-not-allowed'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
