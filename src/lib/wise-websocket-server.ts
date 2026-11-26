import { WebSocketServer, WebSocket } from 'ws';
import { Server as HttpServer } from 'http';
import { getWiseTotalCashUSD } from './wise-live-integration.js';

interface WiseClientConnection {
  ws: WebSocket;
  ip: string;
  connectedAt: Date;
  isAlive: boolean;
}

const connectedClients = new Set<WiseClientConnection>();
let wssInstance: WebSocketServer | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let heartbeatTimer: NodeJS.Timeout | null = null;

export async function fetchFormattedWiseBalances() {
  return {
    success: false,
    status: 'AUTHENTICATED_REST_REQUIRED',
    balances: [],
    message: 'Wise balances are available only through the authenticated owner-bound REST endpoint.'
  };
}

export function broadcastWiseBalanceUpdate(data?: any) {
  if (connectedClients.size === 0) return;

  const prepareAndSend = async () => {
    const payload = data || (await fetchFormattedWiseBalances());
    const message = JSON.stringify({
      type: 'WISE_BALANCES_UPDATE',
      data: payload,
      clientCount: connectedClients.size,
      timestamp: new Date().toISOString()
    });

    for (const client of connectedClients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(message);
      }
    }
  };

  prepareAndSend().catch(e => console.warn('[WiseWS] Broadcast error:', e));
}

export function initWiseWebSocketServer(server: HttpServer) {
  if (wssInstance) {
    console.log('[WiseWS] Server already initialized.');
    return wssInstance;
  }

  wssInstance = new WebSocketServer({
    server,
    path: '/api/ws/wise'
  });

  console.log('[WiseWS] Real-Time Wise WebSocket Server mounted at /api/ws/wise');

  // This WebSocket has no authenticated owner handshake. Close all clients rather than
  // broadcasting the globally configured Wise profile or provider balances.
  wssInstance.on('connection', (ws: WebSocket) => {
    ws.close(1008, 'Use the authenticated owner-bound Wise REST endpoint.');
  });

  pollTimer = setInterval(async () => {
    if (connectedClients.size > 0) {
      await broadcastWiseBalanceUpdate();
    }
  }, 10000);

  return wssInstance;
}

export function stopWiseWebSocketServer() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (pollTimer) clearInterval(pollTimer);
  if (wssInstance) {
    wssInstance.close();
    wssInstance = null;
  }
  connectedClients.clear();
}
