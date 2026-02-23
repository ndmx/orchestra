'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, RotateCcw, Sparkles, MessageCircle, Plus, Clock, Radio, Zap, Terminal, Mic, Copy, Check, ClipboardList, Settings } from 'lucide-react'
import AgentSidebar from '@/components/AgentSidebar'
import ChatMessage from '@/components/ChatMessage'
import TypingIndicator from '@/components/TypingIndicator'
import ThemeSwitcher from '@/components/ThemeSwitcher'
import SettingsModal from '@/components/SettingsModal'
import { useWebSocket } from '@/hooks/useWebSocket'
import { useTheme } from '@/contexts/ThemeContext'
import { useApiKeys } from '@/contexts/ApiKeysContext'

interface Message {
  id: string
  type: 'user' | 'agent'
  agentId?: string
  agentName?: string
  agentRole?: string
  content: string
  thinking?: string
  signal?: string
  timestamp: string
  isStreaming?: boolean
}

interface ChatSummary {
  id: string
  title: string
  created_at: string
  message_count: number
}

const AGENTS = [
  { id: 'alex', name: 'Alex', role: 'Moderator', color: 'var(--agent-alex)' },
  { id: 'pat', name: 'Pat', role: 'Strategist', color: 'var(--agent-pat)' },
  { id: 'elena', name: 'Elena', role: 'Skeptic', color: 'var(--agent-elena)' },
  { id: 'rico', name: 'Rico', role: 'Creative', color: 'var(--agent-rico)' },
  { id: 'leo', name: 'Leo', role: 'Analyst', color: 'var(--agent-leo)' },
]

export default function Home() {
  const { theme } = useTheme()
  const { apiKeys, hasRequiredKeys } = useApiKeys()
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [activeAgent, setActiveAgent] = useState<string | null>(null)
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [currentChatId, setCurrentChatId] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => { fetchChats() }, [])

  // Sync API keys with backend when they change
  useEffect(() => {
    const syncApiKeys = async () => {
      if (!hasRequiredKeys()) return

      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api-keys`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(apiKeys),
        })

        if (response.ok) {
          console.log('API keys synced with backend')
        }
      } catch (error) {
        console.error('Failed to sync API keys:', error)
      }
    }

    syncApiKeys()
  }, [apiKeys, hasRequiredKeys])
  
  const fetchChats = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/chats`)
      if (res.ok) setChats(await res.json())
    } catch (error) { console.error('Failed to fetch chats:', error) }
  }
  
  const loadChat = async (chatId: string) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/chats/${chatId}`)
      if (res.ok) {
        const data = await res.json()
        setMessages(data.messages.map((msg: any, i: number) => ({
          id: `${chatId}-${i}`, type: msg.type, agentId: msg.agent_id, agentName: msg.agent_name,
          agentRole: msg.agent_role || AGENTS.find(a => a.id === msg.agent_id)?.role,
          content: msg.content, thinking: msg.thinking || '', signal: msg.signal, timestamp: msg.timestamp,
        })))
        setCurrentChatId(chatId)
      }
    } catch (error) { console.error('Failed to load chat:', error) }
  }
  
  const handleWebSocketMessage = useCallback((data: any) => {
    if (data.type === 'agent_start') {
      setActiveAgent(data.agent_id)
      setMessages(prev => [...prev, {
        id: `${Date.now()}-${data.agent_id}`, type: 'agent', agentId: data.agent_id, agentName: data.agent_name,
        agentRole: data.agent_role, content: '', thinking: data.thinking || '', signal: 'none',
        timestamp: data.timestamp, isStreaming: true,
      }])
    } else if (data.type === 'content_chunk') {
      setMessages(prev => prev.map(msg => msg.agentId === data.agent_id && msg.isStreaming ? { ...msg, content: msg.content + data.chunk } : msg))
    } else if (data.type === 'agent_metadata') {
      setMessages(prev => prev.map(msg => msg.agentId === data.agent_id && msg.isStreaming ? { ...msg, signal: data.signal || 'none' } : msg))
    } else if (data.type === 'agent_done') {
      setMessages(prev => prev.map(msg => msg.agentId === data.agent_id && msg.isStreaming ? { ...msg, isStreaming: false, content: data.full_content || msg.content } : msg))
      setTimeout(() => setActiveAgent(null), 200)
    } else if (data.type === 'agent_response') {
      setActiveAgent(data.agent_id)
      setMessages(prev => [...prev, {
        id: `${Date.now()}-${data.agent_id}`, type: 'agent', agentId: data.agent_id, agentName: data.agent_name,
        agentRole: data.agent_role, content: data.content, thinking: data.thinking || '', signal: data.signal, timestamp: data.timestamp,
      }])
      setTimeout(() => setActiveAgent(null), 500)
    } else if (data.type === 'done') {
      setActiveAgent(null); fetchChats()
    } else if (data.type === 'error') {
      console.error('Server error:', data.message); setActiveAgent(null)
    }
  }, [])
  
  const { sendMessage, isConnected, isProcessing } = useWebSocket({ onMessage: handleWebSocketMessage })

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const handleSend = () => {
    if (!input.trim() || isProcessing) return
    setMessages(prev => [...prev, { id: `user-${Date.now()}`, type: 'user', content: input, timestamp: new Date().toISOString() }])
    sendMessage(input)
    setInput('')
  }

  const handleReset = async () => {
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reset`, { method: 'POST' })
      setMessages([]); setCurrentChatId(null); await fetchChats()
    } catch (error) { console.error('Reset failed:', error) }
  }

  const [copiedChat, setCopiedChat] = useState(false)
  
  const handleCopyFullChat = async () => {
    if (messages.length === 0) return
    
    const chatText = messages.map(msg => {
      if (msg.type === 'user') {
        return `[You]\n${msg.content}`
      } else {
        let text = `[${msg.agentName || 'Agent'} - ${msg.agentRole || ''}]`
        if (msg.thinking) {
          text += `\n(Thinking: ${msg.thinking})`
        }
        text += `\n${msg.content}`
        return text
      }
    }).join('\n\n---\n\n')
    
    await navigator.clipboard.writeText(chatText)
    setCopiedChat(true)
    setTimeout(() => setCopiedChat(false), 2000)
  }

  // Theme-specific labels
  const headerConfig: Record<string, { title: string; subtitle: string; icon: typeof Radio }> = {
    'mission-control': { title: 'ORCHESTRA', subtitle: '// MULTI-AGENT COMMAND CENTER v3.0', icon: Radio },
    'podcast-studio': { title: 'Orchestra', subtitle: 'Multi-Voice Discussion Platform', icon: Mic },
    'cyberpunk': { title: 'ORCHESTRA', subtitle: '// NEURAL_NETWORK_v3.0', icon: Zap },
    'glass-morphism': { title: 'Orchestra', subtitle: 'Multi-Agent Discussion Platform', icon: Sparkles },
  }
  
  const sidebarLabels: Record<string, string> = {
    'mission-control': 'MISSION LOG',
    'podcast-studio': 'Episodes',
    'cyberpunk': 'DATA_LOG',
    'glass-morphism': 'Conversations',
  }

  const { title, subtitle, icon: HeaderIcon } = headerConfig[theme] || headerConfig['mission-control']
  const sidebarTitle = sidebarLabels[theme] || 'Chats'

  return (
    <div className="flex h-screen bg-[var(--theme-bg)]">
      <AgentSidebar agents={AGENTS} activeAgent={activeAgent} />
      
      <div className="flex-1 flex flex-col relative z-10">
        {/* Header */}
        <header className={`theme-panel mx-4 mt-4 ${theme === 'mission-control' ? 'mc-panel' : ''}`}>
          {theme === 'mission-control' && (
            <>
              <div className="hex-corner hex-corner-tl" />
              <div className="hex-corner hex-corner-tr" />
              <div className="hex-corner hex-corner-bl" />
              <div className="hex-corner hex-corner-br" />
            </>
          )}
          {theme === 'cyberpunk' && <div className="corner-accent" />}
          
          <div className="flex items-center justify-between px-5 py-4">
            <div className="flex items-center gap-3">
              <motion.div animate={isProcessing ? { rotate: 360 } : {}} transition={{ duration: 2, repeat: isProcessing ? Infinity : 0, ease: "linear" }}>
                <HeaderIcon className="w-7 h-7 text-[var(--theme-accent)]" style={{ filter: theme === 'cyberpunk' || theme === 'mission-control' ? 'drop-shadow(0 0 10px var(--theme-accent))' : undefined }} />
              </motion.div>
              <div>
                <h1 
                  className={`font-display text-xl font-bold ${theme === 'cyberpunk' ? 'glitch neon-text-pink' : ''}`}
                  style={{ 
                    color: 'var(--theme-accent)',
                    textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
                    letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.15em' : '-0.02em',
                    textShadow: theme === 'mission-control' ? '0 0 20px var(--theme-accent)' : undefined
                  }}
                  data-text={title}
                >
                  {title}
                </h1>
                <p className="text-xs text-[var(--theme-text-dim)] font-mono">{subtitle}</p>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <ConnectionStatus isConnected={isConnected} theme={theme} />
              {messages.length > 0 && (
                <button
                  onClick={handleCopyFullChat}
                  className="btn-secondary p-2.5 relative"
                  title="Copy full chat"
                >
                  {copiedChat ? (
                    <Check className="w-4 h-4 text-[var(--theme-success)]" />
                  ) : (
                    <ClipboardList className="w-4 h-4 text-[var(--theme-text-dim)]" />
                  )}
                </button>
              )}
              <button
                onClick={() => setShowSettings(true)}
                className={`btn-secondary p-2.5 ${!hasRequiredKeys() ? 'ring-2 ring-yellow-500 animate-pulse' : ''}`}
                title="API Settings"
              >
                <Settings className="w-4 h-4 text-[var(--theme-text-dim)]" />
              </button>
              <button onClick={handleReset} className="btn-secondary p-2.5" title="New conversation">
                <RotateCcw className="w-4 h-4 text-[var(--theme-text-dim)]" />
              </button>
            </div>
          </div>
          
          {/* Status bar */}
          {(theme === 'mission-control' || theme === 'cyberpunk') && (
            <div className="px-5 py-2 border-t border-[var(--theme-border)] flex items-center gap-6 text-[10px] font-mono">
              <span className="text-[var(--theme-text-dim)]">
                {theme === 'mission-control' ? 'MESSAGES:' : 'PACKETS:'} <span className="text-[var(--theme-accent)]">{messages.length}</span>
              </span>
              <span className="text-[var(--theme-text-dim)]">
                {theme === 'mission-control' ? 'AGENTS:' : 'NODES:'} <span className="text-[var(--theme-accent)]">{AGENTS.length}</span>
              </span>
              {isProcessing && (
                <motion.span className="text-[var(--theme-accent)] flex items-center gap-2" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 0.5, repeat: Infinity }}>
                  {theme === 'mission-control' ? <Radio className="w-3 h-3" /> : <Zap className="w-3 h-3" />}
                  {theme === 'mission-control' ? 'TRANSMITTING' : 'PROCESSING'}
                </motion.span>
              )}
            </div>
          )}
        </header>
        
        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4">
          {messages.length === 0 && <EmptyState theme={theme} />}
          <AnimatePresence>
            {messages.map((message) => <ChatMessage key={message.id} message={message} agents={AGENTS} />)}
          </AnimatePresence>
          {isProcessing && <TypingIndicator activeAgent={activeAgent} agents={AGENTS} />}
          <div ref={messagesEndRef} />
        </div>
        
        {/* Input */}
        <div className="px-4 pb-4">
          <div className={`theme-panel p-4 ${theme === 'mission-control' ? 'mc-panel' : ''} ${theme === 'cyberpunk' ? 'corner-accent' : ''}`}>
            {theme === 'mission-control' && (
              <>
                <div className="hex-corner hex-corner-tl" />
                <div className="hex-corner hex-corner-br" />
              </>
            )}
            {(theme === 'mission-control' || theme === 'cyberpunk') && (
              <div className="text-[10px] font-mono text-[var(--theme-accent)] mb-3 tracking-widest">
                {theme === 'mission-control' ? '> COMMAND INPUT' : '> COMMAND_LINE'}
              </div>
            )}
            {theme === 'podcast-studio' && (
              <div className="text-xs font-display text-[var(--theme-accent)] mb-3">📞 Caller Line Open</div>
            )}
            <div className="flex gap-3 max-w-4xl mx-auto">
              <input
                type="text" value={input} onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder={theme === 'cyberpunk' ? 'Enter query...' : 'Ask something...'}
                className="theme-input flex-1" disabled={isProcessing}
              />
              <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} onClick={handleSend}
                disabled={isProcessing || !input.trim()}
                className="btn-primary px-6 flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                <span className={theme === 'mission-control' || theme === 'cyberpunk' ? 'tracking-wider' : ''}>
                  {theme === 'cyberpunk' ? 'EXEC' : 'Send'}
                </span>
              </motion.button>
            </div>
          </div>
        </div>
      </div>
      
      {/* Right sidebar */}
      <div className="w-72 theme-sidebar border-l border-[var(--theme-border)] hidden lg:flex lg:flex-col relative z-10">
        <div className={`p-5 border-b border-[var(--theme-border)] flex items-center justify-between ${theme === 'mission-control' ? 'mc-panel-header' : ''}`}>
          <h3 
            className="font-display text-sm font-semibold"
            style={{ 
              color: theme === 'mission-control' || theme === 'cyberpunk' ? 'var(--theme-accent)' : 'var(--theme-text)',
              textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none',
              letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.15em' : 'normal'
            }}
          >
            {sidebarTitle}
          </h3>
          <button onClick={handleReset} className="btn-secondary p-2" title="New chat">
            <Plus className="w-4 h-4 text-[var(--theme-text-dim)]" />
          </button>
        </div>
        
        {messages.length > 0 && !currentChatId && (
          <CurrentSessionIndicator theme={theme} messageCount={messages.length} />
        )}
        
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {chats.map((chat) => (
            <ChatCard key={chat.id} chat={chat} isActive={currentChatId === chat.id} onClick={() => loadChat(chat.id)} theme={theme} />
          ))}
          {chats.length === 0 && (
            <div className="text-center py-10">
              <MessageCircle className="w-12 h-12 mx-auto text-[var(--theme-text-dim)] mb-3 opacity-30" />
              <p className="text-sm text-[var(--theme-text-dim)]">
                {theme === 'cyberpunk' ? 'NO_DATA_FOUND' : 'No conversations yet'}
              </p>
            </div>
          )}
        </div>
      </div>
      
      <ThemeSwitcher />
      <SettingsModal isOpen={showSettings} onClose={() => setShowSettings(false)} />

      {/* Warning if no API keys */}
      {!hasRequiredKeys() && (
        <motion.div
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40"
        >
          <div className="theme-panel px-6 py-4 shadow-2xl border-2 border-yellow-500/50 max-w-md">
            <div className="flex items-start gap-3">
              <Settings className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-[var(--theme-text)] mb-1">
                  API Keys Required
                </p>
                <p className="text-xs text-[var(--theme-text-dim)] mb-3">
                  Configure at least one AI provider to start conversations
                </p>
                <button
                  onClick={() => setShowSettings(true)}
                  className="btn-primary text-xs px-4 py-2"
                >
                  Open Settings
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  )
}

function ConnectionStatus({ isConnected, theme }: { isConnected: boolean; theme: string }) {
  if (theme === 'cyberpunk') {
    return (
      <div className="flex items-center gap-2 px-4 py-2" style={{ border: `1px solid ${isConnected ? 'var(--theme-success)' : 'var(--theme-accent)'}`, boxShadow: `0 0 10px ${isConnected ? 'var(--theme-success)' : 'var(--theme-accent)'}30` }}>
        <motion.div className="w-2 h-2" style={{ backgroundColor: isConnected ? 'var(--theme-success)' : 'var(--theme-accent)', clipPath: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)' }} animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1, repeat: Infinity }} />
        <span className="text-xs font-display tracking-wider" style={{ color: isConnected ? 'var(--theme-success)' : 'var(--theme-accent)' }}>{isConnected ? 'LINKED' : 'OFFLINE'}</span>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--theme-card)] border border-[var(--theme-border)]">
      <motion.div className={isConnected ? 'status-online' : 'status-offline'} animate={isConnected ? { scale: [1, 1.3, 1] } : {}} transition={{ duration: 2, repeat: Infinity }} />
      <span className="text-xs text-[var(--theme-text-dim)]">{isConnected ? (theme === 'mission-control' ? 'LINK ACTIVE' : 'Connected') : 'Offline'}</span>
    </div>
  )
}

function EmptyState({ theme }: { theme: string }) {
  const configs: Record<string, { icon: typeof Terminal; title: string; subtitle: string }> = {
    'mission-control': { icon: Radio, title: 'AWAITING INPUT', subtitle: 'Initialize multi-agent discussion. Enter query to activate crew.' },
    'podcast-studio': { icon: Mic, title: 'Welcome to the Show', subtitle: 'Start a discussion and watch our panel debate your topic together.' },
    'cyberpunk': { icon: Terminal, title: 'AWAITING INPUT', subtitle: 'Initialize neural network conversation. Enter query to activate agent swarm.' },
    'glass-morphism': { icon: Sparkles, title: 'Start a Conversation', subtitle: 'Ask anything and our panel of AI experts will share their perspectives.' },
  }
  const { icon: Icon, title, subtitle } = configs[theme] || configs['glass-morphism']
  
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center py-20">
      <div className={`w-20 h-20 mx-auto mb-6 theme-panel flex items-center justify-center ${theme === 'mission-control' ? 'mc-panel' : ''}`}>
        {theme === 'mission-control' && <><div className="hex-corner hex-corner-tl" /><div className="hex-corner hex-corner-br" /></>}
        <Icon className="w-10 h-10 text-[var(--theme-accent)]" style={{ filter: theme === 'mission-control' || theme === 'cyberpunk' ? 'drop-shadow(0 0 15px var(--theme-accent))' : undefined }} />
      </div>
      <h2 className={`font-display text-2xl mb-2 ${theme === 'cyberpunk' ? 'neon-text-cyan' : ''}`} style={{ color: 'var(--theme-text)', textTransform: theme === 'mission-control' || theme === 'cyberpunk' ? 'uppercase' : 'none', letterSpacing: theme === 'mission-control' || theme === 'cyberpunk' ? '0.1em' : '-0.02em' }}>
        {title}
      </h2>
      <p className="text-[var(--theme-text-dim)] max-w-md mx-auto">{subtitle}</p>
    </motion.div>
  )
}

function CurrentSessionIndicator({ theme, messageCount }: { theme: string; messageCount: number }) {
  return (
    <div className="mx-4 mt-4 theme-card p-3" style={{ borderLeft: '3px solid var(--theme-accent)' }}>
      <div className="flex items-center gap-2 text-xs">
        <motion.div className="w-2 h-2 rounded-full bg-[var(--theme-accent)]" animate={{ scale: [1, 1.3, 1] }} transition={{ duration: 1.5, repeat: Infinity }} />
        <span className="font-medium text-[var(--theme-accent)]">{theme === 'cyberpunk' ? 'ACTIVE_SESSION' : theme === 'mission-control' ? 'CURRENT MISSION' : 'Current Session'}</span>
      </div>
      <p className="text-xs text-[var(--theme-text-dim)] mt-1 font-mono">{messageCount} {theme === 'cyberpunk' ? 'packets' : 'messages'}</p>
    </div>
  )
}

function ChatCard({ chat, isActive, onClick, theme }: { chat: ChatSummary; isActive: boolean; onClick: () => void; theme: string }) {
  return (
    <button onClick={onClick} className={`w-full text-left theme-card p-3 ${isActive ? 'ring-2 ring-[var(--theme-accent)]' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 flex items-center justify-center flex-shrink-0 bg-[var(--theme-bg)]" style={{ borderRadius: 'var(--border-radius)' }}>
          <MessageCircle className="w-4 h-4 text-[var(--theme-text-dim)]" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[var(--theme-text)] truncate">{chat.title || 'Untitled'}</p>
          <div className="flex items-center gap-2 mt-1">
            <Clock className="w-3 h-3 text-[var(--theme-text-dim)]" />
            <span className="text-[11px] text-[var(--theme-text-dim)]">
              {formatDate(chat.created_at)} • {chat.message_count} {theme === 'cyberpunk' ? 'PKT' : 'msgs'}
            </span>
          </div>
        </div>
      </div>
    </button>
  )
}

function formatDate(dateStr: string): string {
  try { return `${dateStr.slice(4, 6)}/${dateStr.slice(6, 8)}` } catch { return dateStr }
}
