import React, { useState, useRef, useEffect } from 'react';
import { MessageSquare, X, Send, Bot, Loader2 } from 'lucide-react';

interface AIChatBotProps {
  context: any;
}

export const AIChatBot: React.FC<AIChatBotProps> = ({ context }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage = input;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: userMessage }]);
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: userMessage, context })
      });
      const data = await response.json();
      setMessages((prev) => [...prev, { role: 'assistant', text: data.response || 'No response from intelligence core.' }]);
    } catch (e) {
      setMessages((prev) => [...prev, { role: 'assistant', text: 'Intelligence link error. Please try again.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 z-40 p-4 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white shadow-2xl shadow-cyan-600/50 transition-all"
      >
        <MessageSquare size={24} />
      </button>

      {isOpen && (
        <div className="fixed bottom-20 right-6 z-50 w-96 h-[500px] bg-slate-900/95 border border-slate-700 rounded-2xl shadow-2xl backdrop-blur-xl flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-5">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
            <div className="flex items-center gap-2 text-cyan-400 font-bold">
              <Bot size={20} /> Milz Intelligence AI
            </div>
            <button onClick={() => setIsOpen(false)} className="text-slate-400 hover:text-white">
              <X size={18} />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
            {messages.length === 0 && (
              <div className="text-center text-slate-500 text-sm mt-10">
                Command center online. Ask about current intel, trends, or situational awareness.
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`p-3 rounded-xl max-w-[85%] ${m.role === 'user' ? 'bg-cyan-950/80 text-white self-end' : 'bg-slate-800 text-slate-200 self-start'}`}>
                {m.text}
              </div>
            ))}
            {isLoading && (
              <div className="p-3 bg-slate-800 text-slate-400 rounded-xl self-start flex items-center gap-2">
                <Loader2 size={16} className="animate-spin" /> Processing intelligence...
              </div>
            )}
          </div>

          <div className="p-4 border-t border-slate-800 flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Ask for intel updates..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
            />
            <button onClick={handleSend} className="p-2 bg-cyan-600 rounded-xl text-white hover:bg-cyan-500">
              <Send size={18} />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
