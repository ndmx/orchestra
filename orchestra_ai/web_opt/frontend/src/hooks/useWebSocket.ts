'use client'

import { useState, useEffect, useCallback, useRef } from 'react'

interface WebSocketOptions {
  onMessage: (data: any) => void
  onError?: (error: Event) => void
  onConnect?: () => void
  onDisconnect?: () => void
}

export function useWebSocket(options: WebSocketOptions) {
  const [isConnected, setIsConnected] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const isConnectingRef = useRef(false)
  const optionsRef = useRef(options)
  
  // Keep options ref updated
  optionsRef.current = options

  const connect = useCallback(() => {
    // Prevent multiple simultaneous connection attempts
    if (isConnectingRef.current || wsRef.current?.readyState === WebSocket.OPEN) {
      return
    }
    
    isConnectingRef.current = true
    const wsUrl = `${process.env.NEXT_PUBLIC_WS_URL}/ws/chat`
    
    console.log('Connecting to WebSocket:', wsUrl)
    
    try {
      const ws = new WebSocket(wsUrl)
      
      ws.onopen = () => {
        console.log('WebSocket connected')
        isConnectingRef.current = false
        setIsConnected(true)
        optionsRef.current.onConnect?.()
      }
      
      ws.onclose = (event) => {
        console.log('WebSocket disconnected:', event.code, event.reason)
        isConnectingRef.current = false
        setIsConnected(false)
        setIsProcessing(false)
        wsRef.current = null
        optionsRef.current.onDisconnect?.()
        
        // Only reconnect if it wasn't a clean close
        if (event.code !== 1000) {
          if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current)
          }
          reconnectTimeoutRef.current = setTimeout(() => {
            console.log('Attempting to reconnect...')
            connect()
          }, 3000)
        }
      }
      
      ws.onerror = (error) => {
        console.error('WebSocket error:', error)
        isConnectingRef.current = false
        optionsRef.current.onError?.(error)
      }
      
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          console.log('WebSocket message:', data.type)
          
          if (data.type === 'ack') {
            setIsProcessing(true)
          } else if (data.type === 'done') {
            setIsProcessing(false)
          } else if (data.type === 'error') {
            setIsProcessing(false)
            console.error('Server error:', data.message)
          }
          
          optionsRef.current.onMessage(data)
        } catch (error) {
          console.error('Failed to parse message:', error)
        }
      }
      
      wsRef.current = ws
    } catch (error) {
      console.error('Failed to create WebSocket:', error)
      isConnectingRef.current = false
    }
  }, [])

  const disconnect = useCallback(() => {
    console.log('Disconnecting WebSocket...')
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }
    if (wsRef.current) {
      wsRef.current.close(1000, 'Component unmounting')
      wsRef.current = null
    }
    isConnectingRef.current = false
  }, [])

  const sendMessage = useCallback((content: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      console.log('Sending message:', content.substring(0, 50))
      wsRef.current.send(JSON.stringify({ content }))
    } else {
      console.error('WebSocket not connected, state:', wsRef.current?.readyState)
    }
  }, [])

  useEffect(() => {
    // Small delay to prevent strict mode double-connect issues
    const timer = setTimeout(() => {
      connect()
    }, 100)
    
    return () => {
      clearTimeout(timer)
      disconnect()
    }
  }, [connect, disconnect])

  return {
    isConnected,
    isProcessing,
    sendMessage,
    reconnect: connect,
  }
}
