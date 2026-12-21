import { io } from 'socket.io-client'
import { SOCKET_URL } from '@/lib/env'

let socketInstance = null

export function getYatraSocket() {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      transports: ['websocket', 'polling'],
    })
  }
  return socketInstance
}
