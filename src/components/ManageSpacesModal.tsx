import React, { useState } from 'react';
import { X, Plus, Pencil, Trash2, Check, Layers } from 'lucide-react';
import { Workspace, Language } from '../types';

interface ManageSpacesModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  lang: Language;
  onSelectWorkspace: (id: string) => void;
  onAddWorkspace: (name: string, type: Workspace['type']) => void;
  onRenameWorkspace: (id: string, newName: string) => void;
  onDeleteWorkspace: (id: string) => void;
}

export const ManageSpacesModal: React.FC<ManageSpacesModalProps> = ({
  isOpen,
  onClose,
  workspaces,
  activeWorkspaceId,
  lang,
  onSelectWorkspace,
  onAddWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
}) => {
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceType, setNewSpaceType] = useState<Workspace['type']>('PERSONAL');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    onAddWorkspace(newSpaceName.trim(), newSpaceType);
    setNewSpaceName('');
  };

  const handleSaveRename = (id: string) => {
    if (editingName.trim()) {
      onRenameWorkspace(id, editingName.trim());
    }
    setEditingId(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Spaces"
    >
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {lang === 'hi' ? 'स्पेस प्रबंधित करें (Manage Spaces)' : 'Manage Spaces'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {lang === 'hi'
                  ? 'हर स्पेस का बैलेंस, वॉलेट और हिसाब 100% अलग रहता है'
                  : 'Each Space isolates its own Wallets, Balance, Ledger & Udhaar'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Manage Spaces"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Add New Space Form */}
          <form
            onSubmit={handleCreate}
            className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
          >
            <label className="block text-xs font-bold text-slate-800">
              {lang === 'hi' ? 'नया स्पेस बनाएं (Create New Space)' : 'Create New Space'}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newSpaceName}
                onChange={(e) => setNewSpaceName(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: घर, दुकान, ऑफिस...' : 'e.g. Home, My Shop, Trip...'}
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 text-slate-900"
                required
              />
              <select
                value={newSpaceType}
                onChange={(e) => setNewSpaceType(e.target.value as Workspace['type'])}
                className="px-2.5 py-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-700"
              >
                <option value="PERSONAL">{lang === 'hi' ? 'व्यक्तिगत' : 'Personal'}</option>
                <option value="FAMILY">{lang === 'hi' ? 'परिवार' : 'Family'}</option>
                <option value="BUSINESS">{lang === 'hi' ? 'व्यापार' : 'Business'}</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'hi' ? 'नया स्पेस जोड़ें' : 'Add Space'}</span>
            </button>
          </form>

          {/* Existing Spaces List */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-700 block">
              {lang === 'hi'
                ? `आपके स्पेस (${workspaces.length})`
                : `Your Spaces (${workspaces.length})`}
            </span>

            {workspaces.map((ws) => {
              const isEditing = editingId === ws.id;
              const isConfirmingDelete = confirmDeleteId === ws.id;
              const isActive = ws.id === activeWorkspaceId;

              return (
                <div
                  key={ws.id}
                  className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                    isActive
                      ? 'border-emerald-500 bg-emerald-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveRename(ws.id);
                      }}
                      className="flex items-center gap-1.5 flex-1"
                    >
                      <input
                        type="text"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-emerald-400 bg-white text-slate-900 font-semibold"
                        autoFocus
                      />
                      <button
                        type="submit"
                        aria-label="Save space name"
                        className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelectWorkspace(ws.id)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1"
                      >
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {ws.name}
                        </span>
                        {isActive && (
                          <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                            {lang === 'hi' ? 'सक्रिय' : 'Active'}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(ws.id);
                            setEditingName(ws.name);
                            setConfirmDeleteId(null);
                          }}
                          title="Rename Space"
                          aria-label={`Rename ${ws.name}`}
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        {workspaces.length > 1 && (
                          <>
                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteWorkspace(ws.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold bg-rose-600 text-white rounded-md hover:bg-rose-700"
                                >
                                  {lang === 'hi' ? 'हटाएं' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-1 text-[10px] font-medium bg-slate-100 text-slate-600 rounded-md"
                                >
                                  {lang === 'hi' ? 'नहीं' : 'No'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(ws.id)}
                                title="Delete Space"
                                aria-label={`Delete ${ws.name}`}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200/70 rounded-xl transition-colors"
          >
            {lang === 'hi' ? 'बंद करें' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
