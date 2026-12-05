import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGetOpenaiStatus, useHealthCheck } from '@workspace/api-client-react';
import { ArrowUp, Check, ChevronDown, Copy, Download, Ellipsis, Heart, MessageCircle, Plus, Share2, Sparkles, Trash2, X } from 'lucide-react';

type Variation = 'direct' | 'example' | 'analogy' | 'steps' | 'fresh-angle' | 'concise';
type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; createdAt: string };
type LocalConversation = { id: string; title: string; messages: ChatMessage[]; updatedAt: string; lastVariation?: Variation };
const STORE = 'liking-conversations-v1';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const variations: { id: Variation; label: string }[] = [
  { id: 'direct', label: 'Naturale' }, { id: 'example', label: 'Con un esempio' },
  { id: 'analogy', label: 'Per analogia' }, { id: 'steps', label: 'Passo dopo passo' },
  { id: 'fresh-angle', label: 'Un altro punto di vista' }, { id: 'concise', label: 'In breve' },
];
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
function chooseVariation(selected: Variation, previous?: Variation): Variation {
  if (selected !== previous) return selected;
  const alternatives = variations.filter((item) => item.id !== previous);
  return alternatives[Math.floor(Math.random() * alternatives.length)]?.id ?? selected;
}

function readHistory(): LocalConversation[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

export default function ChatHome() {
  const [chats, setChats] = useState<LocalConversation[]>(readHistory);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [variation, setVariation] = useState<Variation>('direct');
  const [showVariations, setShowVariations] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showInstall, setShowInstall] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const { data: status, isLoading: statusLoading, isError: statusError, refetch } = useGetOpenaiStatus({ query: { refetchInterval: 30000 } });
  const { isLoading: healthLoading } = useHealthCheck({ query: { refetchInterval: 60000 } });
  const active = useMemo(() => chats.find((chat) => chat.id === activeId) ?? null, [chats, activeId]);
  const messages = active?.messages ?? [];
  const ready = status?.ready === true;

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(chats)); }
    catch { setNotice('Impossibile salvare la cronologia in questo browser.'); }
  }, [chats]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages.length, messages.at(-1)?.content]);
  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setInstallPrompt(event); };
    const onInstalled = () => { setIsInstalled(true); setInstallPrompt(null); setShowInstall(false); };
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalled(isStandalone);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 2800);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const patchChat = useCallback((id: string, fn: (chat: LocalConversation) => LocalConversation) => {
    setChats((all) => all.map((chat) => chat.id === id ? fn(chat) : chat).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  }, []);
  const newChat = () => {
    abortRef.current?.abort(); setSending(false); setActiveId(null); setDraft(''); setShowHistory(false);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };
  const selectChat = (id: string) => {
    if (sending) abortRef.current?.abort();
    setSending(false); setActiveId(id); setShowHistory(false);
  };
  const deleteChat = (id: string) => {
    if (!window.confirm('Eliminare questa conversazione da questo dispositivo?')) return;
    if (activeId === id) abortRef.current?.abort();
    setChats((all) => all.filter((chat) => chat.id !== id));
    if (activeId === id) setActiveId(null);
    setNotice('Conversazione eliminata');
  };
  const copy = async (text: string, success = 'Copiato negli appunti') => {
    try { await navigator.clipboard.writeText(text); setNotice(success); }
    catch { setNotice('Impossibile copiare. Controlla i permessi del browser.'); }
  };
  const shareApp = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Liking', text: 'Una conversazione curiosa, ogni volta diversa.', url: location.href });
      else await copy(location.href, 'Link dell’app copiato');
    } catch (error) { if ((error as Error).name !== 'AbortError') await copy(location.href, 'Link dell’app copiato'); }
  };
  const getTranscript = (chat: LocalConversation) => `La nostra conversazione su Liking\n\n${chat.messages.map((message) => `${message.role === 'user' ? 'Tu' : 'Liking'}:\n${message.content}`).join('\n\n')}`;
  const shareChat = async () => {
    if (!active) return;
    const text = getTranscript(active);
    try {
      if (navigator.share) await navigator.share({ title: active.title, text });
      else await copy(text, 'Conversazione copiata');
    } catch (error) { if ((error as Error).name !== 'AbortError') await copy(text, 'Conversazione copiata'); }
    setShowMenu(false);
  };
  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const send = async (suggested?: string) => {
    const content = (suggested ?? draft).trim();
    if (!content || sending || !ready) return;
    const createdAt = new Date().toISOString();
    const userMessage: ChatMessage = { id: newId(), role: 'user', content, createdAt };
    const assistantId = newId();
    const chatId = activeId || newId();
    const existing = chats.find((item) => item.id === activeId);
    const responseVariation = chooseVariation(variation, existing?.lastVariation);
    const updated: LocalConversation = existing
      ? { ...existing, messages: [...existing.messages, userMessage, { id: assistantId, role: 'assistant', content: '', createdAt: new Date().toISOString() }], updatedAt: createdAt, lastVariation: responseVariation }
      : { id: chatId, title: content.length > 52 ? `${content.slice(0, 49).trimEnd()}…` : content, messages: [userMessage, { id: assistantId, role: 'assistant', content: '', createdAt: new Date().toISOString() }], updatedAt: createdAt, lastVariation: responseVariation };
    setChats((all) => [updated, ...all.filter((item) => item.id !== chatId)]);
    setActiveId(chatId); setDraft(''); setSending(true); setVariation(responseVariation);
    const controller = new AbortController();
    abortRef.current = controller;
    const history = [...(existing?.messages ?? []), userMessage].slice(-20).map(({ role, content: text }) => ({ role, content: text }));
    try {
      const response = await fetch(`${API_BASE_URL}/api/openai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, variation: responseVariation }),
        signal: controller.signal,
      });
      if (!response.ok) {
        let errorText = 'Non sono riuscita a rispondere. Riprova tra poco.';
        try { const body = await response.json(); if (typeof body.error === 'string') errorText = body.error; } catch { /* non-JSON error */ }
        throw new Error(errorText);
      }
      if (!response.body) throw new Error('Il flusso di risposta non è disponibile.');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let answer = '';
      let streamError = '';
      const consume = (raw: string) => {
        if (raw === '[DONE]') return;
        let text: unknown = raw;
        try {
          const packet = JSON.parse(raw);
          if (typeof packet.error === 'string') { streamError = packet.error; return; }
          text = packet.delta ?? packet.content ?? packet.choices?.[0]?.delta?.content ?? packet.choices?.[0]?.message?.content ?? '';
        } catch { /* Plain data lines are accepted. */ }
        if (typeof text !== 'string' || !text) return;
        answer += text;
        patchChat(chatId, (chat) => ({ ...chat, updatedAt: new Date().toISOString(), messages: chat.messages.map((message) => message.id === assistantId ? { ...message, content: answer } : message) }));
      };
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) if (line.startsWith('data:')) consume(line.slice(5).trimStart());
        if (done) break;
      }
      if (buffer.startsWith('data:')) consume(buffer.slice(5).trimStart());
      if (streamError) throw new Error(streamError);
      if (!answer) patchChat(chatId, (chat) => ({ ...chat, messages: chat.messages.filter((message) => message.id !== assistantId) }));
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        const message = (error as Error).message || 'Si è interrotta la connessione. Riprova.';
        patchChat(chatId, (chat) => ({ ...chat, messages: chat.messages.map((item) => item.id === assistantId ? { ...item, content: message } : item) }));
      }
    } finally {
      if (abortRef.current === controller) {
        setSending(false);
        abortRef.current = null;
        window.setTimeout(() => inputRef.current?.focus(), 40);
      }
    }
  };

  const history = <div className="flex h-full flex-col">
    <div className="mb-8 flex items-center gap-3 px-1">
      <div className="grid size-10 place-items-center rounded-[14px] bg-primary text-primary-foreground"><Heart size={20} strokeWidth={2.2} /></div>
      <div><div className="font-editorial text-[28px] leading-none">liking</div><div className="mt-1 text-[10px] font-semibold uppercase tracking-[.19em] text-muted-foreground">una mente vicina</div></div>
    </div>
    <button data-testid="button-new-chat" onClick={newChat} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:-translate-y-0.5 hover:shadow-md"><Plus size={17} /> Nuova conversazione</button>
    <div className="mb-3 mt-8 flex items-center justify-between px-1"><span className="text-[11px] font-bold uppercase tracking-[.15em] text-muted-foreground">Le tue conversazioni</span><span className="text-xs tabular-nums text-muted-foreground">{chats.length}</span></div>
    <div className="soft-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
      {chats.length ? chats.map((chat) => <div key={chat.id} className={`group flex items-center gap-1 rounded-xl px-2 transition ${activeId === chat.id ? 'bg-secondary' : 'hover:bg-secondary/70'}`}>
        <button data-testid={`button-open-chat-${chat.id}`} onClick={() => selectChat(chat.id)} className="min-w-0 flex-1 py-3 text-left"><span className="block truncate text-[13px] font-medium">{chat.title || 'Conversazione senza titolo'}</span><span className="mt-1 block text-[10px] text-muted-foreground">{new Date(chat.updatedAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} · {chat.messages.length} messaggi</span></button>
        <button aria-label={`Elimina ${chat.title}`} data-testid={`button-delete-chat-${chat.id}`} onClick={() => deleteChat(chat.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground opacity-0 transition hover:bg-destructive/10 hover:text-destructive focus:opacity-100 group-hover:opacity-100"><Trash2 size={15} /></button>
      </div>) : <div data-testid="empty-conversations" className="rounded-2xl border border-dashed border-border px-4 py-5 text-center"><MessageCircle size={19} className="mx-auto mb-2 text-accent" /><p className="text-xs leading-5 text-muted-foreground">Qui ritroverai le chiacchierate che vuoi tenere.</p></div>}
    </div>
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-3 flex items-center gap-2 px-1"><span className={`size-2 rounded-full ${statusLoading || healthLoading ? 'animate-pulse bg-amber-500' : ready ? 'bg-primary' : 'bg-accent'}`} /><span data-testid="status-service" className="text-[11px] text-muted-foreground">{statusLoading ? 'Controllo il servizio…' : statusError ? 'Servizio non raggiungibile' : ready ? `Chiave AI configurata${status?.model ? ` · ${status.model}` : ''}` : 'Servizio AI non configurato'}</span></div>
      <button data-testid="button-share-app" onClick={() => void shareApp()} className="flex w-full items-center gap-2 rounded-xl px-2 py-2.5 text-left text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"><Share2 size={15} /> Condividi Liking</button>
      <button data-testid="button-install-app" onClick={() => setShowInstall(true)} className="flex w-full items-center gap-2 rounded-xl px-2 py-2.5 text-left text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"><Download size={15} /> {isInstalled ? 'App installata' : 'Installa l’app'}</button>
    </div>
  </div>;

  return <div className="grain flex h-[100dvh] overflow-hidden bg-background text-foreground">
    <aside className="hidden w-[284px] shrink-0 border-r border-border/80 bg-background/70 px-5 py-6 backdrop-blur-sm md:flex md:flex-col">{history}</aside>
    {showHistory && <div className="fixed inset-0 z-40 md:hidden"><button aria-label="Chiudi cronologia" data-testid="button-close-history-backdrop" onClick={() => setShowHistory(false)} className="absolute inset-0 bg-foreground/25 backdrop-blur-[2px]" /><aside className="message-in relative z-10 flex h-full w-[min(86vw,330px)] flex-col border-r border-border bg-background px-5 py-6 shadow-xl"><button aria-label="Chiudi cronologia" data-testid="button-close-history" onClick={() => setShowHistory(false)} className="absolute right-4 top-4 grid size-9 place-items-center rounded-xl hover:bg-secondary"><X size={18} /></button>{history}</aside></div>}
    <main className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-[76px] shrink-0 items-center justify-between border-b border-border/65 px-4 sm:px-8">
        <div className="flex items-center gap-3"><button aria-label="Apri cronologia" data-testid="button-open-history" onClick={() => setShowHistory(true)} className="grid size-10 place-items-center rounded-xl border border-border bg-card/70 md:hidden"><Ellipsis size={20} /></button><div className="md:hidden"><span className="font-editorial text-[26px] leading-none">liking</span></div><div className="hidden items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] text-muted-foreground sm:flex"><span className={`size-1.5 rounded-full ${ready ? 'bg-primary' : 'bg-accent'}`} />{ready ? 'Qui, con te' : statusError ? 'Connessione da verificare' : 'Un momento…'}</div></div>
        <div className="flex items-center gap-2">{active && <button data-testid="button-share-conversation" onClick={() => void shareChat()} className="flex h-10 items-center gap-2 rounded-xl px-3 text-xs font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground"><Share2 size={16} /><span className="hidden sm:inline">Condividi</span></button>}
          <div className="relative"><button aria-label="Altre opzioni" data-testid="button-chat-menu" onClick={() => setShowMenu((value) => !value)} className="grid size-10 place-items-center rounded-xl border border-border bg-card/70 transition hover:bg-secondary"><Ellipsis size={19} /></button>
            {showMenu && <div className="absolute right-0 top-12 z-20 w-52 rounded-2xl border border-border bg-card p-1.5 shadow-xl"><button data-testid="button-menu-share-app" onClick={() => { setShowMenu(false); void shareApp(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs hover:bg-secondary"><Share2 size={15} /> Condividi Liking</button>{active && <button data-testid="button-menu-copy-chat" onClick={() => { void copy(getTranscript(active), 'Conversazione copiata'); setShowMenu(false); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs hover:bg-secondary"><Copy size={15} /> Copia conversazione</button>}<button data-testid="button-menu-install" onClick={() => { setShowMenu(false); setShowInstall(true); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs hover:bg-secondary"><Download size={15} /> Installa l’app</button></div>}
          </div>
        </div>
      </header>
      <section className="soft-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-6 sm:px-8"><div className={`mx-auto flex w-full max-w-[760px] flex-col ${messages.length ? 'min-h-full' : 'min-h-[calc(100dvh-280px)]'}`}>
        {!messages.length ? <div className="my-auto pb-8 pt-12 sm:pt-0">
          <div className="message-in mb-7 flex items-center gap-3"><div className="grid size-11 place-items-center rounded-[16px] bg-primary text-primary-foreground"><Heart size={21} /></div><span className="text-xs font-semibold uppercase tracking-[.18em] text-muted-foreground">Piacere, sono Liking</span></div>
          <h1 className="message-in max-w-[660px] font-editorial text-[clamp(3.25rem,9vw,6rem)] leading-[.94] tracking-[-.035em] sm:mb-6">Da dove<br className="sm:hidden" /> <em className="text-primary">cominciamo?</em></h1>
          <p className="message-in mt-5 max-w-[470px] text-[15px] leading-7 text-muted-foreground sm:text-[17px]">Una domanda al volo, un pensiero da mettere in ordine, o una curiosità che ti porti dietro. Sono qui.</p>
          <div className="mt-10 grid max-w-[620px] gap-2 sm:grid-cols-2">{['Perché certe canzoni ci riportano indietro nel tempo?', 'Aiutami a trovare un’idea per stasera', 'Spiegami una cosa difficile in modo semplice', 'Ho bisogno di vedere questa cosa da un’altra angolazione'].map((suggestion, index) => <button key={suggestion} data-testid={`button-suggestion-${index}`} onClick={() => void send(suggestion)} disabled={!ready || sending} className="group flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border border-border/90 bg-card/65 px-4 py-3 text-left text-[13px] leading-5 transition hover:-translate-y-0.5 hover:border-primary/45 hover:bg-card disabled:opacity-50"><span>{suggestion}</span><ArrowUp size={15} className="shrink-0 text-muted-foreground transition group-hover:text-primary" /></button>)}</div>
          <div className="mt-8 flex items-center gap-2 text-[11px] text-muted-foreground"><MessageCircle size={13} /> Le conversazioni restano salvate solo su questo dispositivo.</div>
        </div> : <div className="flex flex-col gap-7 py-9 sm:py-12">{messages.map((message, index) => <article key={message.id} data-testid={`message-${message.role}-${message.id}`} className={`message-in ${message.role === 'user' ? 'ml-auto max-w-[88%] sm:max-w-[78%]' : 'max-w-[94%] sm:max-w-[88%]'}`} style={{ animationDelay: `${Math.min(index, 5) * 35}ms` }}>
          {message.role === 'assistant' && <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-primary"><span className="grid size-6 place-items-center rounded-lg bg-primary/10"><Sparkles size={13} /></span> Liking</div>}
          <div className={`whitespace-pre-wrap text-[15px] leading-[1.8] sm:text-[16px] ${message.role === 'user' ? 'rounded-[22px] rounded-br-md bg-secondary px-5 py-3.5' : 'pl-1 text-foreground/90'}`}>{message.content || (sending && message.role === 'assistant' ? <span className="inline-flex items-center gap-2 text-sm text-muted-foreground"><span className="flex gap-1"><i className="size-1.5 animate-pulse rounded-full bg-primary" /><i className="size-1.5 animate-pulse rounded-full bg-primary [animation-delay:180ms]" /><i className="size-1.5 animate-pulse rounded-full bg-primary [animation-delay:360ms]" /></span> Sto pensando…</span> : null)}</div>
          {message.role === 'assistant' && message.content && <button aria-label="Copia risposta" data-testid={`button-copy-message-${message.id}`} onClick={() => void copy(message.content)} className="mt-2 grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"><Copy size={14} /></button>}
        </article>)}<div ref={bottomRef} /></div>}
      </div></section>
      <footer className="shrink-0 px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-2 sm:px-8 sm:pb-6"><div className="mx-auto max-w-[760px]">
        {!ready && !statusLoading && <div className="mb-2 flex items-center justify-between rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs"><span>{statusError ? 'Non riesco a raggiungere Liking.' : 'Liking è momentaneamente in pausa.'}</span><button data-testid="button-retry-status" onClick={() => void refetch()} className="font-semibold underline underline-offset-2">Riprova</button></div>}
        <div className="rounded-[24px] border border-border bg-card/90 p-2 shadow-[0_12px_40px_-24px_hsl(190_22%_16%/.3)] backdrop-blur-sm focus-within:border-primary/45">
          <textarea ref={inputRef} data-testid="input-message" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} placeholder="Scrivi quello che ti passa per la testa…" rows={2} maxLength={8000} className="max-h-40 min-h-[55px] w-full resize-none bg-transparent px-3 pt-2 text-[15px] leading-6 outline-none placeholder:text-muted-foreground/75 sm:px-4" />
          <div className="flex items-center justify-between gap-2 px-1 pb-0.5"><div className="relative">
            <button data-testid="button-variation" onClick={() => setShowVariations((value) => !value)} className="flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[11px] font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground"><Sparkles size={14} className="text-accent" /> {variations.find((item) => item.id === variation)?.label}<ChevronDown size={13} /></button>
            {showVariations && <div className="absolute bottom-11 left-0 z-20 w-56 rounded-2xl border border-border bg-card p-1.5 shadow-xl">{variations.map((item) => <button key={item.id} data-testid={`button-variation-${item.id}`} onClick={() => { setVariation(item.id); setShowVariations(false); }} className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs hover:bg-secondary">{item.label}{variation === item.id && <Check size={14} className="text-primary" />}</button>)}</div>}
          </div><div className="flex items-center gap-2"><span className="hidden text-[10px] text-muted-foreground sm:inline">Invio per mandare · Maiusc + Invio per andare a capo</span>
            {sending ? <button data-testid="button-stop-generation" onClick={() => abortRef.current?.abort()} className="grid size-10 place-items-center rounded-[14px] bg-secondary text-foreground transition hover:bg-secondary/75" aria-label="Interrompi risposta"><X size={17} /></button> : <button data-testid="button-send-message" onClick={() => void send()} disabled={!draft.trim() || !ready} className="grid size-10 place-items-center rounded-[14px] bg-primary text-primary-foreground transition hover:-translate-y-0.5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-40" aria-label="Invia messaggio"><ArrowUp size={19} strokeWidth={2.5} /></button>}
          </div></div>
       </div><p data-testid="text-privacy-note" className="mt-2.5 text-center text-[10px] text-muted-foreground">La cronologia resta nel browser; le domande passano da OpenAI e usano i crediti dell’account del gestore.</p>
      </div></footer>
    </main>
    {notice && <div role="status" data-testid="status-notice" className="message-in fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-foreground px-4 py-2.5 text-xs font-medium text-background shadow-lg">{notice}</div>}
    {showInstall && <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/25 px-3 pb-3 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowInstall(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="install-title" className="message-in w-full max-w-[430px] rounded-[28px] border border-border bg-card p-6 shadow-2xl sm:p-8">
        <div className="mb-5 flex items-start justify-between"><div className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground"><Download size={21} /></div><button aria-label="Chiudi" data-testid="button-close-install" onClick={() => setShowInstall(false)} className="grid size-9 place-items-center rounded-xl hover:bg-secondary"><X size={17} /></button></div>
        <h2 id="install-title" className="font-editorial text-4xl">Liking, sempre a portata.</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Aggiungila alla schermata Home per ritrovarla come un’app, senza cercare la scheda.</p>
        {installPrompt ? <button data-testid="button-confirm-install" onClick={() => void install()} className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-semibold text-primary-foreground"><Download size={16} /> Installa Liking</button> : isInstalled ? <div data-testid="status-installed" className="mt-6 flex items-center gap-2 rounded-xl bg-primary/10 px-4 py-3 text-sm text-primary"><Check size={17} /> Liking è già installata su questo dispositivo.</div> : <div className="mt-6 rounded-2xl bg-secondary/70 p-4">
          <p className="mb-3 text-xs font-bold uppercase tracking-[.13em]">Su iPhone o iPad · Safari</p><ol className="space-y-2.5 text-[13px] leading-5 text-foreground/80"><li className="flex gap-2"><span className="font-semibold text-primary">1.</span><span>Tocca <strong>Condividi</strong> nella barra di Safari.</span></li><li className="flex gap-2"><span className="font-semibold text-primary">2.</span><span>Scorri e scegli <strong>Aggiungi alla schermata Home</strong>.</span></li><li className="flex gap-2"><span className="font-semibold text-primary">3.</span><span>Conferma con <strong>Aggiungi</strong>. La ritroverai tra le tue app.</span></li></ol><p className="mt-4 border-t border-border pt-3 text-[11px] leading-5 text-muted-foreground">Su Android e altri browser compatibili, cerca “Installa app” nel menu del browser.</p>
        </div>}
        <p className="mt-4 text-center text-[10px] text-muted-foreground">Le chat restano salvate soltanto su questo dispositivo.</p>
      </section>
    </div>}
  </div>;
}
