import React, { useState, useMemo } from 'react';
import {
  Plus,
  MessageSquare,
  Trash2,
  Search,
  History,
  Languages,
  Paperclip,
  X,
  Loader2,
} from 'lucide-react';
import { SakhiChatPanel } from '../../components/sakhi/SakhiChatPanel';
import { SakhiFormattedText } from '../../components/sakhi/SakhiFormattedText';
import { useSakhi } from '../../contexts/SakhiContext';

export const SakhiPage: React.FC = () => {
  const {
    sessions,
    activeSessionId,
    isSessionsLoading,
    selectSession,
    startNewConversation,
    deleteSession,
    language,
    setLanguage,
  } = useSakhi();

  const [historySearch, setHistorySearch] = useState('');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  const filteredSessions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      s =>
        s.title.toLowerCase().includes(q) ||
        (s.summary || '').toLowerCase().includes(q)
    );
  }, [sessions, historySearch]);

  const formatSessionDate = (iso: string) => {
    try {
      const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
      if (isNaN(d.getTime())) return iso;
      return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white rounded-3xl border border-[#D7EBFB] shadow-[0_8px_32px_rgba(25,118,210,0.08)] overflow-hidden">
      <div className="p-4 border-b border-[#D7EBFB] bg-gradient-to-r from-[#EDF6FD] to-[#E0F2F1] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black text-[#0D47A1]">
            <History className="w-4 h-4 text-[#26A69A]" />
            <span>
              {language === 'kn' ? 'ಕನ್ನಡ ಹಿಂದಿನ ಚಾಟ್‌ಗಳು' : 'English Chat History'}
            </span>
          </div>
          {mobileHistoryOpen && (
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(false)}
              className="lg:hidden p-1 rounded-lg text-midnight-600 hover:bg-white"
              aria-label="Close history"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Separate Chat Sheet Tabs (English vs Kannada) */}
        <div
          className="grid grid-cols-2 gap-1.5 p-1 bg-white rounded-xl border border-[#D7EBFB]"
          role="tablist"
          aria-label="Language chat workspace tabs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={language === 'en'}
            onClick={() => setLanguage('en')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
              language === 'en'
                ? 'bg-[#0D47A1] text-white shadow-xs'
                : 'text-midnight-700 hover:bg-[#F4F9FD]'
            }`}
          >
            English Sheet
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={language === 'kn'}
            onClick={() => setLanguage('kn')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
              language === 'kn'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-midnight-700 hover:bg-[#F4F9FD]'
            }`}
          >
            ಕನ್ನಡ Sheet
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            startNewConversation();
            setMobileHistoryOpen(false);
          }}
          className="w-full py-2.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          {language === 'kn' ? 'ಹೊಸ ಕನ್ನಡ ಸಂಭಾಷಣೆ' : 'New English Chat'}
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-midnight-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={historySearch}
            onChange={e => setHistorySearch(e.target.value)}
            placeholder={language === 'kn' ? 'ಹಳೆಯ ಚಾಟ್ ಹುಡುಕಿ...' : 'Search conversations...'}
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#D7EBFB] rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 text-midnight-950"
          />
        </div>
      </div>

      {/* Saved Sessions List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 bg-[#F4F9FD]/40">
        {isSessionsLoading && sessions.length === 0 ? (
          <div className="p-6 text-center text-xs text-midnight-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
            <span>Loading conversations...</span>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="p-6 text-center text-xs text-midnight-500">
            {historySearch
              ? 'No matching conversations found.'
              : language === 'kn'
              ? 'ಹಿಂದಿನ ಸಂಭಾಷಣೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.'
              : 'Your saved conversations with Sakhi will appear here.'}
          </div>
        ) : (
          filteredSessions.map(sess => {
            const isActive = sess.id === activeSessionId;
            return (
              <div
                key={sess.id}
                className={`group relative rounded-2xl border p-3 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white border-teal-500 shadow-sm ring-1 ring-teal-500/20'
                    : 'bg-white/80 hover:bg-white border-[#D7EBFB] hover:border-teal-300'
                }`}
                onClick={() => {
                  selectSession(sess.id);
                  setMobileHistoryOpen(false);
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <MessageSquare
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        isActive ? 'text-teal-600' : 'text-[#1976D2]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#26364A] truncate">{sess.title}</div>
                      {sess.summary && (
                        <div className="text-[11px] text-[#546E7A] line-clamp-1 mt-0.5">
                          <SakhiFormattedText text={sess.summary} />
                        </div>
                      )}
                      <div className="text-[10px] text-midnight-400 mt-1 flex items-center gap-2">
                        <span>{sess.messageCount} msgs</span>
                        <span>•</span>
                        <span>{formatSessionDate(sess.updatedAt)}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      deleteSession(sess.id);
                    }}
                    title="Delete conversation"
                    aria-label="Delete conversation"
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 opacity-70 group-hover:opacity-100 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Custom Features Footer: Language Toggle & Upload Info */}
      <div className="p-3 border-t border-[#D7EBFB] bg-white space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-midnight-700 flex items-center gap-1.5">
            <Languages className="w-3.5 h-3.5 text-teal-600" />
            Language
          </span>
          <div className="flex items-center gap-1 bg-surface-50 p-0.5 rounded-lg border border-midnight-200">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                language === 'en' ? 'bg-teal-600 text-white' : 'text-midnight-700'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('kn')}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                language === 'kn' ? 'bg-teal-600 text-white' : 'text-midnight-700'
              }`}
            >
              ಕನ್ನಡ
            </button>
          </div>
        </div>
        <div className="text-[10px] text-midnight-500 flex items-center gap-1.5">
          <Paperclip className="w-3 h-3 text-teal-600 shrink-0" />
          <span>Supports Image, PDF, DOC/DOCX uploads & Voice</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto animate-fade-in h-[calc(100vh-8.5rem)] min-h-[600px]">
      <div className="flex gap-4 h-full relative">
        {/* Desktop Previous Conversations Sidebar */}
        <div className="hidden lg:block w-80 shrink-0 h-full">{sidebarContent}</div>

        {/* Mobile Previous Conversations Drawer */}
        {mobileHistoryOpen && (
          <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex">
            <div className="w-80 max-w-[85vw] h-full p-2">{sidebarContent}</div>
            <div className="flex-1" onClick={() => setMobileHistoryOpen(false)} />
          </div>
        )}

        {/* Full Sakhi Chat Workspace */}
        <div className="flex-1 min-w-0 h-full">
          <SakhiChatPanel
            variant="page"
            showHistoryToggle
            onToggleHistory={() => setMobileHistoryOpen(true)}
          />
        </div>
      </div>
    </div>
  );
};
