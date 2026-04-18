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
  private channelCode: string;

  constructor(code: string, onMsg: MsgCallback, opts?: { onAllLeft?: () => void }) {
    this.onMsg = onMsg;
    this.onAllLeft = opts?.onAllLeft;
    this.uid = crypto.randomUUID();
    this.channelCode = code;
    this.channel = supabase.channel(`hex:${code}`, {
      config: { broadcast: { self: false }, presence: { key: this.uid } },
    });
  }

  async connect(retries = 3) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        await this._tryConnect();
        return;
      } catch (e) {
        if (attempt === retries) throw e;
        // Remove failed channel and create a fresh one
        supabase.removeChannel(this.channel);
        const code = this.channelCode;
        this.channel = supabase.channel(`hex:${code}`, {
          config: { broadcast: { self: false }, presence: { key: this.uid } },
        });
        await new Promise(r => setTimeout(r, 1000 * attempt));
      }
    }
  }

  private _tryConnect() {
    this.channel.on('broadcast', { event: 'msg' }, ({ payload }: { payload: { type: string; data: unknown } }) => {
      this.onMsg(payload.type, payload.data);
    });

    // Track presence changes — only fire onAllLeft when channel is TRULY empty
    // (count === 0 means even our own presence is gone). We never auto-fire on count===1
    // because being alone is normal in lobbies and would incorrectly mark them finished.
    this.channel.on('presence', { event: 'sync' }, () => {
      const state = this.channel.presenceState();
      const count = Object.keys(state).length;

      if (count === 0 && this.onAllLeft) {
        if (!this.emptyTimer) {
          this.emptyTimer = setTimeout(() => {
            const current = Object.keys(this.channel.presenceState()).length;
            if (current === 0 && this.onAllLeft) {
              this.onAllLeft();
            }
            this.emptyTimer = null;
          }, 30_000);
        }
      } else {
        if (this.emptyTimer) {
          clearTimeout(this.emptyTimer);
          this.emptyTimer = null;
        }
      }
    });

    return new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Connection timeout')), 10_000);
      this.channel.subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timeout);
          await this.channel.track({ uid: this.uid });
          resolve();
        }
        if (status === 'CHANNEL_ERROR') {
          clearTimeout(timeout);
          reject(new Error('Failed to connect'));
        }
      });
    });
  }

  /** My uid (presence key). Useful to identify myself in peer lists. */
  getUid(): string {
    return this.uid;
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
