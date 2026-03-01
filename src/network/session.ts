import { supabase } from '@/integrations/supabase/client';

export function generateCode(): string {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
}

export type MsgCallback = (type: string, data: unknown) => void;

export class GameSession {
  private channel;
  private onMsg: MsgCallback;

  constructor(code: string, onMsg: MsgCallback) {
    this.onMsg = onMsg;
    this.channel = supabase.channel(`hex:${code}`, {
      config: { broadcast: { self: false } },
    });
  }

  async connect() {
    this.channel.on('broadcast', { event: 'msg' }, ({ payload }: { payload: { type: string; data: unknown } }) => {
      this.onMsg(payload.type, payload.data);
    });

    return new Promise<void>((resolve, reject) => {
      this.channel.subscribe((status: string) => {
        if (status === 'SUBSCRIBED') resolve();
        if (status === 'CHANNEL_ERROR') reject(new Error('Failed to connect'));
      });
    });
  }

  send(type: string, data: unknown) {
    this.channel.send({ type: 'broadcast', event: 'msg', payload: { type, data } });
  }

  disconnect() {
    supabase.removeChannel(this.channel);
  }
}
