import { useState } from 'react';
import { errorText } from '../lib/answer';
import { useLang } from '../lib/lang';
import { useToast } from '../lib/toast';
import { sendInvoice } from './orders';
import { INVOICE_ERRORS, ORDER_WORDS } from './words';

/** Asks for the order's invoice again (#382). A toast says where it is going, or why it is not sent. */
export function useInvoice(id: number): { busy: boolean; send: () => Promise<void> } {
  const { lang } = useLang();
  const say = useToast();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const email = await sendInvoice(id);
      say({ kind: 'done', lasts: 8000, text: ORDER_WORDS[lang].invoiceSent(email) });
    } catch (error) {
      console.error('Invoice.send: the invoice was not sent', { id });
      say({ kind: 'error', lasts: 8000, text: errorText(error, lang, INVOICE_ERRORS) });
    }
    setBusy(false);
  };
  return { busy, send };
}
