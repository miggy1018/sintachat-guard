// The connection half of the Device Check card, worked out in the Worker from what Cloudflare
// already gives every request for free (brief, section 6, "the server part").
// VPN, datacenter and Tor are flags for moderators: they never block or limit anyone,
// Freedom Wall included (decided by aky, 2026-12-20).

import { matchesKeywords, type ListIndex } from "./lists";
import { zoneCheck, type ZoneCheck } from "./timezone";

/** The parts of request.cf we read. */
export type CfLike = {
  asn?: number | string;
  asOrganization?: string;
  country?: string;
  city?: string;
  tlsVersion?: string;
  httpProtocol?: string;
};

export type Connection = {
  asn: number | null;
  network: string;
  country: string;
  city: string;
  vpn: boolean;
  datacenter: boolean;
  tor: boolean;
  timeZone: ZoneCheck;
};

export function connectionCheck(cf: CfLike | null | undefined, ip: string, lists: ListIndex, browserTimeZone?: string): Connection {
  const asnNumber = Number(cf?.asn);
  const asn = Number.isInteger(asnNumber) && asnNumber > 0 ? asnNumber : null;
  const network = String(cf?.asOrganization || "").slice(0, 120);
  const country = String(cf?.country || "").toUpperCase().slice(0, 2);
  const vpn = (asn !== null && lists.vpnAsns.has(asn)) || matchesKeywords(network, lists.vpnKeywords);
  // The datacenter list also holds the VPN networks; it only counts as datacenter when it isn't one.
  const datacenter = !vpn && ((asn !== null && lists.datacenterAsns.has(asn)) || matchesKeywords(network, lists.datacenterKeywords));
  return {
    asn,
    network,
    country,
    city: String(cf?.city || "").slice(0, 80),
    vpn,
    datacenter,
    tor: country === "T1" || lists.torExits.has(String(ip || "").trim().toLowerCase()),
    timeZone: zoneCheck(browserTimeZone, country),
  };
}
