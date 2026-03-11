import { supabase } from '@/integrations/supabase/client';

export function generateCode(): string {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
}

export type MsgCallback = (type: string, data: unknown) => void;

export class GameSession {
  private channel;
  private onMsg: MsgCallback;
  private onAllLeft?: () => void;
  private emptyTimer: ReturnType<typeof setTimeout> | null = null;
  private uid: string;

  constructor(code: string, onMsg: MsgCallback, opts?: { onAllLeft?: () => void }) {
    this.onMsg = onMsg;
    this.onAllLeft = opts?.onAllLeft;
    this.uid = crypto.randomUUID();
    this.channel = supabase.channel(`hex:${code}`, {
      config: { broadcast: { self: false }, presence: { key: this.uid } },
    });
  }

  async connect() {
    this.channel.on('broadcast', { event: 'msg' }, ({ payload }: { payload: { type: string; data: unknown } }) => {
      this.onMsg(payload.type, payload.data);
    });

    // Track presence changes
    this.channel.on('presence', { event: 'sync' }, () => {
      const state = this.channel.presenceState();
      const count = Object.keys(state).length;
      
      // If only this client remains (or fewer), start the empty timer
      if (count <= 1 && this.onAllLeft) {
        if (!this.emptyTimer) {
          this.emptyTimer = setTimeout(() => {
            // Re-check presence before firing
            const current = Object.keys(this.channel.presenceState()).length;
            if (current <= 1 && this.onAllLeft) {
              this.onAllLeft();
            }
            this.emptyTimer = null;
          }, 60_000);
        }
      } else {
        // Someone joined, cancel timer
        if (this.emptyTimer) {
          clearTimeout(this.emptyTimer);
          this.emptyTimer = null;
        }
      }
    });

    return new Promise<void>((resolve, reject) => {
      this.channel.subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          await this.channel.track({ uid: this.uid });
          resolve();
        }
        if (status === 'CHANNEL_ERROR') reject(new Error('Failed to connect'));
      });
    });
  }

  send(type: string, data: unknown) {
    this.channel.send({ type: 'broadcast', event: 'msg', payload: { type, data } });
  }

  getPresenceCount(): number {
    return Object.keys(this.channel.presenceState()).length;
  }

  disconnect() {
    if (this.emptyTimer) {
      clearTimeout(this.emptyTimer);
      this.emptyTimer = null;
    }
    supabase.removeChannel(this.channel);
  }
}
