'use client';

import type { Device } from '@twilio/voice-sdk';
import { useEffect, useRef, useState } from 'react';

export function VoiceDesk({ getToken }: { getToken: () => Promise<string> }) {
  const device = useRef<Device | null>(null);
  const mounted = useRef(false);
  const [state, setState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      device.current?.destroy();
      device.current = null;
    };
  }, []);

  function finish() {
    const current = device.current;
    device.current = null;
    current?.destroy();
    if (mounted.current) setState('idle');
  }

  async function call() {
    setError('');
    setState('connecting');
    try {
      const [{ Device: VoiceDevice }, token] = await Promise.all([import('@twilio/voice-sdk'), getToken()]);
      if (!mounted.current) return;

      const client = new VoiceDevice(token);
      device.current = client;
      const fail = () => {
        if (device.current !== client) return;
        setError('The call could not connect. Check microphone access and try again.');
        finish();
      };
      client.on('error', fail);
      const connection = await client.connect();
      if (device.current !== client) return;
      connection.on('disconnect', finish);
      connection.on('cancel', finish);
      connection.on('error', fail);
      if (connection.status() === 'closed') finish();
      else setState('connected');
    } catch {
      if (!mounted.current) return;
      setError('The call could not connect. Check microphone access and try again.');
      finish();
    }
  }

  return (
    <section className="panel" aria-labelledby="voice-desk-title">
      <h2 id="voice-desk-title">Library voice desk</h2>
      <p>Hear a welcome message through Twilio Voice.</p>
      <div className="integration-actions">
        <button type="button" className="secondary" disabled={state !== 'idle'} onClick={call}>
          {state === 'connecting' ? 'Connecting…' : 'Call demo desk'}
        </button>
        {state === 'connected' && <button type="button" className="secondary" onClick={finish}>Hang up</button>}
      </div>
      {error && <p role="status">{error}</p>}
    </section>
  );
}
