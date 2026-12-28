import { useEffect } from 'react';

/** The staff's sign-in page is a document of its own (staff/login.html). A server that sends every address to this app leads here, and the browser goes on to the file. */
export function StaffLogin() {
  useEffect(() => { location.replace(`/staff/login.html${location.search}${location.hash}`); }, []);
  return null;
}
