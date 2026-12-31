// Reserved HodeConnect overlay. Keep it independent of the cloud underlay.
// The staff probe, tunnel configuration and filtering must agree on these pins.
const subnet = (id) => (host) => `10.238.${id}.${host}`;
const staff = subnet(10);
const link = subnet(30);
const management = subnet(40);
export const vpn = Object.freeze({
  panel: staff(1),
  staff: staff(2),
  app: link(1),
  operations: link(2),
  adminA: management(1),
  adminB: management(2),
  operator: management(10),
});
export const productSubnet = subnet(20);
