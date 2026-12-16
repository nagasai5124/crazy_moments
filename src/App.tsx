import React, { useEffect, useState } from 'react';
import {
  Camera,
  Sparkles,
  Pencil,
  Check,
  X,
  Plus,
  Download,
  Trash2,
  Calendar,
  BookOpen,
  Image as ImageIcon,
  Lock,
  LogOut,
} from 'lucide-react';
import { MONTHLY_THEMES } from './themes/monthlyThemes';
import { compressImageForUpload } from './utils/imageCompress';
import { generateMonthlyPosterBlobUrl, MemoryItem } from './utils/posterGenerator';
import { AuthGate } from './components/AuthGate';

interface UnlockedMonth {
  year: number;
  month: number;
  themeName: string;
}

export default function App() {
  const now = new Date();
  const currentYear = now.getFullYear();

  // Authentication state
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authUserLabel, setAuthUserLabel] = useState<string>('');
  const [ownerName, setOwnerName] = useState<string>('Little Moments');
  const [cfAccessEmail, setCfAccessEmail] = useState<string | null>(null);
  const [authMethod, setAuthMethod] = useState<'cloudflare-access' | 'passcode' | null>(null);

  // Scrapbook state
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [unlockedMonths, setUnlockedMonths] = useState<UnlockedMonth[]>([]);
  const [activeMonth, setActiveMonth] = useState<number>(now.getMonth() + 1);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Theme customization state
  const [isEditingTheme, setIsEditingTheme] = useState(false);
  const [draftThemeName, setDraftThemeName] = useState('');

  // Mobile card flip & Desktop detail modal
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [selectedMemory, setSelectedMemory] = useState<MemoryItem | null>(null);

  // Upload modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string>('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadDate, setUploadDate] = useState(now.toISOString().slice(0, 10));
  const [uploadSticker, setUploadSticker] = useState('✨');
  const [isUploading, setIsUploading] = useState(false);

  // Collage poster modal
  const [posterUrl, setPosterUrl] = useState<string>('');
  const [isGeneratingPoster, setIsGeneratingPoster] = useState(false);

  const activeThemeStyle = MONTHLY_THEMES[activeMonth] || MONTHLY_THEMES[1];
  const activeMonthMeta = unlockedMonths.find((m) => m.month === activeMonth);
  const displayThemeName = activeMonthMeta?.themeName || activeThemeStyle.defaultThemeName;

  // Apply active monthly CSS variables globally
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--bg-color', activeThemeStyle.bg);
    root.style.setProperty('--accent-color', activeThemeStyle.accent);
    root.style.setProperty('--accent-soft', activeThemeStyle.accentSoft);
    root.style.setProperty('--text-color', activeThemeStyle.text);
    root.style.setProperty('--tape-color', activeThemeStyle.tape);
  }, [activeThemeStyle]);

  // 1. Check Cloudflare Authentication Session on startup
  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((data) => {
        setOwnerName(data.ownerName || 'Little Moments');
        setCfAccessEmail(data.cfAccessEmail || null);
        setAuthMethod(data.method || null);
        if (data.authenticated) {
          setIsAuthenticated(true);
          setAuthUserLabel(data.user || data.ownerName || 'Owner');
        }
      })
      .finally(() => setAuthChecking(false));
  }, []);

  // 2. Fetch unlocked months once authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    async function loadMonths() {
      const res = await fetch(`/api/months?year=${selectedYear}`);
      if (res.status === 401) {
        setIsAuthenticated(false);
        return;
      }
      const data = await res.json();
      const list: UnlockedMonth[] = data.months || [];
      setUnlockedMonths(list);

      if (list.length > 0 && !list.some((m) => m.month === activeMonth)) {
        setActiveMonth(list[list.length - 1].month);
      }
    }
    loadMonths();
  }, [isAuthenticated, selectedYear]);

  // 3. Fetch memories whenever activeMonth or selectedYear changes
  useEffect(() => {
    if (!isAuthenticated || !unlockedMonths.some((m) => m.month === activeMonth)) return;
    setLoading(true);
    fetch(`/api/memories?year=${selectedYear}&month=${activeMonth}`)
      .then((r) => {
        if (r.status === 401) {
          setIsAuthenticated(false);
          return { memories: [] };
        }
        return r.json();
      })
      .then((data) => {
        setMemories(data.memories || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [isAuthenticated, selectedYear, activeMonth, unlockedMonths]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setIsAuthenticated(false);
    setMemories([]);
  }

  // Save customized theme name to Cloudflare D1
  async function handleSaveThemeName() {
    const trimmed = draftThemeName.trim();
    if (!trimmed) return;
    const res = await fetch(`/api/months/${selectedYear}/${activeMonth}/theme`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ themeName: trimmed }),
    });
    if (res.ok) {
      setUnlockedMonths((prev) =>
        prev.map((m) => (m.month === activeMonth ? { ...m, themeName: trimmed } : m))
      );
      setIsEditingTheme(false);
    }
  }

  function handleFilePick(file?: File) {
    if (!file) return;
    setUploadFile(file);
    setUploadPreview(URL.createObjectURL(file));
  }

  // Submit new memory to Cloudflare R2 + D1
  async function handleCreateMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile || !uploadTitle.trim() || !uploadCaption.trim()) return;

    setIsUploading(true);
    try {
      const compressed = await compressImageForUpload(uploadFile);
      const formData = new FormData();
      formData.append('photo', compressed, 'memory.jpg');
      formData.append('title', uploadTitle.trim());
      formData.append('caption', uploadCaption.trim());
      formData.append('entryDate', uploadDate);
      formData.append('sticker', uploadSticker);

      const res = await fetch('/api/memories', {
        method: 'POST',
        body: formData,
      });

      if (res.ok) {
        const { memory } = await res.json();
        if (memory.year === selectedYear && memory.month === activeMonth) {
          setMemories((prev) => [memory, ...prev]);
        } else {
          setSelectedYear(memory.year);
          setActiveMonth(memory.month);
        }
        setIsUploadOpen(false);
        setUploadFile(null);
        setUploadPreview('');
        setUploadTitle('');
        setUploadCaption('');
      } else {
        const err = await res.json();
        alert(err.error || 'Could not upload memory.');
      }
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSparkle(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    const res = await fetch(`/api/memories/${id}/sparkle`, { method: 'POST' });
    if (res.ok) {
      const { sparkles } = await res.json();
      setMemories((prev) => prev.map((m) => (m.id === id ? { ...m, sparkles } : m)));
    }
  }

  async function handleDeleteMemory(id: string) {
    if (!confirm('Remove this memory from your scrapbook?')) return;
    const res = await fetch(`/api/memories/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setMemories((prev) => prev.filter((m) => m.id !== id));
      setSelectedMemory(null);
    }
  }

  async function handleCreatePoster() {
    setIsGeneratingPoster(true);
    try {
      if (posterUrl) URL.revokeObjectURL(posterUrl);
      const url = await generateMonthlyPosterBlobUrl(
        activeThemeStyle,
        displayThemeName,
        selectedYear,
        memories
      );
      setPosterUrl(url);
    } finally {
      setIsGeneratingPoster(false);
    }
  }

  function closePosterModal() {
    if (posterUrl) URL.revokeObjectURL(posterUrl);
    setPosterUrl('');
  }

  function openUploadForActiveMonth() {
    const paddedMonth = String(activeMonth).padStart(2, '0');
    const today = new Date();
    const isCurrentMonth =
      today.getFullYear() === selectedYear && today.getMonth() + 1 === activeMonth;
    const defaultDay = isCurrentMonth ? String(today.getDate()).padStart(2, '0') : '01';
    setUploadDate(`${selectedYear}-${paddedMonth}-${defaultDay}`);
    setUploadSticker(activeThemeStyle.stickers[0]);
    setIsUploadOpen(true);
  }

  // Loading splash while checking Cloudflare session
  if (authChecking) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3">
        <span className="text-4xl animate-bounce">{activeThemeStyle.stickers[0]}</span>
        <p className="text-xs font-bold opacity-70">Checking Cloudflare session...</p>
      </div>
    );
  }

  // Show Cloudflare Authentication Gate Page at the start
  if (!isAuthenticated) {
    return (
      <AuthGate
        theme={activeThemeStyle}
        ownerName={ownerName}
        cfAccessEmail={cfAccessEmail}
        onAuthenticated={(label) => {
          setAuthUserLabel(label);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh pb-28 md:pb-14">
      {/* Top Header */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-white/75 border-b border-black/5">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-2xl flex items-center justify-center text-lg shadow-sm"
              style={{ backgroundColor: activeThemeStyle.accentSoft }}
            >
              {activeThemeStyle.stickers[0]}
            </span>
            <div>
              <h1 className="font-serif-display font-bold text-lg sm:text-xl leading-tight">
                {ownerName}
              </h1>
              <p className="text-[11px] opacity-70 hidden sm:block">
                Signed in as {authUserLabel}
              </p>
            </div>
          </div>

          {/* Year Switcher + Actions */}
          <div className="flex items-center gap-2">
            <select
              aria-label="Select year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white border border-black/10 shadow-xs cursor-pointer"
            >
              {[currentYear - 1, currentYear].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>

            <button
              onClick={handleCreatePoster}
              disabled={memories.length === 0 || isGeneratingPoster}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-white border border-black/10 shadow-xs hover:bg-black/5 disabled:opacity-40 cursor-pointer transition"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              {isGeneratingPoster ? 'Creating HD...' : 'Combine Month Album'}
            </button>

            <button
              onClick={openUploadForActiveMonth}
              style={{ backgroundColor: activeThemeStyle.accent }}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white shadow-sm hover:opacity-95 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              Add Memory
            </button>

            {authMethod !== 'cloudflare-access' && (
              <button
                onClick={handleLogout}
                title="Lock Scrapbook"
                className="p-2 rounded-full bg-white border border-black/10 hover:bg-black/5 cursor-pointer transition"
              >
                <LogOut className="w-3.5 h-3.5 opacity-75" />
              </button>
            )}
          </div>
        </div>

        {/* Progressive Unlocked Months Strip */}
        <div className="max-w-6xl mx-auto px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {unlockedMonths.map((item) => {
            const mTheme = MONTHLY_THEMES[item.month];
            const isActive = item.month === activeMonth;
            return (
              <button
                key={item.month}
                onClick={() => {
                  setActiveMonth(item.month);
                  setIsEditingTheme(false);
                }}
                style={
                  isActive
                    ? { backgroundColor: mTheme.accent, color: '#FFFFFF' }
                    : { backgroundColor: '#FFFFFF' }
                }
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                  isActive ? 'border-transparent shadow-sm scale-105' : 'border-black/10 opacity-80 hover:opacity-100'
                }`}
              >
                <span>{mTheme.stickers[0]}</span>
                <span>{mTheme.shortName}</span>
              </button>
            );
          })}

          {unlockedMonths.length < 12 && selectedYear === currentYear && (
            <span
              title="Future months unlock automatically on the 1st of each month"
              className="shrink-0 px-3 py-1.5 rounded-full text-xs font-medium bg-black/5 opacity-60 inline-flex items-center gap-1 select-none"
            >
              <Lock className="w-3 h-3" />
              Next month unlocks on the 1st
            </span>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 pt-6">
        {/* Month Banner + Customizable Theme Name */}
        <section className="bg-white/85 backdrop-blur-xs rounded-3xl p-5 sm:p-7 border border-black/5 shadow-xs mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              {isEditingTheme ? (
                <div className="inline-flex items-center gap-1.5 bg-white border border-black/15 rounded-full px-3 py-1">
                  <input
                    type="text"
                    value={draftThemeName}
                    onChange={(e) => setDraftThemeName(e.target.value)}
                    maxLength={48}
                    placeholder="Custom theme name..."
                    className="text-xs font-bold focus:outline-none w-44"
                    autoFocus
                  />
                  <button
                    onClick={handleSaveThemeName}
                    className="p-1 rounded-full bg-emerald-500 text-white cursor-pointer"
                    title="Save theme name"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => setIsEditingTheme(false)}
                    className="p-1 rounded-full bg-black/10 cursor-pointer"
                    title="Cancel"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setDraftThemeName(displayThemeName);
                    setIsEditingTheme(true);
                  }}
                  style={{
                    backgroundColor: activeThemeStyle.accentSoft,
                    color: activeThemeStyle.text,
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold hover:opacity-85 cursor-pointer transition"
                  title="Click to customize this month's theme name"
                >
                  <span>
                    {activeThemeStyle.stickers[0]} {displayThemeName}
                  </span>
                  <Pencil className="w-3 h-3 opacity-60" />
                </button>
              )}

              <span className="text-xs font-semibold opacity-60">
                • {memories.length} {memories.length === 1 ? 'memory' : 'memories'}
              </span>
            </div>

            <h2 className="font-serif-display text-2xl sm:text-4xl font-bold">
              {activeThemeStyle.fullName} {selectedYear}
            </h2>
            <p className="font-handwriting text-xl sm:text-2xl opacity-80 mt-1">
              “{activeThemeStyle.quote}”
            </p>
          </div>

          {/* Soundtrack & Stickers Badge */}
          <div className="flex flex-col sm:items-end gap-2">
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-black/[0.03] border border-black/5 text-xs font-semibold">
              <span className="animate-spin [animation-duration:8s]">💿</span>
              <span>{activeThemeStyle.song}</span>
            </div>
            <div className="flex items-center gap-1.5 text-lg">
              {activeThemeStyle.stickers.map((s, idx) => (
                <span key={idx} className="hover:scale-125 transition-transform select-none">
                  {s}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Scrapbook Polaroid Grid */}
        {loading ? (
          <div className="text-center py-20 opacity-60 font-semibold">
            Loading {activeThemeStyle.fullName} scrapbook...
          </div>
        ) : memories.length === 0 ? (
          <div className="bg-white/80 rounded-3xl p-10 text-center border border-dashed border-black/15 max-w-md mx-auto my-8">
            <div className="text-4xl mb-3">{activeThemeStyle.stickers[0]}</div>
            <h3 className="font-serif-display text-xl font-bold mb-1">
              No memories in {activeThemeStyle.fullName} yet
            </h3>
            <p className="text-sm opacity-75 mb-5">
              Snap a cozy photo or upload a moment from today to start your {displayThemeName} page.
            </p>
            <button
              onClick={openUploadForActiveMonth}
              style={{ backgroundColor: activeThemeStyle.accent }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-bold text-white shadow-sm cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Add First Memory
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7 sm:gap-8">
            {memories.map((item) => {
              const isFlipped = !!flippedCards[item.id];
              return (
                <article
                  key={item.id}
                  onClick={() => {
                    if (window.innerWidth < 768) {
                      setFlippedCards((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                    } else {
                      setSelectedMemory(item);
                    }
                  }}
                  style={{ transform: `rotate(${item.tilt}deg)` }}
                  className="polaroid-card relative p-3.5 pb-5 rounded-sm cursor-pointer select-none"
                >
                  {/* Washi Tape */}
                  <div className="washi-tape w-24 h-6 mx-auto -mt-6 mb-2.5 opacity-90" />

                  {/* Mobile Tap-to-Flip Back View */}
                  {isFlipped ? (
                    <div
                      style={{ backgroundColor: activeThemeStyle.accentSoft }}
                      className="aspect-square rounded-xs p-5 flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between text-xs font-bold opacity-70">
                        <span>{item.entry_date}</span>
                        <span>Tap to flip back ↻</span>
                      </div>
                      <p className="font-handwriting text-2xl leading-relaxed my-auto">
                        {item.caption}
                      </p>
                      <div className="flex justify-between items-center">
                        <span className="text-xl">{item.sticker}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteMemory(item.id);
                          }}
                          className="text-xs text-red-600 font-bold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Photo */}
                      <div className="relative aspect-square bg-black/5 overflow-hidden rounded-xs">
                        <img
                          src={`/api/images/${item.image_key}`}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute top-2.5 right-2.5 text-2xl drop-shadow-sm">
                          {item.sticker}
                        </span>
                      </div>

                      {/* Handwritten Caption & Sparkle Stamp */}
                      <div className="pt-3 px-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-handwriting text-2xl font-bold leading-tight">
                            {item.title}
                          </h3>
                          <button
                            onClick={(e) => handleSparkle(e, item.id)}
                            style={{ backgroundColor: activeThemeStyle.accentSoft }}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold hover:scale-110 transition cursor-pointer"
                            title="Stamp a sparkle"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>{item.sparkles}</span>
                          </button>
                        </div>

                        <p className="text-xs opacity-75 line-clamp-2 mt-1">{item.caption}</p>

                        <div className="flex items-center justify-between mt-3 pt-2 border-t border-black/5 text-[11px] font-semibold opacity-60">
                          <span>{item.entry_date}</span>
                          <span className="md:hidden">Tap to read note ↻</span>
                        </div>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/90 backdrop-blur-md border-t border-black/10 px-6 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex items-center justify-between">
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex flex-col items-center gap-0.5 text-[11px] font-bold opacity-80"
        >
          <BookOpen className="w-5 h-5" />
          <span>Scrapbook</span>
        </button>

        <button
          onClick={openUploadForActiveMonth}
          style={{ backgroundColor: activeThemeStyle.accent }}
          className="-mt-7 w-14 h-14 rounded-full text-white shadow-lg flex items-center justify-center active:scale-95 transition"
          aria-label="Add new memory"
        >
          <Plus className="w-7 h-7" />
        </button>

        <button
          onClick={handleCreatePoster}
          disabled={memories.length === 0 || isGeneratingPoster}
          className="flex flex-col items-center gap-0.5 text-[11px] font-bold opacity-80 disabled:opacity-35"
        >
          <ImageIcon className="w-5 h-5" />
          <span>HD Poster</span>
        </button>
      </nav>

      {/* Upload Memory Modal */}
      {isUploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleCreateMemory}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif-display text-xl font-bold">
                New {activeThemeStyle.fullName} Memory
              </h3>
              <button
                type="button"
                onClick={() => setIsUploadOpen(false)}
                className="p-1.5 rounded-full bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFilePick(e.dataTransfer.files?.[0]);
              }}
              style={{ backgroundColor: activeThemeStyle.accentSoft }}
              className="block rounded-2xl border-2 border-dashed border-black/15 p-4 text-center cursor-pointer mb-4 overflow-hidden"
            >
              {uploadPreview ? (
                <img
                  src={uploadPreview}
                  alt="Preview"
                  className="max-h-56 mx-auto rounded-xl object-cover"
                />
              ) : (
                <div className="py-6 flex flex-col items-center gap-2">
                  <Camera className="w-8 h-8 opacity-70" />
                  <span className="text-xs font-bold">
                    Tap to take a photo or drag & drop here
                  </span>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                required
                onChange={(e) => handleFilePick(e.target.files?.[0])}
                className="hidden"
              />
            </label>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">Moment Title</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g., Iced matcha & rainy window"
                  className="w-full px-3.5 py-2 rounded-xl border border-black/15 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={uploadDate}
                    max={now.toISOString().slice(0, 10)}
                    onChange={(e) => setUploadDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-black/15 text-xs font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">Cute Sticker</label>
                  <div className="flex items-center gap-1.5 bg-black/[0.03] p-1.5 rounded-xl justify-between">
                    {activeThemeStyle.stickers.map((st) => (
                      <button
                        type="button"
                        key={st}
                        onClick={() => setUploadSticker(st)}
                        className={`w-7 h-7 rounded-lg text-base flex items-center justify-center cursor-pointer ${
                          uploadSticker === st ? 'bg-white shadow-xs scale-110' : 'opacity-65'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Diary Note</label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="Write a little note about how today felt..."
                  className="w-full px-3.5 py-2 rounded-xl border border-black/15 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isUploading}
              style={{ backgroundColor: activeThemeStyle.accent }}
              className="w-full mt-5 py-3 rounded-full text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {isUploading ? 'Saving HD Photo...' : 'Paste Into Scrapbook'}
            </button>
          </form>
        </div>
      )}

      {/* Desktop Lightbox Detail Modal */}
      {selectedMemory && (
        <div
          onClick={() => setSelectedMemory(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl grid md:grid-cols-2"
          >
            <div className="bg-black/5 aspect-square md:aspect-auto">
              <img
                src={`/api/images/${selectedMemory.image_key}`}
                alt={selectedMemory.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold opacity-65">
                    <Calendar className="w-3.5 h-3.5" />
                    {selectedMemory.entry_date}
                  </span>
                  <button
                    onClick={() => setSelectedMemory(null)}
                    className="p-1.5 rounded-full bg-black/5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <h3 className="font-serif-display text-2xl font-bold mb-3">
                  {selectedMemory.sticker} {selectedMemory.title}
                </h3>
                <p className="font-handwriting text-2xl leading-relaxed opacity-90">
                  {selectedMemory.caption}
                </p>
              </div>

              <div className="pt-4 mt-6 border-t border-black/10 flex items-center justify-between">
                <button
                  onClick={(e) => handleSparkle(e, selectedMemory.id)}
                  style={{ backgroundColor: activeThemeStyle.accentSoft }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {selectedMemory.sparkles} Sparkles
                </button>

                <button
                  onClick={() => handleDeleteMemory(selectedMemory.id)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Memory
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* End-of-Month Ultra-HD Collage Poster Modal */}
      {posterUrl && (
        <div
          onClick={closePosterModal}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl p-5 max-w-md w-full text-center shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="text-left">
                <h3 className="font-serif-display font-bold text-lg leading-tight">
                  {activeThemeStyle.fullName} Combined Album
                </h3>
                <span className="text-[11px] font-semibold opacity-60">
                  Ultra-HD • 2160 × 3040 px JPEG
                </span>
              </div>
              <button
                onClick={closePosterModal}
                className="p-1.5 rounded-full bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <img
              src={posterUrl}
              alt="Monthly Scrapbook Poster"
              className="max-h-[60dvh] mx-auto rounded-xl shadow-md border border-black/10"
            />

            <a
              href={posterUrl}
              download={`${selectedYear}-${String(activeMonth).padStart(2, '0')}-${displayThemeName
                .toLowerCase()
                .replace(/\s+/g, '-')}-HD.jpg`}
              style={{ backgroundColor: activeThemeStyle.accent }}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 py-3 rounded-full text-sm font-bold text-white shadow-md"
            >
              <Download className="w-4 h-4" />
              Download Ultra-HD Image (.JPG)
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
