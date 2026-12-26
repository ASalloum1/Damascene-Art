import { useEffect, useRef } from 'react';

/** Gives the printed receipt an 80 mm roll's page. A roll has no fixed length, so the page is as long as the receipt. */
export function useReceiptPaper() {
  const receipt = useRef(null);
  useEffect(() => {
    const page = document.createElement('style');
    const fitPage = () => {
      if (!receipt.current) return;
      receipt.current.dataset.paper = 'roll';
      const height = Math.ceil(receipt.current.getBoundingClientRect().height * 25.4 / 96);
      page.textContent = `@page { size: 80mm ${height}mm; margin: 0; }`;
      document.head.append(page);
    };
    const restore = () => {
      if (receipt.current) delete receipt.current.dataset.paper;
      page.remove();
    };
    window.addEventListener('beforeprint', fitPage);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', fitPage);
      window.removeEventListener('afterprint', restore);
      page.remove();
    };
  }, []);
  return receipt;
}
