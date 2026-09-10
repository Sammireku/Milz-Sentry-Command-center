import React, { useState, useEffect, useMemo } from 'react';
import { NewsArticle, SelectedIntelItem } from '../types';
import {
  Newspaper,
  X,
  Search,
  ExternalLink,
  Share2,
  Clock,
  Radio,
  Filter,
  Check,
  Maximize2,
  Minimize2,
  RefreshCw,
  Sparkles,
  Shield,
  Flame,
  Globe
} from 'lucide-react';

interface NewsWindowProps {
  isOpen: boolean;
  onClose: () => void;
  onShareIntel: (title: string, text: string, url?: string) => void;
}

export const NewsWindow: React.FC<NewsWindowProps> = ({
  isOpen,
  onClose,
  onShareIntel
}) => {
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isMaximized, setIsMaximized] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchNews = async () => {
    setLoading(true);
    try {
      const q = searchQuery.trim() || 'security OR disaster OR geopolitics OR energy';
      const res = await fetch(`/api/news?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.articles) {
          setArticles(data.articles);
        }
      }
    } catch (e) {
      console.warn('Error fetching news:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchNews();
    }
  }, [isOpen]);

  const filteredArticles = useMemo(() => {
    return articles.filter((art) => {
      const matchesCategory =
        selectedCategory === 'all' || art.category === selectedCategory;
      const matchesSearch =
        searchQuery.trim() === '' ||
        art.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        art.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        art.source.name.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [articles, selectedCategory, searchQuery]);

  if (!isOpen) return null;

  const handleShare = (art: NewsArticle) => {
    const shareText = `[MILZ SENTRY INTEL] ${art.title}\nSource: ${art.source.name}\nPublished: ${new Date(art.publishedAt).toUTCString()}\n${art.url}`;
    onShareIntel(art.title, shareText, art.url);
    setCopiedId(art.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getCategoryBadge = (cat?: string) => {
    switch (cat) {
      case 'defense':
        return 'bg-red-950 border-red-500/50 text-red-300';
      case 'geopolitics':
        return 'bg-purple-950 border-purple-500/50 text-purple-300';
      case 'disaster':
        return 'bg-amber-950 border-amber-500/50 text-amber-300';
      case 'energy':
        return 'bg-emerald-950 border-emerald-500/50 text-emerald-300';
      case 'markets':
        return 'bg-cyan-950 border-cyan-500/50 text-cyan-300';
      default:
        return 'bg-slate-800 border-slate-700 text-slate-300';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-sm pointer-events-auto">
      <div
        className={`bg-slate-900/95 border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col font-sans backdrop-blur-2xl transition-all duration-200 ${
          isMaximized ? 'w-full h-full max-w-none' : 'w-full max-w-4xl h-[85vh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Window Header Bar */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-950/90 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-cyan-950 border border-cyan-500/40 text-cyan-400">
              <Newspaper size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-100 font-mono-hud uppercase tracking-wider">
                  Global Intelligence & News Wire
                </h3>
                <span className="flex items-center gap-1 text-[10px] font-mono-hud bg-red-950 text-red-400 border border-red-500/40 px-1.5 py-0.2 rounded font-bold">
                  <Radio size={10} className="animate-pulse" /> LIVE STREAM
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-mono-hud">
                Verified Multi-Agency Open-Source Threat & Geopolitical Feed
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={fetchNews}
              disabled={loading}
              title="Refresh News"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin text-cyan-400' : ''} />
            </button>
            <button
              onClick={() => setIsMaximized(!isMaximized)}
              title={isMaximized ? 'Restore' : 'Maximize'}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              {isMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Filter and Search Ribbon */}
        <div className="p-3 bg-slate-950/60 border-b border-slate-800/80 flex flex-col sm:flex-row gap-2.5 items-center justify-between shrink-0">
          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 scrollbar-none font-mono-hud text-xs">
            {[
              { id: 'all', label: 'All Intel' },
              { id: 'geopolitics', label: 'Geopolitics' },
              { id: 'defense', label: 'Defense & Military' },
              { id: 'disaster', label: 'Hazards' },
              { id: 'energy', label: 'Energy & Cables' },
              { id: 'markets', label: 'Markets' }
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-2.5 py-1 rounded-xl text-xs whitespace-nowrap transition-all border ${
                  selectedCategory === cat.id
                    ? 'bg-cyan-950 border-cyan-500/50 text-cyan-300 font-bold shadow-sm'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-64 flex items-center bg-slate-900/90 border border-slate-800 focus-within:border-cyan-500/60 rounded-xl px-2.5 py-1.5">
            <Search size={14} className="text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search wire articles..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-slate-200">
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Breaking News Ticker */}
        {articles.length > 0 && (
          <div className="px-4 py-1.5 bg-cyan-950/40 border-b border-cyan-500/20 flex items-center gap-2 overflow-hidden shrink-0">
            <span className="text-[10px] font-mono-hud font-bold text-cyan-400 uppercase tracking-widest flex items-center gap-1 shrink-0">
              <Sparkles size={11} /> WIRE FLASH:
            </span>
            <div className="text-xs text-cyan-200 font-mono truncate">
              {articles[0].title}
            </div>
          </div>
        )}

        {/* News Grid Body */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {loading && articles.length === 0 ? (
            <div className="col-span-full py-16 flex flex-col items-center justify-center text-slate-400 font-mono-hud gap-2">
              <RefreshCw className="animate-spin w-6 h-6 text-cyan-400" />
              <span>SYNCHRONIZING GLOBAL NEWS WIRE...</span>
            </div>
          ) : filteredArticles.length === 0 ? (
            <div className="col-span-full py-16 flex flex-col items-center justify-center text-slate-400 font-mono-hud gap-1">
              <Globe className="w-8 h-8 text-slate-600 mb-2" />
              <span className="text-slate-200 font-semibold">No articles match current filters</span>
              <span className="text-xs text-slate-400">Try modifying keywords or switching categories</span>
            </div>
          ) : (
            filteredArticles.map((art) => {
              return (
                <div
                  key={art.id}
                  className="bg-slate-950/70 hover:bg-slate-900/90 border border-slate-800/90 hover:border-cyan-500/40 rounded-xl overflow-hidden flex flex-col justify-between transition-all group shadow-lg"
                >
                  {/* Article Media & Header */}
                  <div className="relative h-36 bg-slate-900 overflow-hidden shrink-0">
                    <img
                      src={art.urlToImage || 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=600&auto=format&fit=crop&q=80'}
                      alt={art.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-80 group-hover:opacity-100"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=600&auto=format&fit=crop&q=80';
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent"></div>

                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span
                        className={`text-[9px] font-mono-hud font-bold px-2 py-0.5 rounded border uppercase backdrop-blur-md ${getCategoryBadge(
                          art.category
                        )}`}
                      >
                        {art.category || 'INTEL'}
                      </span>
                    </div>

                    <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10px] font-mono-hud text-slate-300">
                      <span className="font-semibold text-cyan-300">{art.source.name}</span>
                      <span className="flex items-center gap-1 text-slate-400">
                        <Clock size={11} />
                        {new Date(art.publishedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                  </div>

                  {/* Article Text Content */}
                  <div className="p-3.5 flex flex-col gap-2 flex-1 justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-100 group-hover:text-cyan-300 transition-colors line-clamp-2">
                        {art.title}
                      </h4>
                      <p className="text-xs text-slate-400 mt-1.5 line-clamp-3 leading-relaxed">
                        {art.description}
                      </p>
                    </div>

                    {/* Footer Actions */}
                    <div className="flex items-center justify-between pt-2.5 border-t border-slate-800/80 font-mono-hud text-xs mt-2">
                      <button
                        onClick={() => handleShare(art)}
                        className="flex items-center gap-1 text-slate-400 hover:text-cyan-300 transition-colors py-1 px-2 rounded-lg hover:bg-slate-800"
                      >
                        {copiedId === art.id ? (
                          <>
                            <Check size={12} className="text-emerald-400" />
                            <span className="text-emerald-400 text-[11px]">Intel Copied</span>
                          </>
                        ) : (
                          <>
                            <Share2 size={12} />
                            <span className="text-[11px]">Share Intel</span>
                          </>
                        )}
                      </button>

                      <a
                        href={art.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300 text-[11px] font-semibold py-1 px-2 rounded-lg hover:bg-cyan-950/50 transition-colors"
                      >
                        <span>Full Report</span>
                        <ExternalLink size={11} />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
