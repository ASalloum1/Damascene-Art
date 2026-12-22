// Sends the token of an emailed one-time link (#383, #385, ADR 0055). Loading the address changes
// nothing: the page itself sends the token, once.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';

/** Resolves to the HTTP status, 0 without an answer, and the server's result or refusal code. */
async function sendToken(url, buildRequestInit, token) {
  try {
    const response = await customerFetch(url, buildRequestInit({ method: 'POST', body: JSON.stringify({ token }) }), { purpose: 'guest' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 409 && response.status !== 410) {
      console.error(`sendToken: ${url} failed with HTTP ${response.status}`);
    }
    return { status: response.status, result: body?.data?.status ?? body?.code };
  } catch {
    console.error(`sendToken: ${url} failed without an answer`);
    return { status: 0 };
  }
}

/**
 * `state` is 'working', then the server's answer when it is one of `answers`, or 'failed' with its
 * HTTP status in `failedStatus`. The answer `done` calls `onDone` instead.
 */
export function useEmailedLink({ endpoint, token, answers, done, onDone }) {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState(token ? 'working' : 'link_invalid');
  const [failedStatus, setFailedStatus] = useState(null);
  const sent = useRef(false);
  const shown = useRef(false);

  const send = useCallback(() => {
    void sendToken(`${baseUrl}${endpoint}`, buildRequestInit, token).then(({ status, result }) => {
      // The visitor went elsewhere meanwhile: leave them there.
      if (!shown.current) return;
      if (result === done) {
        onDone();
      } else if (answers.includes(result)) {
        setState(result);
      } else {
        setFailedStatus(status);
        setState('failed');
      }
    });
  }, [answers, baseUrl, buildRequestInit, done, endpoint, onDone, token]);

  useEffect(() => {
    shown.current = true;
    // A second request for the same link would answer that it was used instead of the first one's result.
    if (token && !sent.current) {
      sent.current = true;
      send();
    }
    return () => { shown.current = false; };
  }, [send, token]);

  const retry = () => {
    setState('working');
    send();
  };

  return { state, failedStatus, retry };
}
