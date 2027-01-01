'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, QrCode } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type FacebookSdk = {
  init: (options: Record<string, unknown>) => void;
  login: (
    callback: (response: { authResponse?: { code?: string } | null }) => void,
    options: Record<string, unknown>,
  ) => void;
};
type SignupSession = { waba_id?: string; phone_number_id?: string };

const SDK_ID = 'facebook-jssdk';
const SDK_VERSION = 'v27.0';
const facebook = () => (window as unknown as { FB?: FacebookSdk }).FB;

/** Only messages from Meta's own windows count: facebook.com or a subdomain. */
function isFacebookOrigin(origin: string) {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === 'https:' && (hostname === 'facebook.com' || hostname.endsWith('.facebook.com'));
  } catch {
    return false;
  }
}

/**
 * Connects a number that stays on the WhatsApp Business app, through Meta's
 * Embedded Signup popup: the user scans a QR code with the phone.
 */
export function WhatsAppSignup({ onConnected }: { onConnected: () => void }) {
  const t = useTranslations('Settings.whatsapp');
  const [app, setApp] = useState<{ appId: string; configId: string } | null>(null);
  const [checked, setChecked] = useState(false);
  const [ready, setReady] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const session = useRef<SignupSession>({});

  useEffect(() => {
    fetch('/api/whatsapp/signup')
      .then((res) => res.json())
      .then((data) => {
        if (data.enabled) setApp({ appId: data.app_id, configId: data.config_id });
      })
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);

  useEffect(() => {
    if (!app) return;
    const start = () => {
      facebook()?.init({ appId: app.appId, autoLogAppEvents: false, xfbml: false, version: SDK_VERSION });
      setReady(true);
    };
    if (facebook()) {
      start();
    } else {
      let script = document.getElementById(SDK_ID) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = SDK_ID;
        script.src = 'https://connect.facebook.net/en_US/sdk.js';
        script.async = true;
        script.crossOrigin = 'anonymous';
        document.body.appendChild(script);
      }
      script.addEventListener('load', start, { once: true });
    }

    const onMessage = (event: MessageEvent) => {
      if (!isFacebookOrigin(event.origin) || typeof event.data !== 'string') return;
      try {
        const message = JSON.parse(event.data);
        if (message.type !== 'WA_EMBEDDED_SIGNUP') return;
        if (message.event === 'ERROR') setError(message.data?.error_message ?? '');
        else if (message.event?.startsWith('FINISH')) session.current = message.data ?? {};
      } catch {
        // Not a signup message.
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [app]);

  async function finish(code: string) {
    try {
      const res = await fetch('/api/whatsapp/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          waba_id: session.current.waba_id,
          phone_number_id: session.current.phone_number_id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t('saveFailed'));
        return;
      }
      toast.success(t('signupDone', { number: data.number ?? '' }));
      onConnected();
    } catch {
      setError(t('saveFailed'));
    } finally {
      setConnecting(false);
    }
  }

  function connect() {
    if (!app) return;
    setError('');
    setConnecting(true);
    session.current = {};
    // The SDK rejects async callbacks, and the code lasts five minutes.
    facebook()?.login(
      (response) => {
        const code = response.authResponse?.code;
        if (code) void finish(code);
        else setConnecting(false);
      },
      {
        config_id: app.configId,
        response_type: 'code',
        override_default_response_type: true,
        extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' },
      },
    );
  }

  if (!checked) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-foreground">{t('signupTitle')}</CardTitle>
        <CardDescription className="text-muted-foreground">{t('signupDesc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t('signupTipPhone')}</li>
          <li>{t('signupTipPortfolio')}</li>
          <li>{t('signupTipDevices')}</li>
        </ul>
        <Button onClick={connect} disabled={!ready || connecting}>
          {connecting ? <Loader2 className="size-4 animate-spin" /> : <QrCode className="size-4" />}
          {t('signupButton')}
        </Button>
        {!app && <p className="text-xs text-muted-foreground">{t('signupPending')}</p>}
        {error && <p className="text-sm text-red-500">{error}</p>}
      </CardContent>
    </Card>
  );
}
