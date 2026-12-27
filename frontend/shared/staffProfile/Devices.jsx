import { useEffect, useRef, useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { apiErrorMessage } from '../apiErrorMessages.mjs';
import LoadFailure from '../LoadFailure.jsx';
import { dateTimeText } from '../staffDateTime.mjs';
import Badge from '../ui/Badge.jsx';
import Button from '../ui/Button.jsx';
import { deviceName, readDevice } from './deviceName.mjs';
import { endOtherDevices, readDevices } from './profileApi.js';
import s from './ProfilePage.module.css';

/** What a glance needs. A computer that is never signed out leaves a long tail. */
const SHOWN = 4;

export default function Devices({ copy, english, notify }) {
  const [found, setFound] = useState({ devices: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const [all, setAll] = useState(false);
  const [ending, setEnding] = useState(false);
  const [failed, setFailed] = useState(false);
  const list = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    readDevices(controller.signal)
      .then((devices) => { if (!controller.signal.aborted) setFound({ devices, error: null }); })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error('Devices: the devices did not load', { status: error?.status, message: error?.serverMessage });
        setFound({ devices: null, error });
      });
    return () => controller.abort();
  }, [attempt]);

  async function endOthers() {
    setEnding(true);
    setFailed(false);
    try {
      const ended = await endOtherDevices();
      setFound(({ devices }) => ({ devices: devices.filter((device) => device.current), error: null }));
      notify({ message: copy.endedOthers(ended), type: 'success' });
      // The button goes with the devices.
      list.current?.focus();
    } catch (error) {
      console.error('Devices.endOthers: the other devices stayed', { status: error?.status, message: error?.serverMessage });
      setFailed(true);
    } finally {
      setEnding(false);
    }
  }

  const { devices, error } = found;
  if (error) {
    return <LoadFailure inPanel compact title={copy.devicesFailed} cause={apiErrorMessage(error)}
      onRetry={() => { setFound({ devices: null, error: null }); setAttempt((n) => n + 1); }} />;
  }
  if (!devices) return <p className={s.quiet} role="status">{copy.devicesLoading}</p>;

  const others = devices.length - 1;
  const rows = all ? devices : devices.slice(0, SHOWN);
  return (
    <div className={s.form}>
      <ul ref={list} className={s.devices} tabIndex={-1} aria-label={copy.devicesTitle}>
        {rows.map((device, index) => {
          // A session from before the server kept the name: this browser can still say its own.
          const agent = device.user_agent ?? (device.current ? navigator.userAgent : null);
          const Glyph = readDevice(agent).handheld ? Smartphone : Monitor;
          return (
            // Two devices can look the same, and their ids never leave the server.
            <li key={index}>
              <Glyph size={20} strokeWidth={1.5} aria-hidden="true" />
              <div>
                <strong>{deviceName(agent, english)}</strong>
                {device.current ? null : <small>{copy.lastUsed(dateTimeText(device.last_used_at, english))}</small>}
              </div>
              {device.current ? <Badge text={copy.thisDevice} variant="success" /> : null}
            </li>
          );
        })}
      </ul>
      {others > 0 ? (
        <>
          {failed ? <p className={s.failed} role="alert">{copy.endOthersFailed}</p> : null}
          <div className={s.actions}>
            <Button variant="outline" loading={ending} onClick={endOthers} aria-describedby="end-others-note">{copy.endOthers}</Button>
            {devices.length > SHOWN && !all ? <Button variant="ghost" onClick={() => { setAll(true); list.current.focus(); }}>{copy.allDevices(devices.length)}</Button> : null}
            <p id="end-others-note" className={s.quiet}>{copy.endOthersNote}</p>
          </div>
        </>
      ) : <p className={s.quiet}>{copy.onlyHere}</p>}
    </div>
  );
}
