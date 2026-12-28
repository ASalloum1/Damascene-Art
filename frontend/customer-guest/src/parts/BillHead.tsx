import { Logo, Name } from '../header/parts';

/** The head of the bill, which is the shop's own receipt: the seal and the name. Its paper and its cut foot are in orders.css. */
export const BillHead = () => <p className="bill-head"><Logo size={64} on="paper" /><Name /></p>;
