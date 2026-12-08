import { JarvisEvent } from '../types/neural';
import { activityEngine } from './activityEngine';

export interface WsClientOptions {
  url: string;
  onStatusChange?: (status: 'disconnected' | 'connecting' | 'connected' | 'error', note: string) => void;
}

export class JarvisWebSocketClient {
  private socket: WebSocket | null = null;
  private url: string;
  private onStatusChange?: WsClientOptions['onStatusChange'];

  constructor(options: WsClientOptions) {
    this.url = options.url;
    this.onStatusChange = options.onStatusChange;
  }

  connect(): void {
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) return;
    this.onStatusChange?.('connecting', `Connecting to ${this.url}...`);
    try {
      const ws = new WebSocket(this.url);
      this.socket = ws;
      ws.onopen = () => this.onStatusChange?.('connected', 'Live JARVIS Core connection established.');
      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data as string) as JarvisEvent;
          if (parsed && typeof parsed.type === 'string') activityEngine.emit(parsed);
        } catch { /* Ignore malformed frames. */ }
      };
      ws.onerror = () => this.onStatusChange?.('error', 'JARVIS Core connection failed.');
      ws.onclose = () => {
        this.socket = null;
        this.onStatusChange?.('disconnected', 'JARVIS Core disconnected.');
        activityEngine.emit({
          type: 'system.status', timestamp: Date.now(), source: 'simulated',
          payload: { wsState: 'disconnected', mode: 'simulated', note: 'Backend disconnected; simulation available.' },
        });
      };
    } catch {
      this.onStatusChange?.('error', 'Unable to open the JARVIS Core connection.');
    }
  }

  send(payload: Record<string, unknown>): boolean {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  disconnect(): void {
    this.socket?.close();
    this.socket = null;
  }
}

export function getDefaultBackendWsUrl(): string {
  const configured = import.meta.env.VITE_WS_URL as string | undefined;
  if (configured?.trim()) return configured.trim();
  if (typeof window === 'undefined') return 'ws://127.0.0.1:8000/ws/neural';
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = new URL('./ws/neural', document.baseURI);
  url.protocol = protocol;
  return url.toString();
}
